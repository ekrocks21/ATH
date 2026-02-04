// =============================================================================
// StudioAI MVP - Type Definitions
// =============================================================================

// =============================================================================
// PARSED DOCUMENT TYPES
// =============================================================================

export interface ParsedScreenplay {
  title: string;
  author?: string;
  scenes: ParsedScene[];
  characters: string[];
}

export interface ParsedScene {
  number: number;
  heading: string;
  location: string;
  timeOfDay: string;
  interior: boolean;
  exterior: boolean;
  action: string[];
  dialogueLines: DialogueLine[];
}

export interface DialogueLine {
  id: string;
  character: string;
  text: string;
  parenthetical?: string;
  lineNumber: number;
}

export interface ParsedShot {
  id: string;
  code: string;           // "SC01-001"
  sceneNumber: number;
  framing: string;        // "EXTREME WIDE", "CLOSE-UP", etc.
  description: string;
  action?: string;
  characters: string[];
  duration: number;       // seconds
  cameraMovement?: string;
  prompt: string;         // AI generation prompt
  vfx?: string;
}

export interface ParsedCharacter {
  id: string;
  name: string;
  role: 'lead' | 'supporting' | 'minor' | 'extra';
  description: string;
  age?: string;
  gender?: string;
  physicalDescription?: string;
  personality?: string;
  voiceDescription?: string;
  voiceId?: string;
  voiceSettings: {
    stability: number;
    similarity: number;
    style: number;
  };
  promptAnchors: {
    face?: string;
    hair?: string;
    build?: string;
    clothing?: string;
    distinctive?: string;
    seedPrompt?: string;
    referencePrompt?: string;
    negativePrompt?: string;
    expressions?: string;
  };
  dialogueCount: number;
}

export interface ParsedMusicCue {
  id: string;
  code: string;           // "M01"
  title: string;
  description: string;
  mood: string[];
  duration: number;       // seconds
  sceneNumbers: number[];
  prompt: string;
  instrumental: boolean;
  tempo?: string;
  style?: string;
}

export interface ParsedSFXCue {
  id: string;
  name: string;
  description: string;
  prompt: string;
  sceneNumbers?: number[];
}

export interface StyleGuide {
  era?: string;
  filmStock?: string;
  aspectRatio?: string;
  colorPalette?: string[];
  lighting?: string;
  grain?: string;
  globalPromptSuffix: string;
}

// =============================================================================
// PROJECT TYPES
// =============================================================================

export interface ProjectStats {
  scenes: number;
  shots: number;
  characters: number;
  dialogueLines: number;
  musicCues: number;
  sfxCues: number;
}

export interface GenerationProgress {
  phase: string;
  phases: {
    [key: string]: {
      status: 'pending' | 'processing' | 'complete' | 'failed';
      completed: number;
      total: number;
      currentItem?: string;
    };
  };
  overallPercent: number;
  estimatedTimeRemaining?: number;
}

// =============================================================================
// API TYPES
// =============================================================================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface CreateProjectResponse {
  projectId: string;
}

export interface UploadFileResponse {
  fileId: string;
  filename: string;
  type: string;
}

export interface ParseResponse {
  stats: ProjectStats;
  warnings: string[];
}

export interface GenerateRequest {
  settings: GenerationSettings;
  selectedScenes?: number[];
  selectedCharacters?: string[];
}

export interface GenerationSettings {
  imageVariations: number;      // 1-3
  videoEnabled: boolean;
  dialogueEnabled: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
}

export interface ProgressUpdate {
  type: 'progress' | 'asset' | 'complete' | 'error';
  progress?: GenerationProgress;
  asset?: {
    id: string;
    type: string;
    targetId: string;
    url: string;
    thumbnailUrl?: string;
  };
  error?: string;
}

// =============================================================================
// GENERATION TYPES
// =============================================================================

export interface ImageGenerationRequest {
  prompt: string;
  width?: number;
  height?: number;
  style?: 'natural' | 'vivid';
  n?: number;
}

export interface ImageGenerationResult {
  url: string;
  revisedPrompt?: string;
}

export interface VoiceGenerationRequest {
  text: string;
  voiceId: string;
  stability?: number;
  similarity?: number;
  style?: number;
}

export interface VoiceGenerationResult {
  audioData: Buffer;
  duration: number;
}

export interface MusicGenerationRequest {
  prompt: string;
  duration: number;
  instrumental: boolean;
  style?: string;
  tempo?: string;
}

export interface MusicGenerationResult {
  audioData: Buffer;
  audioUrl?: string;
  duration: number;
}

// Video generation types
export interface VideoGenerationRequest {
  imageUrl: string;
  prompt?: string;
  duration: 5 | 10;
  motionAmount?: 'low' | 'medium' | 'high';
}

export interface VideoGenerationResult {
  videoUrl: string;
  duration: number;
}

// =============================================================================
// COST ESTIMATES
// =============================================================================

export const COSTS = {
  IMAGE: 0.04,           // Per DALL-E image
  VOICE_PER_CHAR: 0.00003, // Per character with ElevenLabs
  MUSIC_PER_MIN: 0.10,   // Per minute of music
  SFX: 0.05,             // Per SFX
  VIDEO_PER_SEC: 0.05,   // Per second of video (Runway)
} as const;

export function estimateCost(stats: ProjectStats, settings: GenerationSettings): number {
  let cost = 0;
  
  // Characters (3 portraits each)
  cost += stats.characters * 3 * COSTS.IMAGE;
  
  // Shots (1-3 variations based on settings)
  cost += stats.shots * settings.imageVariations * COSTS.IMAGE;
  
  // Dialogue (estimate 50 chars average per line)
  if (settings.dialogueEnabled) {
    cost += stats.dialogueLines * 50 * COSTS.VOICE_PER_CHAR;
  }
  
  // Music (estimate 2 min average per cue)
  if (settings.musicEnabled) {
    cost += stats.musicCues * 2 * COSTS.MUSIC_PER_MIN;
  }
  
  // SFX
  if (settings.sfxEnabled) {
    cost += stats.sfxCues * COSTS.SFX;
  }
  
  // Video (4 sec per shot, only if enabled)
  if (settings.videoEnabled) {
    cost += stats.shots * 4 * COSTS.VIDEO_PER_SEC;
  }
  
  return cost;
}

// =============================================================================
// UTILITY TYPES
// =============================================================================

export type FileType =
  | 'SCREENPLAY'
  | 'SHOT_LIBRARY'
  | 'CHARACTER_BIBLE'
  | 'MUSIC_SUITE'
  | 'AUDIO_GUIDE'
  | 'STYLE_GUIDE'
  | 'DIALOGUE_SCRIPT'
  | 'OTHER';

export type JobType = 
  | 'CHARACTER_PORTRAIT'
  | 'SHOT_IMAGE'
  | 'SHOT_VIDEO'
  | 'DIALOGUE'
  | 'MUSIC'
  | 'SFX';

export type JobStatus = 
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELED';

export type AssetType = 'IMAGE' | 'VIDEO' | 'AUDIO';
