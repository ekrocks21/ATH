// =============================================================================
// PREVIEW GENERATION SERVICE
// =============================================================================
// Generate a small representative sample before committing to full generation

import { v4 as uuid } from 'uuid';
import db from '../db';
import {
  generateImage,
  generateVoice,
  generateMusic,
  buildCharacterPrompt,
  buildShotPrompt,
  recommendVoice,
} from '../ai/providers-enhanced';
import { uploadImage, uploadAudio } from '../storage-unified';
import { generateThumbnail, generateAudioWaveform } from '../utils/thumbnails';
import type {
  ParsedScreenplay,
  ParsedCharacter,
  ParsedShot,
  ParsedMusicCue,
  StyleGuide,
  DialogueLine,
} from '../types';

// =============================================================================
// TYPES
// =============================================================================

export interface PreviewConfig {
  characters: number;
  shots: number;
  dialogueLines: number;
  musicCues: number;
}

export interface PreviewSelection {
  characters: ParsedCharacter[];
  shots: ParsedShot[];
  dialogueLines: DialogueLine[];
  musicCues: ParsedMusicCue[];
}

export interface PreviewAsset {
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

export interface PreviewResult {
  id: string;
  projectId: string;
  assets: PreviewAsset[];
  totalCost: number;
  status: 'pending' | 'generating' | 'complete' | 'failed';
  createdAt: string;
}

// =============================================================================
// DEFAULT CONFIG
// =============================================================================

export const DEFAULT_PREVIEW_CONFIG: PreviewConfig = {
  characters: 2,
  shots: 5,
  dialogueLines: 3,
  musicCues: 1,
};

// Cost per item (in dollars)
export const PREVIEW_COSTS = {
  character: 0.04,
  shot: 0.04,
  dialogue: 0.01,
  music: 0.20,
};

// =============================================================================
// SMART SELECTION - Pick representative samples
// =============================================================================

export function selectPreviewItems(
  screenplay: ParsedScreenplay | null,
  characters: ParsedCharacter[],
  shots: ParsedShot[],
  musicCues: ParsedMusicCue[],
  config: PreviewConfig = DEFAULT_PREVIEW_CONFIG
): PreviewSelection {
  const selected: PreviewSelection = {
    characters: [],
    shots: [],
    dialogueLines: [],
    musicCues: [],
  };

  // 1. Select lead characters (highest dialogue count first)
  const sortedChars = [...characters].sort((a, b) => {
    // Leads first
    if (a.role === 'lead' && b.role !== 'lead') return -1;
    if (b.role === 'lead' && a.role !== 'lead') return 1;
    // Then by dialogue count
    return (b.dialogueCount || 0) - (a.dialogueCount || 0);
  });
  selected.characters = sortedChars.slice(0, config.characters);

  // 2. Select diverse shots (different framings, featuring lead characters)
  const leadNames = new Set(selected.characters.map(c => c.name.toUpperCase()));
  const framingTypes = new Set<string>();
  const selectedShots: ParsedShot[] = [];

  // Prioritize shots with lead characters
  const shotsWithLeads = shots.filter(s =>
    s.characters.some(c => leadNames.has(c.toUpperCase()))
  );
  const otherShots = shots.filter(s =>
    !s.characters.some(c => leadNames.has(c.toUpperCase()))
  );

  // Pick variety of framings
  for (const shot of [...shotsWithLeads, ...otherShots]) {
    if (selectedShots.length >= config.shots) break;

    const framing = shot.framing?.toLowerCase() || '';
    const hasThisFraming = [...framingTypes].some(f => 
      framing.includes(f) || f.includes(framing)
    );

    // Accept if new framing type or we need more shots
    if (!hasThisFraming || selectedShots.length < config.shots - 2) {
      selectedShots.push(shot);
      if (shot.framing) framingTypes.add(shot.framing.toLowerCase());
    }
  }
  selected.shots = selectedShots;

  // 3. Select dialogue from lead characters (variety of lengths)
  if (screenplay && config.dialogueLines > 0) {
    const allDialogue: DialogueLine[] = [];
    for (const scene of screenplay.scenes) {
      allDialogue.push(...scene.dialogueLines);
    }

    // Filter to lead characters
    const leadDialogue = allDialogue.filter(d =>
      leadNames.has(d.character.toUpperCase())
    );

    if (leadDialogue.length > 0) {
      // Sort by length
      const sorted = [...leadDialogue].sort((a, b) => a.text.length - b.text.length);
      
      // Pick short, medium, long
      const picks: DialogueLine[] = [];
      if (config.dialogueLines >= 1 && sorted.length > 0) {
        picks.push(sorted[0]); // Shortest
      }
      if (config.dialogueLines >= 2 && sorted.length > 1) {
        picks.push(sorted[Math.floor(sorted.length / 2)]); // Medium
      }
      if (config.dialogueLines >= 3 && sorted.length > 2) {
        picks.push(sorted[sorted.length - 1]); // Longest
      }
      
      selected.dialogueLines = picks;
    }
  }

  // 4. Select music - main theme if available
  if (musicCues.length > 0 && config.musicCues > 0) {
    const mainTheme = musicCues.find(c =>
      c.title?.toLowerCase().includes('theme') ||
      c.title?.toLowerCase().includes('main') ||
      c.code === 'M01'
    );
    selected.musicCues = [mainTheme || musicCues[0]].slice(0, config.musicCues);
  }

  return selected;
}

// =============================================================================
// CALCULATE PREVIEW COST
// =============================================================================

export function calculatePreviewCost(selection: PreviewSelection): number {
  let cost = 0;
  cost += selection.characters.length * PREVIEW_COSTS.character;
  cost += selection.shots.length * PREVIEW_COSTS.shot;
  cost += selection.dialogueLines.length * PREVIEW_COSTS.dialogue;
  cost += selection.musicCues.length * PREVIEW_COSTS.music;
  return cost;
}

// =============================================================================
// CREATE PREVIEW - Setup without generating
// =============================================================================

export async function createPreview(
  projectId: string,
  selection: PreviewSelection,
  styleGuide: StyleGuide | null
): Promise<PreviewResult> {
  const previewId = uuid();
  const assets: PreviewAsset[] = [];

  // Build character preview assets
  for (const char of selection.characters) {
    assets.push({
      id: uuid(),
      type: 'character',
      targetId: char.name,
      name: char.name,
      prompt: buildCharacterPrompt(char, styleGuide, 'portrait'),
      status: 'pending',
      metadata: { role: char.role, description: char.description },
    });
  }

  // Build shot preview assets
  for (const shot of selection.shots) {
    assets.push({
      id: uuid(),
      type: 'shot',
      targetId: shot.code,
      name: `${shot.code} - ${shot.framing}`,
      prompt: buildShotPrompt(shot, selection.characters, styleGuide),
      status: 'pending',
      metadata: { framing: shot.framing, characters: shot.characters },
    });
  }

  // Build dialogue preview assets
  for (const line of selection.dialogueLines) {
    const char = selection.characters.find(
      c => c.name.toUpperCase() === line.character.toUpperCase()
    );
    assets.push({
      id: uuid(),
      type: 'dialogue',
      targetId: `${line.character}_${line.id.slice(0, 6)}`,
      name: `${line.character}: "${line.text.slice(0, 50)}${line.text.length > 50 ? '...' : ''}"`,
      prompt: line.text,
      status: 'pending',
      metadata: {
        character: line.character,
        fullText: line.text,
        voiceId: char?.voiceId || recommendVoice(char || {
          id: '', name: line.character, role: 'supporting', description: '',
          voiceSettings: { stability: 0.5, similarity: 0.75, style: 0.5 },
          promptAnchors: {}, dialogueCount: 0,
        }),
        voiceSettings: char?.voiceSettings,
      },
    });
  }

  // Build music preview assets
  for (const cue of selection.musicCues) {
    assets.push({
      id: uuid(),
      type: 'music',
      targetId: cue.code,
      name: `${cue.code} - ${cue.title}`,
      prompt: cue.prompt,
      status: 'pending',
      metadata: {
        title: cue.title,
        mood: cue.mood,
        duration: Math.min(cue.duration || 60, 60), // Cap at 60s for preview
        instrumental: cue.instrumental ?? true,
      },
    });
  }

  const result: PreviewResult = {
    id: previewId,
    projectId,
    assets,
    totalCost: calculatePreviewCost(selection),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  // Store preview in project
  await db.project.update({
    where: { id: projectId },
    data: { preview: JSON.parse(JSON.stringify(result)) },
  });

  return result;
}

// =============================================================================
// GENERATE PREVIEW - Actually run generation
// =============================================================================

export async function generatePreview(
  projectId: string,
  onProgress?: (phase: string, current: number, total: number) => void
): Promise<PreviewResult> {
  // Get stored preview
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { preview: true },
  });

  if (!project?.preview) {
    throw new Error('No preview found. Create preview first.');
  }

  const preview = project.preview as PreviewResult;
  preview.status = 'generating';

  const total = preview.assets.length;

  // Generate each asset
  for (let i = 0; i < preview.assets.length; i++) {
    const asset = preview.assets[i];
    asset.status = 'generating';

    // Report progress
    const phase = asset.type === 'character' ? 'Character portraits' :
                  asset.type === 'shot' ? 'Shot images' :
                  asset.type === 'dialogue' ? 'Dialogue audio' : 'Music';
    onProgress?.(phase, i + 1, total);

    // Update status
    await db.project.update({
      where: { id: projectId },
      data: { preview: JSON.parse(JSON.stringify(preview)) },
    });

    try {
      switch (asset.type) {
        case 'character':
          await generateCharacterPreview(projectId, asset);
          break;
        case 'shot':
          await generateShotPreview(projectId, asset);
          break;
        case 'dialogue':
          await generateDialoguePreview(projectId, asset);
          break;
        case 'music':
          await generateMusicPreview(projectId, asset);
          break;
      }
      asset.status = 'complete';
    } catch (error) {
      asset.status = 'failed';
      asset.error = error instanceof Error ? error.message : 'Unknown error';
      console.error(`Preview failed for ${asset.targetId}:`, error);
    }

    // Save progress
    await db.project.update({
      where: { id: projectId },
      data: { preview: JSON.parse(JSON.stringify(preview)) },
    });
  }

  // Final status
  const failedCount = preview.assets.filter(a => a.status === 'failed').length;
  preview.status = failedCount === 0 ? 'complete' : 
                   failedCount === preview.assets.length ? 'failed' : 'complete';

  await db.project.update({
    where: { id: projectId },
    data: { preview: JSON.parse(JSON.stringify(preview)) },
  });

  return preview;
}

// =============================================================================
// INDIVIDUAL GENERATORS
// =============================================================================

async function generateCharacterPreview(projectId: string, asset: PreviewAsset): Promise<void> {
  const [result] = await generateImage({
    prompt: asset.prompt,
    width: 1024,
    height: 1024,
  });

  // Download and re-upload
  const imageResponse = await fetch(result.url);
  const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());

  asset.url = await uploadImage(
    projectId,
    'preview/character',
    asset.targetId,
    imageBuffer,
    0
  );

  // Generate thumbnail
  const thumbBuffer = await generateThumbnail(imageBuffer, { width: 200, height: 200 });
  asset.thumbnailUrl = await uploadImage(
    projectId,
    'preview/character',
    `${asset.targetId}_thumb`,
    thumbBuffer,
    0
  );

  asset.metadata = { ...asset.metadata, revisedPrompt: result.revisedPrompt };
}

async function generateShotPreview(projectId: string, asset: PreviewAsset): Promise<void> {
  const [result] = await generateImage({
    prompt: asset.prompt,
    width: 1792,
    height: 1024,
  });

  const imageResponse = await fetch(result.url);
  const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());

  asset.url = await uploadImage(
    projectId,
    'preview/shot',
    asset.targetId,
    imageBuffer,
    0
  );

  const thumbBuffer = await generateThumbnail(imageBuffer, { width: 320, height: 180 });
  asset.thumbnailUrl = await uploadImage(
    projectId,
    'preview/shot',
    `${asset.targetId}_thumb`,
    thumbBuffer,
    0
  );

  asset.metadata = { ...asset.metadata, revisedPrompt: result.revisedPrompt };
}

async function generateDialoguePreview(projectId: string, asset: PreviewAsset): Promise<void> {
  const meta = asset.metadata as { voiceId: string; voiceSettings?: any; fullText: string };

  const result = await generateVoice({
    text: meta.fullText || asset.prompt,
    voiceId: meta.voiceId,
    stability: meta.voiceSettings?.stability,
    similarity: meta.voiceSettings?.similarity,
    style: meta.voiceSettings?.style,
  });

  asset.url = await uploadAudio(
    projectId,
    'preview/dialogue',
    asset.targetId,
    result.audioData,
    'mp3'
  );

  // Generate waveform
  const waveformBuffer = await generateAudioWaveform(result.audioData);
  asset.thumbnailUrl = await uploadImage(
    projectId,
    'preview/dialogue',
    `${asset.targetId}_waveform`,
    waveformBuffer,
    0
  );

  asset.duration = result.duration;
}

async function generateMusicPreview(projectId: string, asset: PreviewAsset): Promise<void> {
  const meta = asset.metadata as { duration: number; instrumental: boolean };

  const result = await generateMusic({
    prompt: asset.prompt,
    duration: meta.duration || 60,
    instrumental: meta.instrumental ?? true,
  });

  asset.url = await uploadAudio(
    projectId,
    'preview/music',
    asset.targetId,
    result.audioData,
    'mp3'
  );

  const waveformBuffer = await generateAudioWaveform(result.audioData, { color: '#10b981' });
  asset.thumbnailUrl = await uploadImage(
    projectId,
    'preview/music',
    `${asset.targetId}_waveform`,
    waveformBuffer,
    0
  );

  asset.duration = result.duration;
}

// =============================================================================
// REGENERATE SINGLE ASSET
// =============================================================================

export async function regeneratePreviewAsset(
  projectId: string,
  assetId: string,
  newPrompt?: string
): Promise<PreviewAsset | null> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { preview: true },
  });

  if (!project?.preview) return null;

  const preview = project.preview as PreviewResult;
  const asset = preview.assets.find(a => a.id === assetId);

  if (!asset) return null;

  // Update prompt if provided
  if (newPrompt) {
    asset.prompt = newPrompt;
  }

  asset.status = 'generating';
  asset.error = undefined;

  await db.project.update({
    where: { id: projectId },
    data: { preview: JSON.parse(JSON.stringify(preview)) },
  });

  try {
    switch (asset.type) {
      case 'character':
        await generateCharacterPreview(projectId, asset);
        break;
      case 'shot':
        await generateShotPreview(projectId, asset);
        break;
      case 'dialogue':
        await generateDialoguePreview(projectId, asset);
        break;
      case 'music':
        await generateMusicPreview(projectId, asset);
        break;
    }
    asset.status = 'complete';
  } catch (error) {
    asset.status = 'failed';
    asset.error = error instanceof Error ? error.message : 'Unknown error';
  }

  await db.project.update({
    where: { id: projectId },
    data: { preview: JSON.parse(JSON.stringify(preview)) },
  });

  return asset;
}

// =============================================================================
// GET PREVIEW
// =============================================================================

export async function getPreview(projectId: string): Promise<PreviewResult | null> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { preview: true },
  });

  return (project?.preview as PreviewResult) || null;
}

// =============================================================================
// APPLY PREVIEW PROMPTS TO FULL PROJECT
// =============================================================================

export async function applyPreviewToProject(projectId: string): Promise<void> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { preview: true, characters: true, shots: true, musicCues: true },
  });

  if (!project?.preview) return;

  const preview = project.preview as PreviewResult;
  const characters = (project.characters || []) as ParsedCharacter[];
  const shots = (project.shots || []) as ParsedShot[];
  const musicCues = (project.musicCues || []) as ParsedMusicCue[];

  // Apply edited prompts from preview to main data
  for (const asset of preview.assets) {
    if (asset.type === 'character') {
      const char = characters.find(c => c.name === asset.targetId);
      if (char) {
        (char as any).customPrompt = asset.prompt;
      }
    } else if (asset.type === 'shot') {
      const shot = shots.find(s => s.code === asset.targetId);
      if (shot) {
        shot.prompt = asset.prompt;
      }
    } else if (asset.type === 'music') {
      const cue = musicCues.find(c => c.code === asset.targetId);
      if (cue) {
        cue.prompt = asset.prompt;
      }
    }
  }

  await db.project.update({
    where: { id: projectId },
    data: {
      characters: JSON.parse(JSON.stringify(characters)),
      shots: JSON.parse(JSON.stringify(shots)),
      musicCues: JSON.parse(JSON.stringify(musicCues)),
    },
  });
}
