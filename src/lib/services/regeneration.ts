// =============================================================================
// SELECTIVE REGENERATION SERVICE
// =============================================================================

import { v4 as uuid } from 'uuid';
import db from '../db';
import {
  generateImage,
  generateVoice,
  generateSFX,
  generateMusic,
  generateVideo,
  buildCharacterPrompt,
  buildShotPrompt,
  recommendVoice,
} from '../ai/providers-enhanced';
import { uploadImage, uploadAudio, uploadVideo } from '../storage-unified';
import { generateThumbnailFromUrl, generateAudioWaveform } from '../utils/thumbnails';
import type {
  ParsedCharacter,
  ParsedShot,
  ParsedMusicCue,
  StyleGuide,
} from '../types';
import { CREDIT_COSTS } from '../billing/stripe';

// =============================================================================
// TYPES
// =============================================================================

export interface RegenerateRequest {
  projectId: string;
  assetId: string;
  options?: {
    promptOverride?: string;
    variant?: number;
  };
}

export interface RegenerateBatchRequest {
  projectId: string;
  assetIds: string[];
  options?: {
    promptOverride?: string;
  };
}

export interface RegenerateResult {
  success: boolean;
  assetId: string;
  newAssetId?: string;
  newUrl?: string;
  thumbnailUrl?: string;
  creditsUsed: number;
  error?: string;
}

// =============================================================================
// SINGLE ASSET REGENERATION
// =============================================================================

export async function regenerateAsset(
  request: RegenerateRequest
): Promise<RegenerateResult> {
  try {
    // Get the existing asset
    const asset = await db.asset.findUnique({
      where: { id: request.assetId },
      include: {
        project: {
          select: {
            id: true,
            characters: true,
            shots: true,
            musicCues: true,
            styleGuide: true,
          },
        },
      },
    });
    
    if (!asset) {
      return {
        success: false,
        assetId: request.assetId,
        creditsUsed: 0,
        error: 'Asset not found',
      };
    }
    
    // Regenerate based on asset type
    let result: {
      url: string;
      thumbnailUrl?: string;
      metadata?: Record<string, unknown>;
    };
    let creditsUsed = CREDIT_COSTS.REGENERATE;
    
    switch (asset.category) {
      case 'character':
        result = await regenerateCharacterPortrait(
          asset,
          request.options?.promptOverride,
          request.options?.variant ?? (asset.variant + 1) % 3
        );
        creditsUsed += CREDIT_COSTS.CHARACTER_PORTRAIT / 3; // Per variation
        break;
        
      case 'shot':
        if (asset.type === 'VIDEO') {
          result = await regenerateShotVideo(asset, request.options?.promptOverride);
          creditsUsed += CREDIT_COSTS.SHOT_VIDEO;
        } else {
          result = await regenerateShotImage(
            asset,
            request.options?.promptOverride,
            request.options?.variant ?? (asset.variant + 1)
          );
          creditsUsed += CREDIT_COSTS.SHOT_IMAGE;
        }
        break;
        
      case 'dialogue':
        result = await regenerateDialogue(asset);
        creditsUsed += CREDIT_COSTS.DIALOGUE_LINE;
        break;
        
      case 'music':
        result = await regenerateMusic(asset, request.options?.promptOverride);
        creditsUsed += CREDIT_COSTS.MUSIC_CUE;
        break;
        
      case 'sfx':
        result = await regenerateSFX(asset, request.options?.promptOverride);
        creditsUsed += CREDIT_COSTS.SFX;
        break;
        
      default:
        return {
          success: false,
          assetId: request.assetId,
          creditsUsed: 0,
          error: `Unknown asset category: ${asset.category}`,
        };
    }
    
    // Create new asset record (keep old one for history)
    const newAsset = await db.asset.create({
      data: {
        id: uuid(),
        projectId: asset.projectId,
        type: asset.type,
        category: asset.category,
        targetId: asset.targetId,
        variant: request.options?.variant ?? asset.variant,
        filename: asset.filename.replace(/(_v\d+)?\./, `_v${Date.now()}.`),
        url: result.url,
        thumbnailUrl: result.thumbnailUrl,
        size: 0, // Will be updated
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        duration: asset.duration,
        metadata: result.metadata || asset.metadata,
        selected: true,
      },
    });
    
    // Deselect old asset
    await db.asset.update({
      where: { id: asset.id },
      data: { selected: false },
    });
    
    return {
      success: true,
      assetId: request.assetId,
      newAssetId: newAsset.id,
      newUrl: result.url,
      thumbnailUrl: result.thumbnailUrl,
      creditsUsed,
    };
    
  } catch (error) {
    console.error('Regeneration failed:', error);
    return {
      success: false,
      assetId: request.assetId,
      creditsUsed: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

// =============================================================================
// BATCH REGENERATION
// =============================================================================

export async function regenerateBatch(
  request: RegenerateBatchRequest
): Promise<RegenerateResult[]> {
  const results: RegenerateResult[] = [];
  
  for (const assetId of request.assetIds) {
    const result = await regenerateAsset({
      projectId: request.projectId,
      assetId,
      options: request.options,
    });
    results.push(result);
    
    // Small delay between regenerations to avoid rate limits
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  return results;
}

// =============================================================================
// SPECIFIC REGENERATION FUNCTIONS
// =============================================================================

async function regenerateCharacterPortrait(
  asset: { projectId: string; targetId: string; project: { characters: unknown; styleGuide: unknown } },
  promptOverride?: string,
  variant: number = 0
): Promise<{ url: string; thumbnailUrl?: string; metadata?: Record<string, unknown> }> {
  const characters = asset.project.characters as ParsedCharacter[];
  const styleGuide = asset.project.styleGuide as StyleGuide | null;
  
  const character = characters.find(c => c.name === asset.targetId);
  if (!character) {
    throw new Error(`Character not found: ${asset.targetId}`);
  }
  
  const prompt = promptOverride || buildCharacterPrompt(character, styleGuide, 'portrait');
  const variedPrompt = variant > 0 
    ? `${prompt} (variation ${variant + 1}, different lighting and angle)`
    : prompt;
  
  const [result] = await generateImage({
    prompt: variedPrompt,
    width: 1024,
    height: 1024,
  });
  
  // Download and re-upload
  const imageResponse = await fetch(result.url);
  const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
  
  const url = await uploadImage(
    asset.projectId,
    'character',
    asset.targetId,
    imageBuffer,
    variant
  );
  
  // Generate thumbnail
  const thumbnailBuffer = await generateThumbnailFromUrl(result.url);
  const thumbnailUrl = await uploadImage(
    asset.projectId,
    'character',
    `${asset.targetId}_thumb`,
    thumbnailBuffer,
    variant
  );
  
  return {
    url,
    thumbnailUrl,
    metadata: { revisedPrompt: result.revisedPrompt, variant },
  };
}

async function regenerateShotImage(
  asset: { projectId: string; targetId: string; project: { characters: unknown; shots: unknown; styleGuide: unknown } },
  promptOverride?: string,
  variant: number = 0
): Promise<{ url: string; thumbnailUrl?: string; metadata?: Record<string, unknown> }> {
  const shots = asset.project.shots as ParsedShot[];
  const characters = asset.project.characters as ParsedCharacter[];
  const styleGuide = asset.project.styleGuide as StyleGuide | null;
  
  const shot = shots.find(s => s.code === asset.targetId);
  if (!shot) {
    throw new Error(`Shot not found: ${asset.targetId}`);
  }
  
  const prompt = promptOverride || buildShotPrompt(shot, characters, styleGuide);
  const variedPrompt = variant > 0 
    ? `${prompt} (variation ${variant + 1}, slightly different framing)`
    : prompt;
  
  const [result] = await generateImage({
    prompt: variedPrompt,
    width: 1792,
    height: 1024,
  });
  
  const imageResponse = await fetch(result.url);
  const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
  
  const url = await uploadImage(
    asset.projectId,
    'shot',
    asset.targetId,
    imageBuffer,
    variant
  );
  
  const thumbnailBuffer = await generateThumbnailFromUrl(result.url);
  const thumbnailUrl = await uploadImage(
    asset.projectId,
    'shot',
    `${asset.targetId}_thumb`,
    thumbnailBuffer,
    variant
  );
  
  return {
    url,
    thumbnailUrl,
    metadata: { revisedPrompt: result.revisedPrompt, variant },
  };
}

async function regenerateShotVideo(
  asset: { projectId: string; targetId: string; url: string },
  promptOverride?: string
): Promise<{ url: string; thumbnailUrl?: string }> {
  // Get the source image URL (find the image asset for this shot)
  const imageAsset = await db.asset.findFirst({
    where: {
      projectId: asset.projectId,
      targetId: asset.targetId,
      type: 'IMAGE',
      selected: true,
    },
  });
  
  if (!imageAsset) {
    throw new Error('No source image found for video regeneration');
  }
  
  const result = await generateVideo({
    imageUrl: imageAsset.url,
    prompt: promptOverride || 'Subtle cinematic movement, slow camera drift',
    duration: 5,
  });
  
  // Download and re-upload
  const videoResponse = await fetch(result.videoUrl);
  const videoBuffer = Buffer.from(await videoResponse.arrayBuffer());
  
  const url = await uploadVideo(asset.projectId, asset.targetId, videoBuffer);
  
  return { url, thumbnailUrl: imageAsset.thumbnailUrl || undefined };
}

async function regenerateDialogue(
  asset: { projectId: string; targetId: string; metadata: unknown; project: { characters: unknown } }
): Promise<{ url: string; thumbnailUrl?: string; metadata?: Record<string, unknown> }> {
  const metadata = asset.metadata as { character?: string; text?: string; voiceId?: string };
  const characters = asset.project.characters as ParsedCharacter[];
  
  if (!metadata.text) {
    throw new Error('No dialogue text found');
  }
  
  const character = characters.find(
    c => c.name.toUpperCase() === metadata.character?.toUpperCase()
  );
  
  const voiceId = character?.voiceId || metadata.voiceId || recommendVoice(
    character || { 
      id: '', 
      name: metadata.character || 'Unknown',
      role: 'supporting',
      description: '',
      voiceSettings: { stability: 0.5, similarity: 0.75, style: 0.5 },
      promptAnchors: {},
      dialogueCount: 0,
    }
  );
  
  const result = await generateVoice({
    text: metadata.text,
    voiceId,
    stability: character?.voiceSettings?.stability,
    similarity: character?.voiceSettings?.similarity,
    style: character?.voiceSettings?.style,
  });
  
  const url = await uploadAudio(
    asset.projectId,
    'dialogue',
    asset.targetId,
    result.audioData,
    'mp3'
  );
  
  // Generate waveform thumbnail
  const waveformBuffer = await generateAudioWaveform(result.audioData);
  const thumbnailUrl = await uploadImage(
    asset.projectId,
    'dialogue',
    `${asset.targetId}_waveform`,
    waveformBuffer,
    0
  );
  
  return {
    url,
    thumbnailUrl,
    metadata: {
      ...metadata,
      duration: result.duration,
      regeneratedAt: new Date().toISOString(),
    },
  };
}

async function regenerateMusic(
  asset: { projectId: string; targetId: string; metadata: unknown; project: { musicCues: unknown } },
  promptOverride?: string
): Promise<{ url: string; thumbnailUrl?: string; metadata?: Record<string, unknown> }> {
  const musicCues = asset.project.musicCues as ParsedMusicCue[];
  const cue = musicCues.find(c => c.code === asset.targetId);
  
  const prompt = promptOverride || cue?.prompt || `Music cue: ${asset.targetId}`;
  
  const result = await generateMusic({
    prompt,
    duration: cue?.duration || 120,
    instrumental: cue?.instrumental ?? true,
    style: cue?.style,
    tempo: cue?.tempo,
  });
  
  const url = await uploadAudio(
    asset.projectId,
    'music',
    asset.targetId,
    result.audioData,
    'mp3'
  );
  
  const waveformBuffer = await generateAudioWaveform(result.audioData, { color: '#10b981' });
  const thumbnailUrl = await uploadImage(
    asset.projectId,
    'music',
    `${asset.targetId}_waveform`,
    waveformBuffer,
    0
  );
  
  return {
    url,
    thumbnailUrl,
    metadata: {
      duration: result.duration,
      prompt,
      regeneratedAt: new Date().toISOString(),
    },
  };
}

async function regenerateSFX(
  asset: { projectId: string; targetId: string; metadata: unknown },
  promptOverride?: string
): Promise<{ url: string; thumbnailUrl?: string; metadata?: Record<string, unknown> }> {
  const metadata = asset.metadata as { description?: string };
  const prompt = promptOverride || metadata.description || asset.targetId;
  
  const result = await generateSFX(prompt);
  
  const url = await uploadAudio(
    asset.projectId,
    'sfx',
    asset.targetId,
    result.audioData,
    'mp3'
  );
  
  const waveformBuffer = await generateAudioWaveform(result.audioData, { color: '#8b5cf6' });
  const thumbnailUrl = await uploadImage(
    asset.projectId,
    'sfx',
    `${asset.targetId}_waveform`,
    waveformBuffer,
    0
  );
  
  return {
    url,
    thumbnailUrl,
    metadata: {
      duration: result.duration,
      prompt,
      regeneratedAt: new Date().toISOString(),
    },
  };
}

// =============================================================================
// PROMPT EDITOR - Get/Set custom prompts
// =============================================================================

export async function getAssetPrompt(assetId: string): Promise<string | null> {
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    include: {
      project: {
        select: {
          characters: true,
          shots: true,
          musicCues: true,
          styleGuide: true,
        },
      },
    },
  });
  
  if (!asset) return null;
  
  // Check for saved custom prompt
  const metadata = asset.metadata as { customPrompt?: string; revisedPrompt?: string };
  if (metadata.customPrompt) {
    return metadata.customPrompt;
  }
  
  // Build default prompt based on asset type
  switch (asset.category) {
    case 'character': {
      const characters = asset.project.characters as ParsedCharacter[];
      const character = characters.find(c => c.name === asset.targetId);
      if (character) {
        return buildCharacterPrompt(
          character,
          asset.project.styleGuide as StyleGuide | null,
          'portrait'
        );
      }
      break;
    }
    case 'shot': {
      const shots = asset.project.shots as ParsedShot[];
      const shot = shots.find(s => s.code === asset.targetId);
      if (shot) {
        return buildShotPrompt(
          shot,
          asset.project.characters as ParsedCharacter[],
          asset.project.styleGuide as StyleGuide | null
        );
      }
      break;
    }
    case 'music': {
      const musicCues = asset.project.musicCues as ParsedMusicCue[];
      const cue = musicCues.find(c => c.code === asset.targetId);
      if (cue) return cue.prompt;
      break;
    }
  }
  
  return metadata.revisedPrompt || null;
}

export async function saveAssetPrompt(
  assetId: string,
  prompt: string
): Promise<void> {
  const asset = await db.asset.findUnique({ where: { id: assetId } });
  if (!asset) throw new Error('Asset not found');
  
  const metadata = (asset.metadata || {}) as Record<string, unknown>;
  metadata.customPrompt = prompt;
  
  await db.asset.update({
    where: { id: assetId },
    data: { metadata },
  });
}
