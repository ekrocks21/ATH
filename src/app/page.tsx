'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  Upload,
  FileText,
  Check,
  AlertCircle,
  Loader2,
  Download,
  Settings,
  Play,
  Trash2,
  ChevronRight,
  Film,
  Music,
  Mic,
  Image,
  X,
  Eye,
} from 'lucide-react';

// Dynamic import for PreviewMode to avoid SSR issues
const PreviewMode = dynamic(() => import('@/components/PreviewMode'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
    </div>
  ),
});

// =============================================================================
// TYPES
// =============================================================================

interface UploadedFile {
  id: string;
  filename: string;
  type: string;
  size: number;
  parsed: boolean;
  error?: string;
}

interface ProjectStats {
  scenes: number;
  shots: number;
  characters: number;
  dialogueLines: number;
  musicCues: number;
  sfxCues: number;
}

interface Character {
  name: string;
  role: string;
  dialogueCount: number;
  voiceId?: string;
}

interface GenerationSettings {
  imageVariations: number;
  videoEnabled: boolean;
  dialogueEnabled: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
}

interface Progress {
  phase: string;
  phases: Record<string, {
    status: string;
    completed: number;
    total: number;
    currentItem?: string;
  }>;
  overallPercent: number;
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

type AppState = 'upload' | 'review' | 'preview' | 'generating' | 'complete';

export default function StudioAIPage() {
  const [state, setState] = useState<AppState>('upload');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('New Project');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [stats, setStats] = useState<ProjectStats | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [settings, setSettings] = useState<GenerationSettings>({
    imageVariations: 1,
    videoEnabled: false,
    dialogueEnabled: true,
    musicEnabled: true,
    sfxEnabled: true,
  });
  const [progress, setProgress] = useState<Progress | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ==========================================================================
  // FILE HANDLING
  // ==========================================================================

  const createProject = async () => {
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: projectName }),
      });
      const data = await res.json();
      if (data.success) {
        setProjectId(data.data.projectId);
        return data.data.projectId;
      }
      throw new Error(data.error);
    } catch (err) {
      setError('Failed to create project');
      return null;
    }
  };

  const uploadFile = async (file: File, pid: string) => {
    const formData = new FormData();
    formData.append('file', file);
    
    const res = await fetch(`/api/projects/${pid}/upload`, {
      method: 'POST',
      body: formData,
    });
    return res.json();
  };

  const handleFiles = useCallback(async (fileList: FileList | File[]) => {
    setIsUploading(true);
    setError(null);
    
    try {
      // Create project if not exists
      let pid = projectId;
      if (!pid) {
        pid = await createProject();
        if (!pid) return;
      }
      
      // Upload each file
      const uploadedFiles: UploadedFile[] = [...files];
      
      for (const file of Array.from(fileList)) {
        const result = await uploadFile(file, pid);
        if (result.success) {
          uploadedFiles.push({
            id: result.data.fileId,
            filename: result.data.filename,
            type: result.data.type,
            size: result.data.size,
            parsed: false,
          });
        }
      }
      
      setFiles(uploadedFiles);
    } catch (err) {
      setError('Failed to upload files');
    } finally {
      setIsUploading(false);
    }
  }, [projectId, files, projectName]);

  const removeFile = (id: string) => {
    setFiles(files.filter(f => f.id !== id));
  };

  // ==========================================================================
  // PARSING
  // ==========================================================================

  const parseDocuments = async () => {
    if (!projectId) return;
    
    setIsParsing(true);
    setError(null);
    
    try {
      const res = await fetch(`/api/projects/${projectId}/parse`, {
        method: 'POST',
      });
      const data = await res.json();
      
      if (data.success) {
        setStats(data.data.stats);
        setCharacters(data.data.characters || []);
        setState('review');
      } else {
        setError(data.error || 'Failed to parse documents');
      }
    } catch (err) {
      setError('Failed to parse documents');
    } finally {
      setIsParsing(false);
    }
  };

  // ==========================================================================
  // GENERATION
  // ==========================================================================

  const startGeneration = async () => {
    if (!projectId) return;
    
    setError(null);
    setState('generating');
    
    try {
      const res = await fetch(`/api/projects/${projectId}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      
      if (!data.success) {
        setError(data.error || 'Failed to start generation');
        setState('review');
        return;
      }
      
      // Start listening for progress
      const eventSource = new EventSource(`/api/projects/${projectId}/progress`);
      
      eventSource.onmessage = (event) => {
        const update = JSON.parse(event.data);
        
        if (update.type === 'progress') {
          setProgress(update.progress);
        } else if (update.type === 'complete') {
          eventSource.close();
          setState('complete');
          fetchDownloadUrl();
        } else if (update.type === 'error' || update.error) {
          eventSource.close();
          setError(update.error || 'Generation failed');
          setState('review');
        }
      };
      
      eventSource.onerror = () => {
        eventSource.close();
      };
      
    } catch (err) {
      setError('Failed to start generation');
      setState('review');
    }
  };

  const fetchDownloadUrl = async () => {
    if (!projectId) return;
    
    try {
      const res = await fetch(`/api/projects/${projectId}/download`);
      const data = await res.json();
      
      if (data.success) {
        setDownloadUrl(data.data.url);
      }
    } catch (err) {
      console.error('Failed to get download URL');
    }
  };

  // ==========================================================================
  // COST ESTIMATION
  // ==========================================================================

  const estimateCost = () => {
    if (!stats) return 0;
    
    let cost = 0;
    
    // Characters (3 portraits each at $0.04)
    cost += stats.characters * 3 * 0.04;
    
    // Shots (based on variations)
    cost += stats.shots * settings.imageVariations * 0.04;
    
    // Dialogue ($0.03 per 1k chars, ~50 chars/line)
    if (settings.dialogueEnabled) {
      cost += stats.dialogueLines * 50 * 0.00003;
    }
    
    // Music ($0.10/min, ~2 min/cue)
    if (settings.musicEnabled) {
      cost += stats.musicCues * 2 * 0.10;
    }
    
    // SFX ($0.05 each)
    if (settings.sfxEnabled) {
      cost += stats.sfxCues * 0.05;
    }
    
    return cost;
  };

  // ==========================================================================
  // DRAG & DROP
  // ==========================================================================

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    handleFiles(e.dataTransfer.files);
  };

  // ==========================================================================
  // RENDER: UPLOAD STATE
  // ==========================================================================

  if (state === 'upload') {
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        <Header />
        
        <main className="max-w-4xl mx-auto px-6 py-12">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">Upload Production Documents</h1>
            <p className="text-gray-400">
              Drop your screenplay, shot library, character bible, and more
            </p>
          </div>

          {/* Project Name */}
          <div className="mb-6">
            <label className="block text-sm text-gray-400 mb-2">Project Name</label>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full px-4 py-3 bg-gray-900 border border-gray-800 rounded-lg focus:outline-none focus:border-orange-500"
              placeholder="My Film Project"
            />
          </div>

          {/* Drop Zone */}
          <div
            className="border-2 border-dashed border-gray-700 rounded-xl p-12 text-center hover:border-gray-600 transition-colors cursor-pointer mb-6"
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.txt,.fountain,.fdx,.json"
              className="hidden"
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
            />
            
            {isUploading ? (
              <Loader2 className="w-12 h-12 mx-auto text-gray-500 animate-spin" />
            ) : (
              <Upload className="w-12 h-12 mx-auto text-gray-500" />
            )}
            
            <p className="mt-4 text-lg">Drop files here or click to browse</p>
            <p className="mt-2 text-sm text-gray-500">
              Supports: .fountain, .fdx, .md, .txt, .json
            </p>
          </div>

          {/* Uploaded Files */}
          {files.length > 0 && (
            <div className="space-y-2 mb-6">
              {files.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between p-4 bg-gray-900 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-gray-500" />
                    <div>
                      <p className="font-medium">{file.filename}</p>
                      <p className="text-sm text-gray-500">{file.type}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => removeFile(file.id)}
                    className="p-2 text-gray-500 hover:text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="p-4 bg-red-900/30 border border-red-800 rounded-lg mb-6">
              <p className="text-red-400">{error}</p>
            </div>
          )}

          {/* Parse Button */}
          <button
            onClick={parseDocuments}
            disabled={files.length === 0 || isParsing}
            className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-orange-600 hover:bg-orange-500 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-xl font-medium transition-colors"
          >
            {isParsing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Parsing Documents...
              </>
            ) : (
              <>
                Parse Documents
                <ChevronRight className="w-5 h-5" />
              </>
            )}
          </button>
        </main>
      </div>
    );
  }

  // ==========================================================================
  // RENDER: REVIEW STATE
  // ==========================================================================

  if (state === 'review' && stats) {
    const cost = estimateCost();
    
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        <Header />
        
        <main className="max-w-4xl mx-auto px-6 py-12">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">{projectName}</h1>
            <p className="text-gray-400">Review extracted data and configure generation</p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-4 mb-8">
            <StatCard icon={Film} label="Scenes" value={stats.scenes} />
            <StatCard icon={Image} label="Shots" value={stats.shots} />
            <StatCard icon={Mic} label="Characters" value={stats.characters} />
            <StatCard icon={FileText} label="Dialogue Lines" value={stats.dialogueLines} />
            <StatCard icon={Music} label="Music Cues" value={stats.musicCues} />
            <StatCard icon={Music} label="SFX" value={stats.sfxCues} />
          </div>

          {/* Settings */}
          <div className="bg-gray-900 rounded-xl p-6 mb-8">
            <h3 className="font-medium mb-4 flex items-center gap-2">
              <Settings className="w-5 h-5" /> Generation Settings
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-2">
                  Image Variations per Shot
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      onClick={() => setSettings(s => ({ ...s, imageVariations: n }))}
                      className={`px-4 py-2 rounded-lg ${
                        settings.imageVariations === n
                          ? 'bg-orange-600'
                          : 'bg-gray-800 hover:bg-gray-700'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <ToggleSetting
                  label="Generate Dialogue Audio"
                  description={`${stats.dialogueLines} lines`}
                  enabled={settings.dialogueEnabled}
                  onChange={(v) => setSettings(s => ({ ...s, dialogueEnabled: v }))}
                />
                <ToggleSetting
                  label="Generate Music"
                  description={`${stats.musicCues} cues`}
                  enabled={settings.musicEnabled}
                  onChange={(v) => setSettings(s => ({ ...s, musicEnabled: v }))}
                />
                <ToggleSetting
                  label="Generate Sound Effects"
                  description={`${stats.sfxCues} effects`}
                  enabled={settings.sfxEnabled}
                  onChange={(v) => setSettings(s => ({ ...s, sfxEnabled: v }))}
                />
              </div>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="p-4 bg-red-900/30 border border-red-800 rounded-lg mb-6">
              <p className="text-red-400">{error}</p>
            </div>
          )}

          {/* Cost Estimate & Generate */}
          <div className="bg-gradient-to-r from-gray-900 to-gray-800 rounded-xl p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-400">Estimated Cost</p>
                <p className="text-3xl font-bold">${cost.toFixed(2)}</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setState('preview')}
                  className="flex items-center gap-2 px-6 py-4 bg-gray-700 hover:bg-gray-600 rounded-xl font-medium transition-colors"
                >
                  <Eye className="w-5 h-5" />
                  Preview First (~$0.50)
                </button>
                <button
                  onClick={startGeneration}
                  className="flex items-center gap-2 px-8 py-4 bg-orange-600 hover:bg-orange-500 rounded-xl font-medium transition-colors"
                >
                  <Play className="w-5 h-5" />
                  Generate All
                </button>
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-3">
              💡 <strong>Tip:</strong> Use Preview to test quality with a few assets before full generation.
            </p>
          </div>
        </main>
      </div>
    );
  }

  // ==========================================================================
  // RENDER: PREVIEW STATE
  // ==========================================================================

  if (state === 'preview') {
    return (
      <PreviewMode
        projectId={projectId!}
        projectName={projectName}
        onApprove={() => {
          setState('generating');
          startGeneration();
        }}
        onBack={() => setState('review')}
      />
    );
  }

  // ==========================================================================
  // RENDER: GENERATING STATE
  // ==========================================================================

  if (state === 'generating') {
    const percent = progress?.overallPercent || 0;
    const currentPhase = progress?.phase || 'Starting...';
    const phaseData = progress?.phases?.[currentPhase];
    
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        <Header />
        
        <main className="max-w-4xl mx-auto px-6 py-12">
          <div className="text-center mb-12">
            <Loader2 className="w-16 h-16 mx-auto text-orange-500 animate-spin mb-4" />
            <h1 className="text-3xl font-bold mb-2">Generating Assets</h1>
            <p className="text-gray-400">
              {phaseData?.currentItem || formatPhaseName(currentPhase)}
            </p>
          </div>

          {/* Progress Bar */}
          <div className="mb-8">
            <div className="h-3 bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-orange-500 to-red-500 transition-all duration-500"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="text-center mt-2 text-gray-400">{percent}% complete</p>
          </div>

          {/* Phase List */}
          {progress?.phases && (
            <div className="space-y-2">
              {Object.entries(progress.phases).map(([phase, data]) => (
                <div
                  key={phase}
                  className="flex items-center justify-between p-4 bg-gray-900 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    {data.status === 'complete' && (
                      <Check className="w-5 h-5 text-green-500" />
                    )}
                    {data.status === 'processing' && (
                      <Loader2 className="w-5 h-5 text-orange-500 animate-spin" />
                    )}
                    {data.status === 'pending' && (
                      <div className="w-5 h-5 rounded-full border-2 border-gray-600" />
                    )}
                    <span>{formatPhaseName(phase)}</span>
                  </div>
                  <span className="text-gray-500">
                    {data.completed}/{data.total}
                  </span>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ==========================================================================
  // RENDER: COMPLETE STATE
  // ==========================================================================

  if (state === 'complete') {
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        <Header />
        
        <main className="max-w-4xl mx-auto px-6 py-12">
          <div className="text-center mb-12">
            <div className="w-20 h-20 mx-auto bg-green-500/20 rounded-full flex items-center justify-center mb-4">
              <Check className="w-10 h-10 text-green-500" />
            </div>
            <h1 className="text-3xl font-bold mb-2">Generation Complete!</h1>
            <p className="text-gray-400">Your assets are ready to download</p>
          </div>

          {/* Download Card */}
          <div className="bg-gray-900 rounded-xl p-8 text-center">
            <div className="w-16 h-16 mx-auto bg-gray-800 rounded-xl flex items-center justify-center mb-4 text-3xl">
              📦
            </div>
            <h2 className="text-xl font-medium mb-1">{projectName}_Assets.zip</h2>
            <p className="text-gray-500 mb-6">
              {stats?.shots} shots • {stats?.dialogueLines} audio clips • {stats?.musicCues} tracks
            </p>
            
            {downloadUrl ? (
              <a
                href={downloadUrl}
                download
                className="inline-flex items-center gap-2 px-8 py-4 bg-orange-600 hover:bg-orange-500 rounded-xl font-medium transition-colors"
              >
                <Download className="w-5 h-5" />
                Download ZIP
              </a>
            ) : (
              <button
                onClick={fetchDownloadUrl}
                className="inline-flex items-center gap-2 px-8 py-4 bg-orange-600 hover:bg-orange-500 rounded-xl font-medium transition-colors"
              >
                <Loader2 className="w-5 h-5 animate-spin" />
                Preparing Download...
              </button>
            )}
          </div>

          {/* Start New */}
          <div className="text-center mt-8">
            <button
              onClick={() => {
                setState('upload');
                setProjectId(null);
                setFiles([]);
                setStats(null);
                setProgress(null);
                setDownloadUrl(null);
              }}
              className="text-gray-400 hover:text-white"
            >
              Start New Project
            </button>
          </div>
        </main>
      </div>
    );
  }

  return null;
}

// =============================================================================
// SUB-COMPONENTS
// =============================================================================

function Header() {
  return (
    <header className="border-b border-gray-800 px-6 py-4">
      <div className="max-w-4xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gradient-to-br from-orange-500 to-red-600 rounded-lg" />
          <span className="text-xl font-semibold text-white">StudioAI</span>
        </div>
      </div>
    </header>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: any; label: string; value: number }) {
  return (
    <div className="bg-gray-900 rounded-xl p-4">
      <div className="flex items-center gap-2 text-gray-400 mb-1">
        <Icon className="w-4 h-4" />
        <span className="text-sm">{label}</span>
      </div>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

function ToggleSetting({
  label,
  description,
  enabled,
  onChange,
}: {
  label: string;
  description: string;
  enabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between p-3 bg-gray-800 rounded-lg cursor-pointer">
      <div>
        <p className="font-medium">{label}</p>
        <p className="text-sm text-gray-500">{description}</p>
      </div>
      <div
        className={`w-12 h-6 rounded-full transition-colors ${
          enabled ? 'bg-orange-600' : 'bg-gray-600'
        }`}
        onClick={() => onChange(!enabled)}
      >
        <div
          className={`w-5 h-5 rounded-full bg-white m-0.5 transition-transform ${
            enabled ? 'translate-x-6' : ''
          }`}
        />
      </div>
    </label>
  );
}

function formatPhaseName(phase: string): string {
  const names: Record<string, string> = {
    CHARACTER_PORTRAIT: 'Character Portraits',
    SHOT_IMAGE: 'Shot Images',
    SHOT_VIDEO: 'Shot Videos',
    DIALOGUE: 'Dialogue Audio',
    MUSIC: 'Music',
    SFX: 'Sound Effects',
  };
  return names[phase] || phase;
}
