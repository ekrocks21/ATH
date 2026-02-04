// =============================================================================
// /api/billing/checkout - Create Stripe checkout session
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { createCheckoutSession, CREDIT_PACKS } from '@/lib/billing/stripe';

// GET /api/billing/checkout - Get available credit packs
export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      packs: CREDIT_PACKS.map(pack => ({
        id: pack.id,
        name: pack.name,
        credits: pack.credits,
        price: pack.price,
        pricePerCredit: (pack.price / pack.credits).toFixed(3),
        popular: pack.popular,
      })),
    },
  });
}

// POST /api/billing/checkout - Create checkout session
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    
    if (!body.creditPackId) {
      return NextResponse.json(
        { success: false, error: 'creditPackId required' },
        { status: 400 }
      );
    }
    
    if (!body.userId) {
      return NextResponse.json(
        { success: false, error: 'userId required' },
        { status: 400 }
      );
    }
    
    // Get base URL for redirects
    const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    
    const result = await createCheckoutSession({
      userId: body.userId,
      creditPackId: body.creditPackId,
      successUrl: `${origin}/billing/success`,
      cancelUrl: `${origin}/billing`,
    });
    
    return NextResponse.json({
      success: true,
      data: result,
    });
    
  } catch (error) {
    console.error('Checkout error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create checkout session' },
      { status: 500 }
    );
  }
}
