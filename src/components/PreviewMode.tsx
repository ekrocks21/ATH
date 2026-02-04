'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RefreshCw,
  Check,
  ChevronRight,
  Loader2,
  Sparkles,
  User,
  Film,
  Mic,
  Music,
  AlertCircle,
  Edit3,
  X,
  ThumbsUp,
  ThumbsDown,
  DollarSign,
  Clock,
  Zap,
  Eye,
  ArrowLeft,
} from 'lucide-react';

// =============================================================================
// TYPES
// =============================================================================

interface PreviewAsset {
  id: string;
  type: 'character' | 'shot' | 'dialogue' | 'music';
  targetId: string;
  name: string;
  prompt: string;
  url?: string;
  thumbnailUrl?: string;
  duration?: number;
  status: 'pending' | 'generating' | 'complete' | 'failed';
  error?: string;
  metadata?: Record<string, unknown>;
}

interface PreviewResult {
  id: string;
  assets: PreviewAsset[];
  totalCost: number;
  status: 'pending' | 'generating' | 'complete' | 'failed';
}

interface PreviewPlan {
  config: {
    characters: number;
    shots: number;
    dialogueLines: number;
    musicCues: number;
  };
  selection: {
    characters: Array<{ name: string; role: string; description?: string }>;
    shots: Array<{ code: string; framing: string; description?: string; characters: string[] }>;
    dialogueLines: Array<{ id: string; character: string; text: string }>;
    musicCues: Array<{ code: string; title: string; mood: string[] }>;
  };
  estimatedCost: number;
  costBreakdown: {
    characters: number;
    shots: number;
    dialogue: number;
    music: number;
  };
  estimatedTime: string;
}

interface PreviewModeProps {
  projectId: string;
  projectName: string;
  onApprove: () => void;
  onBack: () => void;
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export default function PreviewMode({ projectId, projectName, onApprove, onBack }: PreviewModeProps) {
  const [plan, setPlan] = useState<PreviewPlan | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingAsset, setEditingAsset] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState('');

  // Load preview or plan on mount
  useEffect(() => {
    loadPreview();
  }, [projectId]);

  const loadPreview = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/projects/${projectId}/preview`);
      const data = await res.json();

      if (data.success) {
        if (data.data.hasPreview) {
          setPreview(data.data.preview);
        } else {
          setPlan(data.data.plan);
        }
      } else {
        setError(data.error || 'Failed to load preview');
      }
    } catch (err) {
      setError('Failed to load preview');
    }

    setIsLoading(false);
  };

  const startPreview = async () => {
    setIsGenerating(true);
    setError(null);

    try {
      const res = await fetch(`/api/projects/${projectId}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const data = await res.json();

      if (data.success) {
        setPreview(data.data.preview);
        setPlan(null);
      } else {
        setError(data.error || 'Failed to generate preview');
      }
    } catch (err) {
      setError('Failed to generate preview');
    }

    setIsGenerating(false);
  };

  const regenerateAsset = async (assetId: string, newPrompt?: string) => {
    const asset = preview?.assets.find(a => a.id === assetId);
    if (!asset) return;

    // Update local state to show loading
    setPreview(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        assets: prev.assets.map(a =>
          a.id === assetId ? { ...a, status: 'generating' as const } : a
        ),
      };
    });

    try {
      const res = await fetch(`/api/projects/${projectId}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'regenerate',
          assetId,
          prompt: newPrompt,
        }),
      });

      const data = await res.json();

      if (data.success) {
        setPreview(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            assets: prev.assets.map(a =>
              a.id === assetId ? data.data.asset : a
            ),
          };
        });
      }
    } catch (err) {
      console.error('Regeneration failed');
    }

    setEditingAsset(null);
  };

  const approveAndContinue = async () => {
    // Apply any edited prompts to the full project
    try {
      await fetch(`/api/projects/${projectId}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply' }),
      });
    } catch (err) {
      console.error('Failed to apply preview changes');
    }

    onApprove();
  };

  const clearAndRestart = async () => {
    try {
      await fetch(`/api/projects/${projectId}/preview`, { method: 'DELETE' });
      setPreview(null);
      loadPreview();
    } catch (err) {
      console.error('Failed to clear preview');
    }
  };

  // Loading
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin mx-auto mb-4 text-orange-500" />
          <p className="text-gray-400">Loading preview...</p>
        </div>
      </div>
    );
  }

  // Generating
  if (isGenerating) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-24 h-24 mx-auto mb-6 relative">
            <div className="absolute inset-0 rounded-full border-4 border-gray-800" />
            <div className="absolute inset-0 rounded-full border-4 border-orange-500 border-t-transparent animate-spin" />
            <Sparkles className="absolute inset-0 m-auto w-10 h-10 text-orange-500" />
          </div>
          <h2 className="text-2xl font-bold mb-2">Generating Preview</h2>
          <p className="text-gray-400 mb-4">
            Creating {plan?.config.characters || 2} character portraits,{' '}
            {plan?.config.shots || 5} shot images, {plan?.config.dialogueLines || 3} dialogue clips,
            and {plan?.config.musicCues || 1} music sample...
          </p>
          <p className="text-sm text-gray-500">This takes 2-4 minutes. Please wait...</p>
        </div>
      </div>
    );
  }

  // Show preview results
  if (preview) {
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        {/* Header */}
        <header className="border-b border-gray-800 px-6 py-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={onBack} className="text-gray-400 hover:text-white">
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xl font-semibold">{projectName}</span>
              <span className="px-2 py-0.5 bg-orange-500/20 text-orange-500 text-xs rounded-full">
                Preview
              </span>
            </div>
            <button
              onClick={clearAndRestart}
              className="text-sm text-gray-400 hover:text-white"
            >
              Generate New Preview
            </button>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-6 py-8">
          {/* Status banner */}
          {preview.status === 'complete' && (
            <div className="bg-green-900/30 border border-green-800 rounded-lg p-4 mb-8 flex items-center gap-3">
              <Check className="w-5 h-5 text-green-500" />
              <div>
                <p className="font-medium text-green-400">Preview Complete</p>
                <p className="text-sm text-gray-400">
                  Review the samples below. Click any asset to edit its prompt and regenerate.
                </p>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 mb-8 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <p className="text-red-400">{error}</p>
            </div>
          )}

          {/* Assets Grid */}
          <div className="space-y-8">
            {/* Characters */}
            <AssetSection
              title="Character Portraits"
              icon={User}
              assets={preview.assets.filter(a => a.type === 'character')}
              onEdit={(id) => {
                const asset = preview.assets.find(a => a.id === id);
                setEditingAsset(id);
                setEditPrompt(asset?.prompt || '');
              }}
              onRegenerate={(id) => regenerateAsset(id)}
            />

            {/* Shots */}
            <AssetSection
              title="Shot Images"
              icon={Film}
              assets={preview.assets.filter(a => a.type === 'shot')}
              onEdit={(id) => {
                const asset = preview.assets.find(a => a.id === id);
                setEditingAsset(id);
                setEditPrompt(asset?.prompt || '');
              }}
              onRegenerate={(id) => regenerateAsset(id)}
              wide
            />

            {/* Dialogue */}
            <AssetSection
              title="Dialogue Audio"
              icon={Mic}
              assets={preview.assets.filter(a => a.type === 'dialogue')}
              onEdit={(id) => {
                const asset = preview.assets.find(a => a.id === id);
                setEditingAsset(id);
                setEditPrompt(asset?.prompt || '');
              }}
              onRegenerate={(id) => regenerateAsset(id)}
              audio
            />

            {/* Music */}
            <AssetSection
              title="Music"
              icon={Music}
              assets={preview.assets.filter(a => a.type === 'music')}
              onEdit={(id) => {
                const asset = preview.assets.find(a => a.id === id);
                setEditingAsset(id);
                setEditPrompt(asset?.prompt || '');
              }}
              onRegenerate={(id) => regenerateAsset(id)}
              audio
            />
          </div>

          {/* Action buttons */}
          <div className="mt-12 bg-gradient-to-r from-gray-900 to-gray-800 rounded-xl p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-medium">Happy with the preview?</h3>
                <p className="text-gray-400 mt-1">
                  Any prompt changes you made will be applied to full generation.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={onBack}
                  className="px-4 py-2 text-gray-400 hover:text-white"
                >
                  Adjust Settings
                </button>
                <button
                  onClick={approveAndContinue}
                  className="flex items-center gap-2 px-6 py-3 bg-orange-600 hover:bg-orange-500 rounded-lg font-medium"
                >
                  <Zap className="w-5 h-5" />
                  Generate Full Project
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Edit Prompt Modal */}
        {editingAsset && (
          <EditPromptModal
            asset={preview.assets.find(a => a.id === editingAsset)!}
            prompt={editPrompt}
            onPromptChange={setEditPrompt}
            onSave={() => regenerateAsset(editingAsset, editPrompt)}
            onClose={() => setEditingAsset(null)}
          />
        )}
      </div>
    );
  }

  // Show preview plan
  if (plan) {
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        {/* Header */}
        <header className="border-b border-gray-800 px-6 py-4">
          <div className="max-w-4xl mx-auto flex items-center gap-3">
            <button onClick={onBack} className="text-gray-400 hover:text-white">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <span className="text-xl font-semibold">{projectName}</span>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-6 py-8">
          {/* Hero */}
          <div className="text-center mb-10">
            <div className="w-20 h-20 mx-auto mb-4 bg-orange-500/20 rounded-full flex items-center justify-center">
              <Eye className="w-10 h-10 text-orange-500" />
            </div>
            <h1 className="text-3xl font-bold mb-2">Preview Mode</h1>
            <p className="text-gray-400 max-w-lg mx-auto">
              Test a small sample before generating your full project.
              Review quality, adjust prompts, then generate everything.
            </p>
          </div>

          {/* What you'll get */}
          <div className="bg-gray-900 rounded-xl p-6 mb-6">
            <h2 className="font-medium mb-4">Preview will generate:</h2>

            <div className="grid grid-cols-2 gap-4">
              {/* Characters */}
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center gap-2 text-orange-500 mb-3">
                  <User className="w-5 h-5" />
                  <span className="font-medium">{plan.config.characters} Character(s)</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {plan.selection.characters.map(c => (
                    <li key={c.name} className="text-gray-300">
                      {c.name} <span className="text-gray-500">({c.role})</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Shots */}
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center gap-2 text-blue-500 mb-3">
                  <Film className="w-5 h-5" />
                  <span className="font-medium">{plan.config.shots} Shots</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {plan.selection.shots.map(s => (
                    <li key={s.code} className="text-gray-300">
                      {s.code} <span className="text-gray-500">({s.framing})</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Dialogue */}
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center gap-2 text-green-500 mb-3">
                  <Mic className="w-5 h-5" />
                  <span className="font-medium">{plan.config.dialogueLines} Dialogue Lines</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {plan.selection.dialogueLines.map(d => (
                    <li key={d.id} className="text-gray-300 truncate">
                      <span className="font-medium">{d.character}:</span>{' '}
                      <span className="text-gray-500">"{d.text.slice(0, 40)}..."</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Music */}
              <div className="bg-gray-800 rounded-lg p-4">
                <div className="flex items-center gap-2 text-purple-500 mb-3">
                  <Music className="w-5 h-5" />
                  <span className="font-medium">{plan.config.musicCues} Music Cue</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {plan.selection.musicCues.map(m => (
                    <li key={m.code} className="text-gray-300">
                      {m.title || m.code}
                      {m.mood && <span className="text-gray-500"> ({m.mood.join(', ')})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Cost & Time */}
          <div className="grid grid-cols-2 gap-4 mb-8">
            <div className="bg-gray-900 rounded-lg p-5 text-center">
              <DollarSign className="w-8 h-8 mx-auto text-green-500 mb-2" />
              <p className="text-3xl font-bold">${plan.estimatedCost.toFixed(2)}</p>
              <p className="text-sm text-gray-500 mt-1">Preview cost</p>
            </div>
            <div className="bg-gray-900 rounded-lg p-5 text-center">
              <Clock className="w-8 h-8 mx-auto text-blue-500 mb-2" />
              <p className="text-3xl font-bold">{plan.estimatedTime}</p>
              <p className="text-sm text-gray-500 mt-1">Estimated time</p>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 mb-6 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <p className="text-red-400">{error}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between">
            <button onClick={onBack} className="text-gray-400 hover:text-white">
              ← Back to settings
            </button>
            <button
              onClick={startPreview}
              className="flex items-center gap-2 px-8 py-4 bg-orange-600 hover:bg-orange-500 rounded-xl font-medium"
            >
              <Sparkles className="w-5 h-5" />
              Generate Preview (${plan.estimatedCost.toFixed(2)})
            </button>
          </div>
        </main>
      </div>
    );
  }

  return null;
}

// =============================================================================
// ASSET SECTION
// =============================================================================

interface AssetSectionProps {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  assets: PreviewAsset[];
  onEdit: (id: string) => void;
  onRegenerate: (id: string) => void;
  wide?: boolean;
  audio?: boolean;
}

function AssetSection({ title, icon: Icon, assets, onEdit, onRegenerate, wide, audio }: AssetSectionProps) {
  if (assets.length === 0) return null;

  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-medium mb-4">
        <Icon className="w-5 h-5 text-orange-500" />
        {title}
      </h2>
      <div className={`grid ${wide ? 'grid-cols-2' : audio ? 'grid-cols-1' : 'grid-cols-3'} gap-4`}>
        {assets.map(asset => (
          <AssetCard
            key={asset.id}
            asset={asset}
            onEdit={() => onEdit(asset.id)}
            onRegenerate={() => onRegenerate(asset.id)}
            audio={audio}
          />
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// ASSET CARD
// =============================================================================

interface AssetCardProps {
  asset: PreviewAsset;
  onEdit: () => void;
  onRegenerate: () => void;
  audio?: boolean;
}

function AssetCard({ asset, onEdit, onRegenerate, audio }: AssetCardProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  // Loading state
  if (asset.status === 'generating') {
    return (
      <div className={`bg-gray-900 rounded-lg p-4 ${audio ? '' : 'aspect-video'} flex items-center justify-center`}>
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-orange-500" />
          <p className="text-sm text-gray-500">Generating...</p>
        </div>
      </div>
    );
  }

  // Failed state
  if (asset.status === 'failed') {
    return (
      <div className={`bg-gray-900 rounded-lg p-4 ${audio ? '' : 'aspect-video'} flex items-center justify-center`}>
        <div className="text-center">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
          <p className="text-sm text-red-400 mb-2">{asset.error || 'Failed'}</p>
          <button
            onClick={onRegenerate}
            className="text-sm text-orange-500 hover:text-orange-400"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Audio card
  if (audio) {
    return (
      <div className="bg-gray-900 rounded-lg p-4">
        <div className="flex items-center gap-4">
          <button
            onClick={togglePlay}
            disabled={!asset.url}
            className="w-12 h-12 bg-orange-500 hover:bg-orange-400 disabled:bg-gray-700 rounded-full flex items-center justify-center flex-shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 text-white" />
            ) : (
              <Play className="w-5 h-5 text-white ml-0.5" />
            )}
          </button>

          <div className="flex-1 min-w-0">
            <p className="font-medium truncate">{asset.name}</p>
            {asset.duration && (
              <p className="text-sm text-gray-500">{formatDuration(asset.duration)}</p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={onEdit}
              className="p-2 text-gray-500 hover:text-white rounded-lg hover:bg-gray-800"
              title="Edit prompt"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              onClick={onRegenerate}
              className="p-2 text-gray-500 hover:text-orange-500 rounded-lg hover:bg-gray-800"
              title="Regenerate"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {asset.thumbnailUrl && (
          <img
            src={asset.thumbnailUrl}
            alt="Waveform"
            className="mt-3 h-12 w-full object-cover rounded"
          />
        )}

        {asset.url && (
          <audio
            ref={audioRef}
            src={asset.url}
            onEnded={() => setIsPlaying(false)}
          />
        )}
      </div>
    );
  }

  // Image card
  return (
    <div className="bg-gray-900 rounded-lg overflow-hidden group">
      <div className="aspect-video relative">
        {asset.url ? (
          <img
            src={asset.url}
            alt={asset.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gray-800 flex items-center justify-center">
            <Film className="w-12 h-12 text-gray-700" />
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
          <button
            onClick={onEdit}
            className="p-2 bg-white/20 hover:bg-white/30 rounded-lg"
            title="Edit prompt"
          >
            <Edit3 className="w-5 h-5" />
          </button>
          <button
            onClick={onRegenerate}
            className="p-2 bg-white/20 hover:bg-white/30 rounded-lg"
            title="Regenerate"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="p-3">
        <p className="font-medium text-sm truncate">{asset.name}</p>
      </div>
    </div>
  );
}

// =============================================================================
// EDIT PROMPT MODAL
// =============================================================================

interface EditPromptModalProps {
  asset: PreviewAsset;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  onSave: () => void;
  onClose: () => void;
}

function EditPromptModal({ asset, prompt, onPromptChange, onSave, onClose }: EditPromptModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80" onClick={onClose}>
      <div
        className="bg-gray-900 rounded-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-800">
          <h2 className="font-medium">Edit Prompt: {asset.name}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4">
          <label className="block text-sm text-gray-400 mb-2">
            Generation Prompt
          </label>
          <textarea
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            className="w-full h-40 px-4 py-3 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-orange-500 resize-none"
            placeholder="Enter prompt..."
          />
          <p className="text-xs text-gray-500 mt-2">
            Edit the prompt and click "Regenerate" to create a new version.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 p-4 border-t border-gray-800">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-400 hover:text-white"
          >
            Cancel
          </button>
          <button
            onClick={onSave}
            className="flex items-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-500 rounded-lg font-medium"
          >
            <RefreshCw className="w-4 h-4" />
            Regenerate
          </button>
        </div>
      </div>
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
