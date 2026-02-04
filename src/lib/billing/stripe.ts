// =============================================================================
// STRIPE BILLING INTEGRATION
// =============================================================================

import Stripe from 'stripe';

// Initialize Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2023-10-16',
});

// =============================================================================
// CREDIT PRICING
// =============================================================================

export const CREDIT_PACKS = [
  {
    id: 'credits_100',
    name: '100 Credits',
    credits: 100,
    price: 10, // $10
    priceId: process.env.STRIPE_PRICE_100 || '',
    popular: false,
  },
  {
    id: 'credits_500',
    name: '500 Credits',
    credits: 500,
    price: 40, // $40 (20% discount)
    priceId: process.env.STRIPE_PRICE_500 || '',
    popular: true,
  },
  {
    id: 'credits_1000',
    name: '1,000 Credits',
    credits: 1000,
    price: 70, // $70 (30% discount)
    priceId: process.env.STRIPE_PRICE_1000 || '',
    popular: false,
  },
  {
    id: 'credits_5000',
    name: '5,000 Credits',
    credits: 5000,
    price: 300, // $300 (40% discount)
    priceId: process.env.STRIPE_PRICE_5000 || '',
    popular: false,
  },
];

// Credit costs per action
export const CREDIT_COSTS = {
  CHARACTER_PORTRAIT: 25,     // Per character (3 variations)
  SHOT_IMAGE: 10,             // Per shot image
  SHOT_IMAGE_HD: 20,          // HD shot image
  SHOT_VIDEO: 50,             // Per video clip (5 sec)
  DIALOGUE_LINE: 5,           // Per dialogue line
  MUSIC_CUE: 30,              // Per music cue
  SFX: 10,                    // Per sound effect
  REGENERATE: 5,              // Regenerating an existing asset
};

// =============================================================================
// CHECKOUT SESSION
// =============================================================================

export interface CreateCheckoutParams {
  userId: string;
  creditPackId: string;
  successUrl: string;
  cancelUrl: string;
}

export async function createCheckoutSession(
  params: CreateCheckoutParams
): Promise<{ sessionId: string; url: string }> {
  const pack = CREDIT_PACKS.find(p => p.id === params.creditPackId);
  
  if (!pack) {
    throw new Error('Invalid credit pack');
  }
  
  if (!pack.priceId) {
    throw new Error('Stripe price ID not configured for this pack');
  }
  
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: [
      {
        price: pack.priceId,
        quantity: 1,
      },
    ],
    success_url: `${params.successUrl}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: params.cancelUrl,
    metadata: {
      userId: params.userId,
      creditPackId: params.creditPackId,
      credits: pack.credits.toString(),
    },
    client_reference_id: params.userId,
  });
  
  return {
    sessionId: session.id,
    url: session.url!,
  };
}

// =============================================================================
// WEBHOOK HANDLING
// =============================================================================

export interface WebhookResult {
  type: 'checkout.completed' | 'unknown';
  userId?: string;
  credits?: number;
  paymentIntentId?: string;
}

export async function handleWebhook(
  payload: string | Buffer,
  signature: string
): Promise<WebhookResult> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!;
  
  let event: Stripe.Event;
  
  try {
    event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
  } catch (err) {
    throw new Error(`Webhook signature verification failed: ${err}`);
  }
  
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      
      return {
        type: 'checkout.completed',
        userId: session.metadata?.userId,
        credits: parseInt(session.metadata?.credits || '0', 10),
        paymentIntentId: session.payment_intent as string,
      };
    }
    
    default:
      return { type: 'unknown' };
  }
}

// =============================================================================
// CREDIT MANAGEMENT
// =============================================================================

export interface CreditTransaction {
  id: string;
  userId: string;
  amount: number;
  type: 'purchase' | 'usage' | 'refund' | 'bonus';
  description: string;
  projectId?: string;
  jobId?: string;
  paymentId?: string;
  createdAt: Date;
}

// Calculate credits needed for a project
export function calculateProjectCredits(stats: {
  characters: number;
  shots: number;
  dialogueLines: number;
  musicCues: number;
  sfxCues: number;
}, settings: {
  imageVariations: number;
  videoEnabled: boolean;
  dialogueEnabled: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  hdImages?: boolean;
}): number {
  let credits = 0;
  
  // Character portraits (3 per character)
  credits += stats.characters * CREDIT_COSTS.CHARACTER_PORTRAIT;
  
  // Shot images
  const imageCost = settings.hdImages 
    ? CREDIT_COSTS.SHOT_IMAGE_HD 
    : CREDIT_COSTS.SHOT_IMAGE;
  credits += stats.shots * settings.imageVariations * imageCost;
  
  // Video (if enabled)
  if (settings.videoEnabled) {
    credits += stats.shots * CREDIT_COSTS.SHOT_VIDEO;
  }
  
  // Dialogue
  if (settings.dialogueEnabled) {
    credits += stats.dialogueLines * CREDIT_COSTS.DIALOGUE_LINE;
  }
  
  // Music
  if (settings.musicEnabled) {
    credits += stats.musicCues * CREDIT_COSTS.MUSIC_CUE;
  }
  
  // SFX
  if (settings.sfxEnabled) {
    credits += stats.sfxCues * CREDIT_COSTS.SFX;
  }
  
  return credits;
}

// =============================================================================
// USAGE TRACKING
// =============================================================================

export interface UsageRecord {
  type: keyof typeof CREDIT_COSTS;
  count: number;
  credits: number;
}

export function trackUsage(
  type: keyof typeof CREDIT_COSTS,
  count: number = 1
): UsageRecord {
  return {
    type,
    count,
    credits: CREDIT_COSTS[type] * count,
  };
}

// =============================================================================
// PORTAL SESSION (for managing payment methods)
// =============================================================================

export async function createPortalSession(
  customerId: string,
  returnUrl: string
): Promise<{ url: string }> {
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
  
  return { url: session.url };
}

// =============================================================================
// CUSTOMER MANAGEMENT
// =============================================================================

export async function getOrCreateCustomer(
  userId: string,
  email: string,
  name?: string
): Promise<string> {
  // Search for existing customer
  const customers = await stripe.customers.search({
    query: `metadata['userId']:'${userId}'`,
  });
  
  if (customers.data.length > 0) {
    return customers.data[0].id;
  }
  
  // Create new customer
  const customer = await stripe.customers.create({
    email,
    name,
    metadata: { userId },
  });
  
  return customer.id;
}

// =============================================================================
// REFUND
// =============================================================================

export async function refundPayment(
  paymentIntentId: string,
  amount?: number
): Promise<{ refundId: string }> {
  const refund = await stripe.refunds.create({
    payment_intent: paymentIntentId,
    amount: amount ? amount * 100 : undefined, // Convert to cents
  });
  
  return { refundId: refund.id };
}
