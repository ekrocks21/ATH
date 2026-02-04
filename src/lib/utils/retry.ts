// =============================================================================
// RETRY UTILITY WITH EXPONENTIAL BACKOFF
// =============================================================================

export interface RetryOptions {
  maxAttempts?: number;
  initialDelay?: number;
  maxDelay?: number;
  backoffMultiplier?: number;
  retryableErrors?: string[];
  onRetry?: (error: Error, attempt: number, delay: number) => void;
}

const DEFAULT_OPTIONS: Required<Omit<RetryOptions, 'onRetry' | 'retryableErrors'>> = {
  maxAttempts: 3,
  initialDelay: 1000,
  maxDelay: 30000,
  backoffMultiplier: 2,
};

// Errors that should trigger a retry
const DEFAULT_RETRYABLE_ERRORS = [
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'rate_limit',
  'rate limit',
  'too many requests',
  'service unavailable',
  '503',
  '502',
  '429',
  'timeout',
  'network',
];

export class RetryError extends Error {
  attempts: number;
  lastError: Error;

  constructor(message: string, attempts: number, lastError: Error) {
    super(message);
    this.name = 'RetryError';
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

function isRetryableError(error: Error, retryablePatterns: string[]): boolean {
  const errorString = `${error.name} ${error.message}`.toLowerCase();
  return retryablePatterns.some(pattern => 
    errorString.includes(pattern.toLowerCase())
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const retryableErrors = options.retryableErrors || DEFAULT_RETRYABLE_ERRORS;
  
  let lastError: Error = new Error('Unknown error');
  let delay = opts.initialDelay;

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      
      // Check if we should retry
      const isRetryable = isRetryableError(lastError, retryableErrors);
      const hasMoreAttempts = attempt < opts.maxAttempts;
      
      if (!isRetryable || !hasMoreAttempts) {
        throw lastError;
      }
      
      // Calculate delay with jitter
      const jitter = Math.random() * 0.3 * delay; // ±15% jitter
      const actualDelay = Math.min(delay + jitter, opts.maxDelay);
      
      // Notify about retry
      if (opts.onRetry) {
        opts.onRetry(lastError, attempt, actualDelay);
      }
      
      // Wait before retry
      await sleep(actualDelay);
      
      // Increase delay for next attempt
      delay = Math.min(delay * opts.backoffMultiplier, opts.maxDelay);
    }
  }

  throw new RetryError(
    `Failed after ${opts.maxAttempts} attempts: ${lastError.message}`,
    opts.maxAttempts,
    lastError
  );
}

// Decorator for class methods
export function Retryable(options: RetryOptions = {}) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      return withRetry(() => originalMethod.apply(this, args), options);
    };

    return descriptor;
  };
}

// Rate limiter for API calls
export class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly maxTokens: number;
  private readonly refillRate: number; // tokens per second

  constructor(maxTokens: number, refillRate: number) {
    this.maxTokens = maxTokens;
    this.tokens = maxTokens;
    this.refillRate = refillRate;
    this.lastRefill = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.maxTokens, this.tokens + elapsed * this.refillRate);
    this.lastRefill = now;
  }

  async acquire(tokens: number = 1): Promise<void> {
    this.refill();
    
    while (this.tokens < tokens) {
      const waitTime = ((tokens - this.tokens) / this.refillRate) * 1000;
      await sleep(Math.max(waitTime, 100));
      this.refill();
    }
    
    this.tokens -= tokens;
  }
}

// Create rate limiters for different providers
export const rateLimiters = {
  openai: new RateLimiter(50, 10),      // 50 requests, refill 10/sec
  elevenlabs: new RateLimiter(10, 2),   // 10 requests, refill 2/sec
  stability: new RateLimiter(10, 1),    // 10 requests, refill 1/sec
  runway: new RateLimiter(5, 0.5),      // 5 requests, refill 0.5/sec
};
