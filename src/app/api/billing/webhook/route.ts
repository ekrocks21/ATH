// =============================================================================
// /api/billing/webhook - Stripe webhook handler
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { handleWebhook } from '@/lib/billing/stripe';
import db from '@/lib/db';
import { v4 as uuid } from 'uuid';

export async function POST(request: NextRequest) {
  try {
    const payload = await request.text();
    const signature = request.headers.get('stripe-signature');
    
    if (!signature) {
      return NextResponse.json(
        { success: false, error: 'Missing stripe-signature header' },
        { status: 400 }
      );
    }
    
    const result = await handleWebhook(payload, signature);
    
    switch (result.type) {
      case 'checkout.completed':
        if (result.userId && result.credits) {
          // Add credits to user
          await db.user.update({
            where: { id: result.userId },
            data: {
              credits: { increment: result.credits },
            },
          });
          
          // Record transaction
          await db.creditTransaction.create({
            data: {
              id: uuid(),
              userId: result.userId,
              amount: result.credits,
              type: 'PURCHASE',
              description: `Purchased ${result.credits} credits`,
              paymentId: result.paymentIntentId,
            },
          });
          
          console.log(`Added ${result.credits} credits to user ${result.userId}`);
        }
        break;
        
      default:
        // Unhandled event type
        break;
    }
    
    return NextResponse.json({ received: true });
    
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json(
      { success: false, error: 'Webhook processing failed' },
      { status: 400 }
    );
  }
}

// Disable body parsing - Stripe needs raw body
export const config = {
  api: {
    bodyParser: false,
  },
};
