// =============================================================================
// AI PROVIDERS - Enhanced with retry, rate limiting, music & video
// =============================================================================

import OpenAI from 'openai';
import { withRetry, rateLimiters } from '../utils/retry';
import type {
  ImageGenerationRequest,
  ImageGenerationResult,
  VoiceGenerationRequest,
  VoiceGenerationResult,
  MusicGenerationRequest,
  MusicGenerationResult,
  VideoGenerationRequest,
  VideoGenerationResult,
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
  await rateLimiters.openai.acquire();
  
  return withRetry(
    async () => {
      const response = await openai.images.generate({
        model: 'dall-e-3',
        prompt: request.prompt,
        n: 1,
        size: `${request.width || 1792}x${request.height || 1024}` as '1024x1024' | '1792x1024' | '1024x1792',
        style: request.style || 'vivid',
        quality: 'standard',
        response_format: 'url',
      });
      
      return response.data.map((img) => ({
        url: img.url!,
        revisedPrompt: img.revised_prompt,
      }));
    },
    {
      maxAttempts: 3,
      onRetry: (error, attempt, delay) => {
        console.log(`DALL-E retry ${attempt}, waiting ${delay}ms: ${error.message}`);
      },
    }
  );
}

export async function generateImageVariations(
  request: ImageGenerationRequest,
  count: number = 3
): Promise<ImageGenerationResult[]> {
  const results: ImageGenerationResult[] = [];
  
  for (let i = 0; i < count; i++) {
    const variedPrompt = i === 0 
      ? request.prompt 
      : `${request.prompt} (variation ${i + 1}, slightly different composition)`;
    
    try {
      const [result] = await generateImage({ ...request, prompt: variedPrompt });
      results.push(result);
    } catch (error) {
      console.error(`Failed to generate variation ${i + 1}:`, error);
      // Continue with other variations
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
  
  if (character.name) {
    parts.push(`of ${character.name}`);
  }
  
  const anchors = character.promptAnchors;
  if (anchors.face) parts.push(anchors.face);
  if (anchors.hair) parts.push(anchors.hair);
  if (anchors.build) parts.push(anchors.build);
  if (anchors.clothing) parts.push(`wearing ${anchors.clothing}`);
  if (anchors.distinctive) parts.push(anchors.distinctive);
  
  if (!anchors.face && character.physicalDescription) {
    parts.push(character.physicalDescription);
  }
  
  if (character.age) parts.push(character.age);
  
  if (style?.globalPromptSuffix) {
    parts.push(style.globalPromptSuffix);
  }
  
  parts.push('professional lighting, 8k, highly detailed, photorealistic');
  
  return parts.join(', ');
}

export function buildShotPrompt(
  shot: ParsedShot,
  characters: ParsedCharacter[],
  style: StyleGuide | null
): string {
  let prompt = shot.prompt || '';
  
  if (!prompt) {
    const parts: string[] = [];
    parts.push(`${shot.framing} shot`);
    if (shot.description) parts.push(shot.description);
    if (shot.action) parts.push(shot.action);
    if (shot.cameraMovement) parts.push(`Camera: ${shot.cameraMovement}`);
    prompt = parts.join('. ');
  }
  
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
  
  if (style?.globalPromptSuffix) {
    prompt += `. ${style.globalPromptSuffix}`;
  }
  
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
  await rateLimiters.elevenlabs.acquire();
  
  return withRetry(
    async () => {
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
      const estimatedDuration = (request.text.length / 5 / 150) * 60;
      
      return {
        audioData: Buffer.from(audioBuffer),
        duration: estimatedDuration,
      };
    },
    {
      maxAttempts: 3,
      onRetry: (error, attempt, delay) => {
        console.log(`ElevenLabs retry ${attempt}, waiting ${delay}ms: ${error.message}`);
      },
    }
  );
}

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

export function recommendVoice(character: ParsedCharacter): string {
  const desc = `${character.gender || ''} ${character.age || ''} ${character.voiceDescription || ''}`.toLowerCase();
  
  const voices = {
    male_young: 'pNInz6obpgDQGcFmaJgB',
    male_middle: 'VR6AewLTigWG4xSOukaG',
    male_old: '2EiwWnXFnvU5JabPnv8n',
    female_young: '21m00Tcm4TlvDq8ikWAM',
    female_middle: 'EXAVITQu4vr4xnSDxMaL',
    female_old: 'ThT5KcBeYPX3keUQqHPh',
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
// ELEVENLABS SFX GENERATION
// =============================================================================

export async function generateSFX(
  description: string,
  durationSeconds: number = 5
): Promise<{ audioData: Buffer; duration: number }> {
  await rateLimiters.elevenlabs.acquire();
  
  return withRetry(
    async () => {
      const response = await fetch(`${ELEVENLABS_API_URL}/sound-generation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': process.env.ELEVENLABS_API_KEY!,
        },
        body: JSON.stringify({
          text: description,
          duration_seconds: Math.min(durationSeconds, 22), // Max 22 seconds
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
        duration: durationSeconds,
      };
    },
    { maxAttempts: 3 }
  );
}

// =============================================================================
// STABILITY AUDIO - MUSIC GENERATION
// =============================================================================

const STABILITY_API_URL = 'https://api.stability.ai/v2beta';

export async function generateMusic(
  request: MusicGenerationRequest
): Promise<MusicGenerationResult> {
  if (!process.env.STABILITY_API_KEY) {
    throw new Error('STABILITY_API_KEY not configured');
  }
  
  await rateLimiters.stability.acquire();
  
  return withRetry(
    async () => {
      // Build music prompt
      let prompt = request.prompt;
      if (request.instrumental) {
        prompt = `Instrumental, no vocals. ${prompt}`;
      }
      if (request.style) {
        prompt = `${request.style} style. ${prompt}`;
      }
      if (request.tempo) {
        prompt = `${prompt}. Tempo: ${request.tempo}`;
      }
      
      // Start generation
      const startResponse = await fetch(`${STABILITY_API_URL}/stable-audio/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.STABILITY_API_KEY}`,
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          seconds_start: 0,
          seconds_total: Math.min(request.duration, 180), // Max 3 minutes
        }),
      });
      
      if (!startResponse.ok) {
        const error = await startResponse.text();
        throw new Error(`Stability Audio error: ${error}`);
      }
      
      const result = await startResponse.json();
      
      // If audio is returned directly as base64
      if (result.audio) {
        return {
          audioData: Buffer.from(result.audio, 'base64'),
          duration: request.duration,
        };
      }
      
      // If we get a generation ID, poll for result
      if (result.id) {
        return pollMusicGeneration(result.id, request.duration);
      }
      
      throw new Error('Unexpected response from Stability Audio');
    },
    {
      maxAttempts: 2,
      initialDelay: 5000,
    }
  );
}

async function pollMusicGeneration(
  generationId: string,
  duration: number
): Promise<MusicGenerationResult> {
  const maxAttempts = 60; // 5 minutes max
  
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    const response = await fetch(
      `${STABILITY_API_URL}/stable-audio/result/${generationId}`,
      {
        headers: {
          'Authorization': `Bearer ${process.env.STABILITY_API_KEY}`,
          'Accept': 'audio/*',
        },
      }
    );
    
    if (response.status === 202) {
      // Still processing
      continue;
    }
    
    if (response.ok) {
      const audioBuffer = await response.arrayBuffer();
      return {
        audioData: Buffer.from(audioBuffer),
        duration,
      };
    }
    
    const error = await response.text();
    throw new Error(`Music generation failed: ${error}`);
  }
  
  throw new Error('Music generation timed out');
}

// =============================================================================
// RUNWAY VIDEO GENERATION
// =============================================================================

const RUNWAY_API_URL = 'https://api.runwayml.com/v1';

export async function generateVideo(
  request: VideoGenerationRequest
): Promise<VideoGenerationResult> {
  if (!process.env.RUNWAY_API_KEY) {
    throw new Error('RUNWAY_API_KEY not configured. Video generation requires Runway enterprise API access.');
  }
  
  await rateLimiters.runway.acquire();
  
  return withRetry(
    async () => {
      // Download the source image
      const imageResponse = await fetch(request.imageUrl);
      const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
      const imageBase64 = imageBuffer.toString('base64');
      
      // Determine image mime type
      const mimeType = imageResponse.headers.get('content-type') || 'image/png';
      
      // Start video generation
      const startResponse = await fetch(`${RUNWAY_API_URL}/image_to_video`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.RUNWAY_API_KEY}`,
          'X-Runway-Version': '2024-11-06',
        },
        body: JSON.stringify({
          model: 'gen3a_turbo',
          promptImage: `data:${mimeType};base64,${imageBase64}`,
          promptText: request.prompt || 'Subtle cinematic movement, slow camera drift',
          duration: request.duration || 5, // 5 or 10 seconds
          ratio: '16:9',
          watermark: false,
        }),
      });
      
      if (!startResponse.ok) {
        const error = await startResponse.text();
        throw new Error(`Runway API error: ${error}`);
      }
      
      const startResult = await startResponse.json();
      const taskId = startResult.id;
      
      if (!taskId) {
        throw new Error('No task ID returned from Runway');
      }
      
      // Poll for completion
      return pollVideoGeneration(taskId, request.duration || 5);
    },
    {
      maxAttempts: 2,
      initialDelay: 10000,
    }
  );
}

async function pollVideoGeneration(
  taskId: string,
  duration: number
): Promise<VideoGenerationResult> {
  const maxAttempts = 120; // 10 minutes max
  
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(resolve => setTimeout(resolve, 5000));
    
    const response = await fetch(`${RUNWAY_API_URL}/tasks/${taskId}`, {
      headers: {
        'Authorization': `Bearer ${process.env.RUNWAY_API_KEY}`,
        'X-Runway-Version': '2024-11-06',
      },
    });
    
    if (!response.ok) {
      continue; // Retry on error
    }
    
    const result = await response.json();
    
    switch (result.status) {
      case 'SUCCEEDED':
        if (result.output?.[0]) {
          return {
            videoUrl: result.output[0],
            duration,
          };
        }
        throw new Error('No video URL in response');
        
      case 'FAILED':
        throw new Error(result.failure || 'Video generation failed');
        
      case 'RUNNING':
      case 'PENDING':
        continue;
        
      default:
        continue;
    }
  }
  
  throw new Error('Video generation timed out');
}

// Alternative: Image-to-video with motion parameters
export async function generateVideoWithMotion(
  request: VideoGenerationRequest & {
    motionBrush?: { x: number; y: number; direction: number; strength: number }[];
    cameraMotion?: {
      pan?: 'left' | 'right';
      tilt?: 'up' | 'down';
      zoom?: 'in' | 'out';
      strength?: number;
    };
  }
): Promise<VideoGenerationResult> {
  if (!process.env.RUNWAY_API_KEY) {
    throw new Error('RUNWAY_API_KEY not configured');
  }
  
  // Build motion parameters
  const motionParams: Record<string, unknown> = {};
  
  if (request.cameraMotion) {
    const cam = request.cameraMotion;
    const strength = cam.strength || 5;
    
    if (cam.pan === 'left') motionParams.horizontal = -strength;
    if (cam.pan === 'right') motionParams.horizontal = strength;
    if (cam.tilt === 'up') motionParams.vertical = -strength;
    if (cam.tilt === 'down') motionParams.vertical = strength;
    if (cam.zoom === 'in') motionParams.zoom = strength;
    if (cam.zoom === 'out') motionParams.zoom = -strength;
  }
  
  // Use standard generation with motion prompt
  let motionPrompt = request.prompt || '';
  if (request.cameraMotion) {
    const movements = [];
    if (request.cameraMotion.pan) movements.push(`camera pans ${request.cameraMotion.pan}`);
    if (request.cameraMotion.tilt) movements.push(`camera tilts ${request.cameraMotion.tilt}`);
    if (request.cameraMotion.zoom) movements.push(`camera zooms ${request.cameraMotion.zoom}`);
    if (movements.length > 0) {
      motionPrompt = `${motionPrompt}. ${movements.join(', ')}`;
    }
  }
  
  return generateVideo({
    ...request,
    prompt: motionPrompt,
  });
}

// =============================================================================
// HELPER: Check provider availability
// =============================================================================

export function checkProviderAvailability(): {
  openai: boolean;
  elevenlabs: boolean;
  stability: boolean;
  runway: boolean;
} {
  return {
    openai: !!process.env.OPENAI_API_KEY,
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    stability: !!process.env.STABILITY_API_KEY,
    runway: !!process.env.RUNWAY_API_KEY,
  };
}
