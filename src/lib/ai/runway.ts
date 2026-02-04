// =============================================================================
// RUNWAY VIDEO GENERATION
// =============================================================================
// Runway Gen-3 Alpha Turbo - Image to Video

import { withRetry, rateLimiters } from './utils/retry';

const RUNWAY_API_URL = 'https://api.runwayml.com/v1';

export interface RunwayVideoRequest {
  imageUrl: string;          // Source image URL
  prompt?: string;           // Motion/action description
  duration?: 5 | 10;         // 5 or 10 seconds
  watermark?: boolean;       // Include watermark (false for paid)
  seed?: number;             // For reproducibility
}

export interface RunwayVideoResult {
  videoUrl: string;
  duration: number;
  taskId: string;
}

// =============================================================================
// MAIN GENERATION FUNCTION
// =============================================================================

export async function generateVideo(
  request: RunwayVideoRequest
): Promise<RunwayVideoResult> {
  const apiKey = process.env.RUNWAY_API_KEY;
  
  if (!apiKey) {
    throw new Error('RUNWAY_API_KEY not configured. Get your API key from https://runwayml.com');
  }

  await rateLimiters.runway.acquire();

  return withRetry(
    async () => {
      // Download source image and convert to base64
      const imageResponse = await fetch(request.imageUrl);
      if (!imageResponse.ok) {
        throw new Error(`Failed to fetch source image: ${imageResponse.statusText}`);
      }
      
      const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
      const imageBase64 = imageBuffer.toString('base64');
      const mimeType = imageResponse.headers.get('content-type') || 'image/png';

      // Start generation task
      const startResponse = await fetch(`${RUNWAY_API_URL}/image_to_video`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'X-Runway-Version': '2024-11-06',
        },
        body: JSON.stringify({
          model: 'gen3a_turbo',
          promptImage: `data:${mimeType};base64,${imageBase64}`,
          promptText: request.prompt || 'Subtle cinematic movement, gentle camera drift',
          duration: request.duration || 5,
          watermark: request.watermark ?? false,
          seed: request.seed,
        }),
      });

      if (!startResponse.ok) {
        const errorText = await startResponse.text();
        throw new Error(`Runway API error: ${startResponse.status} - ${errorText}`);
      }

      const startResult = await startResponse.json();
      const taskId = startResult.id;

      if (!taskId) {
        throw new Error('No task ID returned from Runway');
      }

      console.log(`[Runway] Started task ${taskId}`);

      // Poll for completion
      return pollForResult(taskId, request.duration || 5, apiKey);
    },
    {
      maxAttempts: 2,
      initialDelay: 5000,
      onRetry: (error, attempt, delay) => {
        console.log(`[Runway] Retry ${attempt}, waiting ${delay}ms: ${error.message}`);
      },
    }
  );
}

// =============================================================================
// POLL FOR COMPLETION
// =============================================================================

async function pollForResult(
  taskId: string,
  duration: number,
  apiKey: string
): Promise<RunwayVideoResult> {
  const maxAttempts = 120; // 10 minutes max
  const pollInterval = 5000; // 5 seconds

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise(resolve => setTimeout(resolve, pollInterval));

    try {
      const response = await fetch(`${RUNWAY_API_URL}/tasks/${taskId}`, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'X-Runway-Version': '2024-11-06',
        },
      });

      if (!response.ok) {
        console.log(`[Runway] Poll attempt ${attempt + 1} failed: ${response.status}`);
        continue;
      }

      const result = await response.json();

      switch (result.status) {
        case 'SUCCEEDED':
          console.log(`[Runway] Task ${taskId} completed`);
          if (result.output?.[0]) {
            return {
              videoUrl: result.output[0],
              duration,
              taskId,
            };
          }
          throw new Error('No video URL in successful response');

        case 'FAILED':
          throw new Error(result.failure || result.failureCode || 'Video generation failed');

        case 'CANCELLED':
          throw new Error('Video generation was cancelled');

        case 'RUNNING':
        case 'PENDING':
          console.log(`[Runway] Task ${taskId} status: ${result.status} (attempt ${attempt + 1})`);
          continue;

        default:
          console.log(`[Runway] Unknown status: ${result.status}`);
          continue;
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('failed')) {
        throw error;
      }
      console.log(`[Runway] Poll error (attempt ${attempt + 1}):`, error);
    }
  }

  throw new Error(`Video generation timed out after ${maxAttempts * pollInterval / 1000} seconds`);
}

// =============================================================================
// HELPER: Check if Runway is configured
// =============================================================================

export function isRunwayConfigured(): boolean {
  return !!process.env.RUNWAY_API_KEY;
}

// =============================================================================
// HELPER: Estimate cost
// =============================================================================

export function estimateRunwayCost(durationSeconds: number): number {
  // Runway Gen-3 Turbo pricing (approximate)
  // ~$0.05 per second
  return durationSeconds * 0.05;
}
