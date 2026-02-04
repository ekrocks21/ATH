// =============================================================================
// AI PROVIDERS
// =============================================================================

import OpenAI from 'openai';
import type {
  ImageGenerationRequest,
  ImageGenerationResult,
  VoiceGenerationRequest,
  VoiceGenerationResult,
  MusicGenerationRequest,
  MusicGenerationResult,
  ParsedCharacter,
  ParsedShot,
  StyleGuide,
} from '../types';

// =============================================================================
// OPENAI / DALL-E PROVIDER
// =============================================================================

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function generateImage(
  request: ImageGenerationRequest
): Promise<ImageGenerationResult[]> {
  const response = await openai.images.generate({
    model: 'dall-e-3',
    prompt: request.prompt,
    n: 1, // DALL-E 3 only supports n=1
    size: `${request.width || 1792}x${request.height || 1024}` as '1024x1024' | '1792x1024' | '1024x1792',
    style: request.style || 'vivid',
    quality: 'standard',
    response_format: 'url',
  });
  
  return response.data.map((img) => ({
    url: img.url!,
    revisedPrompt: img.revised_prompt,
  }));
}

// Generate multiple variations by calling DALL-E multiple times
export async function generateImageVariations(
  request: ImageGenerationRequest,
  count: number = 3
): Promise<ImageGenerationResult[]> {
  const results: ImageGenerationResult[] = [];
  
  for (let i = 0; i < count; i++) {
    // Slightly vary the prompt for each iteration
    const variedPrompt = i === 0 
      ? request.prompt 
      : `${request.prompt} (variation ${i + 1})`;
    
    try {
      const [result] = await generateImage({ ...request, prompt: variedPrompt });
      results.push(result);
    } catch (error) {
      console.error(`Failed to generate variation ${i + 1}:`, error);
    }
  }
  
  return results;
}

// =============================================================================
// PROMPT BUILDERS
// =============================================================================

export function buildCharacterPrompt(
  character: ParsedCharacter,
  style: StyleGuide | null,
  variant: 'portrait' | 'full' | 'expression' = 'portrait'
): string {
  const parts: string[] = [];
  
  // Base type
  switch (variant) {
    case 'portrait':
      parts.push('Cinematic portrait photograph, head and shoulders');
      break;
    case 'full':
      parts.push('Full body character portrait, standing pose');
      break;
    case 'expression':
      parts.push('Character expression sheet, multiple emotions');
      break;
  }
  
  // Character details
  if (character.name) {
    parts.push(`of ${character.name}`);
  }
  
  // Physical description from anchors
  const anchors = character.promptAnchors;
  if (anchors.face) parts.push(anchors.face);
  if (anchors.hair) parts.push(anchors.hair);
  if (anchors.build) parts.push(anchors.build);
  if (anchors.clothing) parts.push(`wearing ${anchors.clothing}`);
  if (anchors.distinctive) parts.push(anchors.distinctive);
  
  // Fallback to general description
  if (!anchors.face && character.physicalDescription) {
    parts.push(character.physicalDescription);
  }
  
  // Age and gender
  if (character.age) parts.push(character.age);
  
  // Style suffix
  if (style?.globalPromptSuffix) {
    parts.push(style.globalPromptSuffix);
  }
  
  // Quality modifiers
  parts.push('professional lighting, 8k, highly detailed, photorealistic');
  
  return parts.join(', ');
}

export function buildShotPrompt(
  shot: ParsedShot,
  characters: ParsedCharacter[],
  style: StyleGuide | null
): string {
  // If shot has a custom prompt, use it as base
  let prompt = shot.prompt || '';
  
  if (!prompt) {
    // Build from shot data
    const parts: string[] = [];
    
    // Framing
    parts.push(`${shot.framing} shot`);
    
    // Description
    if (shot.description) {
      parts.push(shot.description);
    }
    
    // Action
    if (shot.action) {
      parts.push(shot.action);
    }
    
    // Camera movement
    if (shot.cameraMovement) {
      parts.push(`Camera: ${shot.cameraMovement}`);
    }
    
    prompt = parts.join('. ');
  }
  
  // Add character consistency anchors
  if (shot.characters.length > 0) {
    const charDescriptions = shot.characters
      .map((charName) => {
        const char = characters.find(
          (c) => c.name.toUpperCase() === charName.toUpperCase()
        );
        if (char && char.promptAnchors) {
          const anchors = [];
          if (char.promptAnchors.face) anchors.push(char.promptAnchors.face);
          if (char.promptAnchors.hair) anchors.push(char.promptAnchors.hair);
          if (char.promptAnchors.clothing) anchors.push(char.promptAnchors.clothing);
          return anchors.length > 0 
            ? `${charName}: ${anchors.join(', ')}`
            : null;
        }
        return null;
      })
      .filter(Boolean);
    
    if (charDescriptions.length > 0) {
      prompt += `. Characters: ${charDescriptions.join('; ')}`;
    }
  }
  
  // Add style suffix
  if (style?.globalPromptSuffix) {
    prompt += `. ${style.globalPromptSuffix}`;
  }
  
  // Add quality modifiers
  prompt += '. Cinematic, film still, professional cinematography';
  
  return prompt;
}

// =============================================================================
// ELEVENLABS VOICE PROVIDER
// =============================================================================

const ELEVENLABS_API_URL = 'https://api.elevenlabs.io/v1';

export async function generateVoice(
  request: VoiceGenerationRequest
): Promise<VoiceGenerationResult> {
  const response = await fetch(
    `${ELEVENLABS_API_URL}/text-to-speech/${request.voiceId}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': process.env.ELEVENLABS_API_KEY!,
      },
      body: JSON.stringify({
        text: request.text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: request.stability ?? 0.5,
          similarity_boost: request.similarity ?? 0.75,
          style: request.style ?? 0.5,
          use_speaker_boost: true,
        },
      }),
    }
  );
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`ElevenLabs API error: ${error}`);
  }
  
  const audioBuffer = await response.arrayBuffer();
  
  // Estimate duration (rough: ~150 words per minute, ~5 chars per word)
  const estimatedDuration = (request.text.length / 5 / 150) * 60;
  
  return {
    audioData: Buffer.from(audioBuffer),
    duration: estimatedDuration,
  };
}

// Get available voices
export async function getVoices(): Promise<Array<{ voice_id: string; name: string; labels: Record<string, string> }>> {
  const response = await fetch(`${ELEVENLABS_API_URL}/voices`, {
    headers: {
      'xi-api-key': process.env.ELEVENLABS_API_KEY!,
    },
  });
  
  if (!response.ok) {
    throw new Error('Failed to fetch voices');
  }
  
  const data = await response.json();
  return data.voices;
}

// Recommend voice based on character description
export function recommendVoice(character: ParsedCharacter): string {
  const desc = `${character.gender || ''} ${character.age || ''} ${character.voiceDescription || ''}`.toLowerCase();
  
  // Default voice IDs (these are ElevenLabs preset voices)
  const voices = {
    male_young: 'pNInz6obpgDQGcFmaJgB', // Adam
    male_middle: 'VR6AewLTigWG4xSOukaG', // Arnold
    male_old: '2EiwWnXFnvU5JabPnv8n', // Clyde
    female_young: '21m00Tcm4TlvDq8ikWAM', // Rachel
    female_middle: 'EXAVITQu4vr4xnSDxMaL', // Bella
    female_old: 'ThT5KcBeYPX3keUQqHPh', // Dorothy
  };
  
  const isFemale = desc.includes('female') || desc.includes('woman') || desc.includes('girl');
  const isOld = desc.includes('old') || desc.includes('elder') || desc.includes('60') || desc.includes('70');
  const isYoung = desc.includes('young') || desc.includes('teen') || desc.includes('20s');
  
  if (isFemale) {
    if (isOld) return voices.female_old;
    if (isYoung) return voices.female_young;
    return voices.female_middle;
  } else {
    if (isOld) return voices.male_old;
    if (isYoung) return voices.male_young;
    return voices.male_middle;
  }
}

// =============================================================================
// SUNO MUSIC PROVIDER (Simulated - Suno doesn't have public API yet)
// =============================================================================

// Note: Suno doesn't have a public API, so this is a placeholder
// In production, you would:
// 1. Use Suno's unofficial API (if available)
// 2. Use an alternative like Mubert, AIVA, or Stability Audio
// 3. Use pre-generated royalty-free music

export async function generateMusic(
  request: MusicGenerationRequest
): Promise<MusicGenerationResult> {
  // Placeholder implementation
  // In production, integrate with actual music generation API
  
  console.log('Music generation requested:', {
    prompt: request.prompt,
    duration: request.duration,
    instrumental: request.instrumental,
  });
  
  // For MVP, return a placeholder or use Stability Audio API
  // This would be replaced with actual API call
  
  throw new Error(
    'Music generation not implemented. Consider using Stability Audio API or pre-generated tracks.'
  );
}

// Alternative: Use Stability Audio (if available)
export async function generateMusicStability(
  request: MusicGenerationRequest
): Promise<MusicGenerationResult> {
  // Stability AI Audio API implementation would go here
  // https://platform.stability.ai/docs/features/audio
  
  const response = await fetch('https://api.stability.ai/v1/generation/stable-audio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.STABILITY_API_KEY}`,
    },
    body: JSON.stringify({
      text_prompt: request.prompt,
      duration: Math.min(request.duration, 180), // Max 3 minutes
      output_format: 'mp3',
    }),
  });
  
  if (!response.ok) {
    throw new Error('Stability Audio API error');
  }
  
  const data = await response.json();
  
  return {
    audioUrl: data.audio_url,
    duration: request.duration,
  };
}

// =============================================================================
// SFX GENERATION (Using ElevenLabs Sound Effects)
// =============================================================================

export async function generateSFX(
  description: string
): Promise<{ audioData: Buffer; duration: number }> {
  // ElevenLabs Sound Effects API
  const response = await fetch(`${ELEVENLABS_API_URL}/sound-generation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'xi-api-key': process.env.ELEVENLABS_API_KEY!,
    },
    body: JSON.stringify({
      text: description,
      duration_seconds: 5,
      prompt_influence: 0.3,
    }),
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`SFX generation error: ${error}`);
  }
  
  const audioBuffer = await response.arrayBuffer();
  
  return {
    audioData: Buffer.from(audioBuffer),
    duration: 5,
  };
}

// =============================================================================
// VIDEO GENERATION (Runway - Placeholder)
// =============================================================================

// Note: Runway Gen-3 API requires enterprise access
// This is a placeholder for the integration

export interface VideoGenerationRequest {
  imageUrl: string;
  prompt?: string;
  duration: 4 | 8 | 16;
  motionAmount?: 'low' | 'medium' | 'high';
}

export interface VideoGenerationResult {
  videoUrl: string;
  duration: number;
}

export async function generateVideo(
  request: VideoGenerationRequest
): Promise<VideoGenerationResult> {
  // Placeholder - would integrate with Runway API
  // https://docs.runwayml.com/
  
  console.log('Video generation requested:', request);
  
  throw new Error(
    'Video generation requires Runway API access. Contact Runway for enterprise API.'
  );
}
