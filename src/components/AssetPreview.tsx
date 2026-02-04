'use client';

import { useState, useEffect } from 'react';
import {
  RefreshCw,
  Check,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Edit3,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  Image as ImageIcon,
  Film,
  Music,
  Mic,
  Sparkles,
} from 'lucide-react';

// =============================================================================
// TYPES
// =============================================================================

interface Asset {
  id: string;
  type: 'IMAGE' | 'VIDEO' | 'AUDIO';
  category: string;
  targetId: string;
  variant: number;
  filename: string;
  url: string;
  thumbnailUrl?: string;
  duration?: number;
  selected: boolean;
  metadata?: Record<string, unknown>;
}

interface AssetPreviewProps {
  projectId: string;
  assets: Asset[];
  category: string;
  onSelect?: (assetId: string) => void;
  onRegenerate?: (assetId: string, prompt?: string) => void;
}

// =============================================================================
// ASSET GRID
// =============================================================================

export function AssetGrid({
  projectId,
  assets,
  category,
  onSelect,
  onRegenerate,
}: AssetPreviewProps) {
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  
  // Group assets by targetId
  const grouped: Record<string, Asset[]> = {};
  for (const asset of assets) {
    if (!grouped[asset.targetId]) {
      grouped[asset.targetId] = [];
    }
    grouped[asset.targetId].push(asset);
  }
  
  return (
    <div className="space-y-6">
      {Object.entries(grouped).map(([targetId, variants]) => (
        <div key={targetId} className="bg-gray-900 rounded-xl p-4">
          <h3 className="text-sm font-medium text-gray-400 mb-3">{targetId}</h3>
          
          <div className="flex gap-3 overflow-x-auto pb-2">
            {variants.map((asset) => (
              <AssetThumbnail
                key={asset.id}
                asset={asset}
                isSelected={asset.selected}
                onClick={() => setSelectedAsset(asset)}
                onSelect={() => onSelect?.(asset.id)}
              />
            ))}
            
            {/* Add variation button */}
            {onRegenerate && (
              <button
                onClick={() => {
                  const selected = variants.find(v => v.selected) || variants[0];
                  onRegenerate(selected.id);
                }}
                className="flex-shrink-0 w-24 h-24 border-2 border-dashed border-gray-700 rounded-lg flex flex-col items-center justify-center text-gray-500 hover:border-orange-500 hover:text-orange-500 transition-colors"
              >
                <Sparkles className="w-5 h-5 mb-1" />
                <span className="text-xs">Generate</span>
              </button>
            )}
          </div>
        </div>
      ))}
      
      {/* Detail Modal */}
      {selectedAsset && (
        <AssetDetailModal
          asset={selectedAsset}
          projectId={projectId}
          onClose={() => setSelectedAsset(null)}
          onRegenerate={onRegenerate}
        />
      )}
    </div>
  );
}

// =============================================================================
// ASSET THUMBNAIL
// =============================================================================

interface AssetThumbnailProps {
  asset: Asset;
  isSelected: boolean;
  onClick: () => void;
  onSelect?: () => void;
}

function AssetThumbnail({ asset, isSelected, onClick, onSelect }: AssetThumbnailProps) {
  const [isHovered, setIsHovered] = useState(false);
  
  const getCategoryIcon = () => {
    switch (asset.category) {
      case 'character':
      case 'shot':
        return ImageIcon;
      case 'dialogue':
        return Mic;
      case 'music':
        return Music;
      case 'sfx':
        return Volume2;
      default:
        return Film;
    }
  };
  
  const Icon = getCategoryIcon();
  
  return (
    <div
      className={`relative flex-shrink-0 w-24 h-24 rounded-lg overflow-hidden cursor-pointer transition-all ${
        isSelected ? 'ring-2 ring-orange-500' : 'ring-1 ring-gray-700'
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {/* Thumbnail */}
      {asset.thumbnailUrl ? (
        <img
          src={asset.thumbnailUrl}
          alt={asset.targetId}
          className="w-full h-full object-cover"
        />
      ) : asset.type === 'IMAGE' ? (
        <img
          src={asset.url}
          alt={asset.targetId}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-gray-800 flex items-center justify-center">
          <Icon className="w-8 h-8 text-gray-600" />
        </div>
      )}
      
      {/* Variant badge */}
      <div className="absolute top-1 left-1 px-1.5 py-0.5 bg-black/70 rounded text-[10px] font-medium">
        v{asset.variant + 1}
      </div>
      
      {/* Selected indicator */}
      {isSelected && (
        <div className="absolute top-1 right-1 w-5 h-5 bg-orange-500 rounded-full flex items-center justify-center">
          <Check className="w-3 h-3 text-white" />
        </div>
      )}
      
      {/* Hover overlay */}
      {isHovered && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
          {onSelect && !isSelected && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onSelect();
              }}
              className="px-2 py-1 bg-orange-500 rounded text-xs font-medium"
            >
              Select
            </button>
          )}
        </div>
      )}
      
      {/* Audio duration */}
      {asset.type === 'AUDIO' && asset.duration && (
        <div className="absolute bottom-1 right-1 px-1.5 py-0.5 bg-black/70 rounded text-[10px]">
          {formatDuration(asset.duration)}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// ASSET DETAIL MODAL
// =============================================================================

interface AssetDetailModalProps {
  asset: Asset;
  projectId: string;
  onClose: () => void;
  onRegenerate?: (assetId: string, prompt?: string) => void;
}

function AssetDetailModal({ asset, projectId, onClose, onRegenerate }: AssetDetailModalProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [isLoadingPrompt, setIsLoadingPrompt] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  
  // Load prompt
  useEffect(() => {
    if (showPromptEditor && !prompt) {
      loadPrompt();
    }
  }, [showPromptEditor]);
  
  const loadPrompt = async () => {
    setIsLoadingPrompt(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/regenerate?assetId=${asset.id}`);
      const data = await res.json();
      if (data.success && data.data.prompt) {
        setPrompt(data.data.prompt);
      }
    } catch (err) {
      console.error('Failed to load prompt');
    }
    setIsLoadingPrompt(false);
  };
  
  const handleRegenerate = async () => {
    if (!onRegenerate) return;
    
    setIsRegenerating(true);
    await onRegenerate(asset.id, showPromptEditor ? prompt : undefined);
    setIsRegenerating(false);
    onClose();
  };
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <div>
            <h2 className="font-medium">{asset.targetId}</h2>
            <p className="text-sm text-gray-500">Variant {asset.variant + 1}</p>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        {/* Content */}
        <div className="p-4">
          {/* Image/Video Preview */}
          {asset.type === 'IMAGE' && (
            <img
              src={asset.url}
              alt={asset.targetId}
              className="w-full rounded-lg"
            />
          )}
          
          {asset.type === 'VIDEO' && (
            <video
              src={asset.url}
              controls
              autoPlay
              loop
              muted={isMuted}
              className="w-full rounded-lg"
            />
          )}
          
          {asset.type === 'AUDIO' && (
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="w-12 h-12 bg-orange-500 rounded-full flex items-center justify-center"
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 text-white" />
                  ) : (
                    <Play className="w-5 h-5 text-white ml-1" />
                  )}
                </button>
                
                {asset.thumbnailUrl && (
                  <img
                    src={asset.thumbnailUrl}
                    alt="Waveform"
                    className="flex-1 h-16 object-cover rounded"
                  />
                )}
                
                <div className="text-right">
                  <p className="text-lg font-medium">
                    {formatDuration(asset.duration || 0)}
                  </p>
                  <p className="text-sm text-gray-500">{asset.category}</p>
                </div>
              </div>
              
              <audio
                src={asset.url}
                onEnded={() => setIsPlaying(false)}
                ref={(el) => {
                  if (el) {
                    if (isPlaying) el.play();
                    else el.pause();
                  }
                }}
              />
            </div>
          )}
        </div>
        
        {/* Prompt Editor */}
        {showPromptEditor && (
          <div className="px-4 pb-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <label className="block text-sm text-gray-400 mb-2">Generation Prompt</label>
              {isLoadingPrompt ? (
                <div className="flex items-center gap-2 text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading prompt...
                </div>
              ) : (
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full h-32 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-orange-500"
                  placeholder="Enter custom prompt..."
                />
              )}
            </div>
          </div>
        )}
        
        {/* Actions */}
        {onRegenerate && (
          <div className="flex items-center justify-between p-4 border-t border-gray-800">
            <button
              onClick={() => setShowPromptEditor(!showPromptEditor)}
              className="flex items-center gap-2 text-gray-400 hover:text-white"
            >
              <Edit3 className="w-4 h-4" />
              {showPromptEditor ? 'Hide Prompt' : 'Edit Prompt'}
            </button>
            
            <button
              onClick={handleRegenerate}
              disabled={isRegenerating}
              className="flex items-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-500 disabled:bg-gray-700 rounded-lg font-medium"
            >
              {isRegenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Regenerating...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Regenerate
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// ASSET CAROUSEL
// =============================================================================

interface AssetCarouselProps {
  assets: Asset[];
  onSelect?: (assetId: string) => void;
}

export function AssetCarousel({ assets, onSelect }: AssetCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  
  if (assets.length === 0) return null;
  
  const current = assets[currentIndex];
  
  return (
    <div className="relative">
      {/* Main display */}
      <div className="aspect-video bg-gray-900 rounded-lg overflow-hidden">
        {current.type === 'IMAGE' ? (
          <img
            src={current.url}
            alt={current.targetId}
            className="w-full h-full object-contain"
          />
        ) : current.type === 'VIDEO' ? (
          <video
            src={current.url}
            controls
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Volume2 className="w-16 h-16 text-gray-600" />
          </div>
        )}
      </div>
      
      {/* Navigation */}
      {assets.length > 1 && (
        <>
          <button
            onClick={() => setCurrentIndex(i => (i - 1 + assets.length) % assets.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center hover:bg-black/70"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            onClick={() => setCurrentIndex(i => (i + 1) % assets.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/50 rounded-full flex items-center justify-center hover:bg-black/70"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}
      
      {/* Dots */}
      <div className="flex items-center justify-center gap-1.5 mt-3">
        {assets.map((asset, i) => (
          <button
            key={asset.id}
            onClick={() => setCurrentIndex(i)}
            className={`w-2 h-2 rounded-full transition-colors ${
              i === currentIndex ? 'bg-orange-500' : 'bg-gray-600'
            }`}
          />
        ))}
      </div>
      
      {/* Select button */}
      {onSelect && !current.selected && (
        <button
          onClick={() => onSelect(current.id)}
          className="mt-3 w-full py-2 bg-orange-600 hover:bg-orange-500 rounded-lg font-medium"
        >
          Select This Version
        </button>
      )}
    </div>
  );
}

// =============================================================================
// HELPERS
// =============================================================================

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default AssetGrid;
