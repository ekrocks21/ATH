'use client';

import { useState, useEffect } from 'react';
import { Coins, Check, Loader2, CreditCard, Sparkles } from 'lucide-react';

// =============================================================================
// TYPES
// =============================================================================

interface CreditPack {
  id: string;
  name: string;
  credits: number;
  price: number;
  pricePerCredit: string;
  popular: boolean;
}

interface CreditsPanelProps {
  userId: string;
  currentCredits: number;
  onPurchase?: () => void;
}

// =============================================================================
// CREDITS DISPLAY
// =============================================================================

export function CreditsDisplay({ credits }: { credits: number }) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-800 rounded-lg">
      <Coins className="w-4 h-4 text-yellow-500" />
      <span className="font-medium">{credits.toLocaleString()}</span>
      <span className="text-gray-500 text-sm">credits</span>
    </div>
  );
}

// =============================================================================
// CREDITS PANEL
// =============================================================================

export function CreditsPanel({ userId, currentCredits, onPurchase }: CreditsPanelProps) {
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPack, setSelectedPack] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  
  // Load credit packs
  useEffect(() => {
    fetch('/api/billing/checkout')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setPacks(data.data.packs);
          // Auto-select popular pack
          const popular = data.data.packs.find((p: CreditPack) => p.popular);
          if (popular) setSelectedPack(popular.id);
        }
      })
      .finally(() => setIsLoading(false));
  }, []);
  
  const handleCheckout = async () => {
    if (!selectedPack) return;
    
    setIsCheckingOut(true);
    
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, creditPackId: selectedPack }),
      });
      
      const data = await res.json();
      
      if (data.success && data.data.url) {
        window.location.href = data.data.url;
      } else {
        alert('Failed to start checkout');
      }
    } catch (error) {
      alert('Checkout error');
    }
    
    setIsCheckingOut(false);
  };
  
  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
      </div>
    );
  }
  
  return (
    <div className="bg-gray-900 rounded-xl p-6">
      {/* Current balance */}
      <div className="text-center mb-8">
        <p className="text-gray-400 text-sm mb-1">Your Balance</p>
        <div className="flex items-center justify-center gap-2">
          <Coins className="w-8 h-8 text-yellow-500" />
          <span className="text-4xl font-bold">{currentCredits.toLocaleString()}</span>
        </div>
        <p className="text-gray-500 text-sm mt-1">credits</p>
      </div>
      
      {/* Pack selection */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        {packs.map((pack) => (
          <button
            key={pack.id}
            onClick={() => setSelectedPack(pack.id)}
            className={`relative p-4 rounded-xl border-2 transition-all text-left ${
              selectedPack === pack.id
                ? 'border-orange-500 bg-orange-500/10'
                : 'border-gray-700 hover:border-gray-600'
            }`}
          >
            {pack.popular && (
              <div className="absolute -top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-orange-500 rounded text-xs font-medium">
                Popular
              </div>
            )}
            
            <p className="font-medium">{pack.name}</p>
            <p className="text-2xl font-bold mt-1">${pack.price}</p>
            <p className="text-sm text-gray-500">
              ${pack.pricePerCredit}/credit
            </p>
            
            {selectedPack === pack.id && (
              <div className="absolute top-3 right-3 w-5 h-5 bg-orange-500 rounded-full flex items-center justify-center">
                <Check className="w-3 h-3 text-white" />
              </div>
            )}
          </button>
        ))}
      </div>
      
      {/* Checkout button */}
      <button
        onClick={handleCheckout}
        disabled={!selectedPack || isCheckingOut}
        className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-orange-600 hover:bg-orange-500 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-xl font-medium transition-colors"
      >
        {isCheckingOut ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            Processing...
          </>
        ) : (
          <>
            <CreditCard className="w-5 h-5" />
            Purchase Credits
          </>
        )}
      </button>
      
      {/* Info */}
      <p className="text-center text-sm text-gray-500 mt-4">
        Secure payment via Stripe. Credits never expire.
      </p>
    </div>
  );
}

// =============================================================================
// COST ESTIMATE BREAKDOWN
// =============================================================================

interface CostBreakdownProps {
  stats: {
    characters: number;
    shots: number;
    dialogueLines: number;
    musicCues: number;
    sfxCues: number;
  };
  settings: {
    imageVariations: number;
    videoEnabled: boolean;
    dialogueEnabled: boolean;
    musicEnabled: boolean;
    sfxEnabled: boolean;
  };
}

export function CostBreakdown({ stats, settings }: CostBreakdownProps) {
  const costs = {
    CHARACTER_PORTRAIT: 25,
    SHOT_IMAGE: 10,
    SHOT_VIDEO: 50,
    DIALOGUE_LINE: 5,
    MUSIC_CUE: 30,
    SFX: 10,
  };
  
  const breakdown = [
    {
      label: 'Character Portraits',
      count: stats.characters * 3,
      credits: stats.characters * costs.CHARACTER_PORTRAIT,
      enabled: true,
    },
    {
      label: 'Shot Images',
      count: stats.shots * settings.imageVariations,
      credits: stats.shots * settings.imageVariations * costs.SHOT_IMAGE,
      enabled: true,
    },
    {
      label: 'Shot Videos',
      count: stats.shots,
      credits: stats.shots * costs.SHOT_VIDEO,
      enabled: settings.videoEnabled,
    },
    {
      label: 'Dialogue Lines',
      count: stats.dialogueLines,
      credits: stats.dialogueLines * costs.DIALOGUE_LINE,
      enabled: settings.dialogueEnabled,
    },
    {
      label: 'Music Cues',
      count: stats.musicCues,
      credits: stats.musicCues * costs.MUSIC_CUE,
      enabled: settings.musicEnabled,
    },
    {
      label: 'Sound Effects',
      count: stats.sfxCues,
      credits: stats.sfxCues * costs.SFX,
      enabled: settings.sfxEnabled,
    },
  ].filter(item => item.enabled && item.count > 0);
  
  const total = breakdown.reduce((sum, item) => sum + item.credits, 0);
  
  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <h4 className="font-medium mb-3 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-orange-500" />
        Credit Estimate
      </h4>
      
      <div className="space-y-2 mb-4">
        {breakdown.map((item) => (
          <div key={item.label} className="flex items-center justify-between text-sm">
            <span className="text-gray-400">
              {item.label} ({item.count})
            </span>
            <span>{item.credits.toLocaleString()}</span>
          </div>
        ))}
      </div>
      
      <div className="pt-3 border-t border-gray-700 flex items-center justify-between">
        <span className="font-medium">Total</span>
        <div className="flex items-center gap-1">
          <Coins className="w-4 h-4 text-yellow-500" />
          <span className="font-bold text-lg">{total.toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// INSUFFICIENT CREDITS WARNING
// =============================================================================

interface InsufficientCreditsProps {
  required: number;
  available: number;
  onBuyCredits: () => void;
}

export function InsufficientCredits({ required, available, onBuyCredits }: InsufficientCreditsProps) {
  const needed = required - available;
  
  return (
    <div className="bg-red-900/20 border border-red-800 rounded-lg p-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 bg-red-500/20 rounded-full flex items-center justify-center flex-shrink-0">
          <Coins className="w-5 h-5 text-red-500" />
        </div>
        
        <div className="flex-1">
          <h4 className="font-medium text-red-400">Insufficient Credits</h4>
          <p className="text-sm text-gray-400 mt-1">
            You need {needed.toLocaleString()} more credits to generate this project.
          </p>
          
          <div className="flex items-center gap-4 mt-3 text-sm">
            <div>
              <span className="text-gray-500">Required:</span>{' '}
              <span className="font-medium">{required.toLocaleString()}</span>
            </div>
            <div>
              <span className="text-gray-500">Available:</span>{' '}
              <span className="font-medium text-red-400">{available.toLocaleString()}</span>
            </div>
          </div>
          
          <button
            onClick={onBuyCredits}
            className="mt-4 px-4 py-2 bg-orange-600 hover:bg-orange-500 rounded-lg text-sm font-medium"
          >
            Buy Credits
          </button>
        </div>
      </div>
    </div>
  );
}

export default CreditsPanel;
