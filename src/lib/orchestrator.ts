// =============================================================================
// GENERATION ORCHESTRATOR
// =============================================================================

import { v4 as uuid } from 'uuid';
import db from './db';
import {
  generateImage,
  generateImageVariations,
  generateVoice,
  generateSFX,
  buildCharacterPrompt,
  buildShotPrompt,
  recommendVoice,
} from './ai/providers';
import { uploadImage, uploadAudio } from './storage';
import type {
  ParsedCharacter,
  ParsedShot,
  ParsedMusicCue,
  ParsedSFXCue,
  DialogueLine,
  StyleGuide,
  GenerationSettings,
  GenerationProgress,
  JobType,
} from './types';

// =============================================================================
// JOB CREATION
// =============================================================================

interface JobCreationParams {
  projectId: string;
  type: JobType;
  category: string;
  targetId: string;
  prompt: string;
  input: Record<string, unknown>;
  priority?: number;
}

export async function createJob(params: JobCreationParams): Promise<string> {
  const job = await db.job.create({
    data: {
      id: uuid(),
      projectId: params.projectId,
      type: params.type,
      provider: getProviderForJobType(params.type),
      category: params.category,
      targetId: params.targetId,
      prompt: params.prompt,
      input: params.input,
      priority: params.priority ?? getPriorityForJobType(params.type),
      status: 'QUEUED',
    },
  });
  
  return job.id;
}

function getProviderForJobType(type: JobType): string {
  switch (type) {
    case 'CHARACTER_PORTRAIT':
    case 'SHOT_IMAGE':
      return 'DALLE';
    case 'SHOT_VIDEO':
      return 'RUNWAY';
    case 'DIALOGUE':
      return 'ELEVENLABS';
    case 'MUSIC':
      return 'SUNO';
    case 'SFX':
      return 'ELEVENLABS';
    default:
      return 'DALLE';
  }
}

function getPriorityForJobType(type: JobType): number {
  // Lower = higher priority
  switch (type) {
    case 'CHARACTER_PORTRAIT':
      return 1; // Generate first for consistency
    case 'SHOT_IMAGE':
      return 2;
    case 'SHOT_VIDEO':
      return 3;
    case 'DIALOGUE':
      return 4;
    case 'MUSIC':
      return 5;
    case 'SFX':
      return 6;
    default:
      return 10;
  }
}

// =============================================================================
// BATCH JOB CREATION
// =============================================================================

export async function createAllJobs(
  projectId: string,
  settings: GenerationSettings,
  data: {
    characters: ParsedCharacter[];
    shots: ParsedShot[];
    dialogueLines: DialogueLine[];
    musicCues: ParsedMusicCue[];
    sfxCues: ParsedSFXCue[];
    styleGuide: StyleGuide | null;
  }
): Promise<{ totalJobs: number; jobsByType: Record<string, number> }> {
  const jobsByType: Record<string, number> = {};
  
  // 1. Character portrait jobs
  for (const character of data.characters) {
    const prompt = buildCharacterPrompt(character, data.styleGuide, 'portrait');
    
    for (let v = 0; v < 3; v++) {
      await createJob({
        projectId,
        type: 'CHARACTER_PORTRAIT',
        category: 'character',
        targetId: character.name,
        prompt: `${prompt} (variation ${v + 1})`,
        input: { characterId: character.id, variant: v, width: 1024, height: 1024 },
        priority: 1,
      });
    }
    
    jobsByType['CHARACTER_PORTRAIT'] = (jobsByType['CHARACTER_PORTRAIT'] || 0) + 3;
  }
  
  // 2. Shot image jobs
  for (const shot of data.shots) {
    const prompt = buildShotPrompt(shot, data.characters, data.styleGuide);
    
    for (let v = 0; v < settings.imageVariations; v++) {
      await createJob({
        projectId,
        type: 'SHOT_IMAGE',
        category: 'shot',
        targetId: shot.code,
        prompt: v === 0 ? prompt : `${prompt} (variation ${v + 1})`,
        input: { shotId: shot.id, variant: v, width: 1792, height: 1024 },
        priority: 2,
      });
    }
    
    jobsByType['SHOT_IMAGE'] = (jobsByType['SHOT_IMAGE'] || 0) + settings.imageVariations;
  }
  
  // 3. Dialogue jobs
  if (settings.dialogueEnabled) {
    for (const line of data.dialogueLines) {
      const character = data.characters.find(
        c => c.name.toUpperCase() === line.character.toUpperCase()
      );
      const voiceId = character?.voiceId || recommendVoice(character || {
        id: '',
        name: line.character,
        role: 'supporting',
        description: '',
        voiceSettings: { stability: 0.5, similarity: 0.75, style: 0.5 },
        promptAnchors: {},
        dialogueCount: 0,
      });
      
      await createJob({
        projectId,
        type: 'DIALOGUE',
        category: 'dialogue',
        targetId: `SC${String(line.lineNumber).padStart(3, '0')}_${line.character}_${line.id.slice(0, 6)}`,
        prompt: line.text,
        input: {
          lineId: line.id,
          character: line.character,
          voiceId,
          voiceSettings: character?.voiceSettings || { stability: 0.5, similarity: 0.75, style: 0.5 },
        },
        priority: 4,
      });
    }
    
    jobsByType['DIALOGUE'] = data.dialogueLines.length;
  }
  
  // 4. Music jobs
  if (settings.musicEnabled) {
    for (const cue of data.musicCues) {
      await createJob({
        projectId,
        type: 'MUSIC',
        category: 'music',
        targetId: cue.code,
        prompt: cue.prompt,
        input: {
          cueId: cue.id,
          duration: cue.duration,
          instrumental: cue.instrumental,
        },
        priority: 5,
      });
    }
    
    jobsByType['MUSIC'] = data.musicCues.length;
  }
  
  // 5. SFX jobs
  if (settings.sfxEnabled) {
    for (const sfx of data.sfxCues) {
      await createJob({
        projectId,
        type: 'SFX',
        category: 'sfx',
        targetId: sfx.name.replace(/\s+/g, '_').toLowerCase(),
        prompt: sfx.prompt,
        input: { sfxId: sfx.id },
        priority: 6,
      });
    }
    
    jobsByType['SFX'] = data.sfxCues.length;
  }
  
  const totalJobs = Object.values(jobsByType).reduce((a, b) => a + b, 0);
  
  return { totalJobs, jobsByType };
}

// =============================================================================
// JOB PROCESSING
// =============================================================================

export async function processNextJob(projectId: string): Promise<boolean> {
  // Get next queued job by priority
  const job = await db.job.findFirst({
    where: {
      projectId,
      status: 'QUEUED',
    },
    orderBy: [
      { priority: 'asc' },
      { createdAt: 'asc' },
    ],
  });
  
  if (!job) {
    return false; // No more jobs
  }
  
  // Mark as processing
  await db.job.update({
    where: { id: job.id },
    data: {
      status: 'PROCESSING',
      startedAt: new Date(),
      attempts: { increment: 1 },
    },
  });
  
  try {
    let result;
    
    switch (job.type) {
      case 'CHARACTER_PORTRAIT':
      case 'SHOT_IMAGE':
        result = await processImageJob(job);
        break;
      case 'DIALOGUE':
        result = await processDialogueJob(job);
        break;
      case 'SFX':
        result = await processSFXJob(job);
        break;
      case 'MUSIC':
        // Music generation not implemented yet
        throw new Error('Music generation not implemented');
      default:
        throw new Error(`Unknown job type: ${job.type}`);
    }
    
    // Mark as completed
    await db.job.update({
      where: { id: job.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        output: result,
      },
    });
    
    return true;
    
  } catch (error) {
    console.error(`Job ${job.id} failed:`, error);
    
    // Mark as failed or requeue
    const shouldRetry = job.attempts < 3;
    
    await db.job.update({
      where: { id: job.id },
      data: {
        status: shouldRetry ? 'QUEUED' : 'FAILED',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
    });
    
    return true; // Continue processing other jobs
  }
}

async function processImageJob(job: {
  id: string;
  projectId: string;
  type: string;
  category: string;
  targetId: string;
  prompt: string;
  input: unknown;
}): Promise<Record<string, unknown>> {
  const input = job.input as { variant: number; width: number; height: number };
  
  // Generate image
  const [result] = await generateImage({
    prompt: job.prompt,
    width: input.width,
    height: input.height,
  });
  
  // Download and re-upload to our storage
  const imageResponse = await fetch(result.url);
  const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
  
  const url = await uploadImage(
    job.projectId,
    job.category,
    job.targetId,
    imageBuffer,
    input.variant
  );
  
  // Create asset record
  await db.asset.create({
    data: {
      id: uuid(),
      projectId: job.projectId,
      jobId: job.id,
      type: 'IMAGE',
      category: job.category,
      targetId: job.targetId,
      variant: input.variant,
      filename: `${job.targetId}_v${input.variant}.png`,
      url,
      size: imageBuffer.length,
      mimeType: 'image/png',
      width: input.width,
      height: input.height,
      metadata: { revisedPrompt: result.revisedPrompt },
    },
  });
  
  return { url, revisedPrompt: result.revisedPrompt };
}

async function processDialogueJob(job: {
  id: string;
  projectId: string;
  category: string;
  targetId: string;
  prompt: string;
  input: unknown;
}): Promise<Record<string, unknown>> {
  const input = job.input as {
    lineId: string;
    character: string;
    voiceId: string;
    voiceSettings: { stability: number; similarity: number; style: number };
  };
  
  // Generate voice
  const result = await generateVoice({
    text: job.prompt,
    voiceId: input.voiceId,
    stability: input.voiceSettings.stability,
    similarity: input.voiceSettings.similarity,
    style: input.voiceSettings.style,
  });
  
  // Upload to storage
  const url = await uploadAudio(
    job.projectId,
    job.category,
    job.targetId,
    result.audioData,
    'mp3'
  );
  
  // Create asset record
  await db.asset.create({
    data: {
      id: uuid(),
      projectId: job.projectId,
      jobId: job.id,
      type: 'AUDIO',
      category: job.category,
      targetId: job.targetId,
      variant: 0,
      filename: `${job.targetId}.mp3`,
      url,
      size: result.audioData.length,
      mimeType: 'audio/mpeg',
      duration: result.duration,
      metadata: { character: input.character, text: job.prompt },
    },
  });
  
  return { url, duration: result.duration };
}

async function processSFXJob(job: {
  id: string;
  projectId: string;
  category: string;
  targetId: string;
  prompt: string;
  input: unknown;
}): Promise<Record<string, unknown>> {
  // Generate SFX
  const result = await generateSFX(job.prompt);
  
  // Upload to storage
  const url = await uploadAudio(
    job.projectId,
    job.category,
    job.targetId,
    result.audioData,
    'mp3'
  );
  
  // Create asset record
  await db.asset.create({
    data: {
      id: uuid(),
      projectId: job.projectId,
      jobId: job.id,
      type: 'AUDIO',
      category: job.category,
      targetId: job.targetId,
      variant: 0,
      filename: `${job.targetId}.mp3`,
      url,
      size: result.audioData.length,
      mimeType: 'audio/mpeg',
      duration: result.duration,
      metadata: { description: job.prompt },
    },
  });
  
  return { url, duration: result.duration };
}

// =============================================================================
// PROGRESS TRACKING
// =============================================================================

export async function getProgress(projectId: string): Promise<GenerationProgress> {
  const jobs = await db.job.groupBy({
    by: ['type', 'status'],
    where: { projectId },
    _count: { id: true },
  });
  
  // Aggregate by type
  const byType: Record<string, { total: number; completed: number; processing: number; failed: number }> = {};
  
  for (const group of jobs) {
    if (!byType[group.type]) {
      byType[group.type] = { total: 0, completed: 0, processing: 0, failed: 0 };
    }
    
    byType[group.type].total += group._count.id;
    
    switch (group.status) {
      case 'COMPLETED':
        byType[group.type].completed += group._count.id;
        break;
      case 'PROCESSING':
        byType[group.type].processing += group._count.id;
        break;
      case 'FAILED':
        byType[group.type].failed += group._count.id;
        break;
    }
  }
  
  // Get current processing job
  const currentJob = await db.job.findFirst({
    where: { projectId, status: 'PROCESSING' },
    select: { type: true, targetId: true },
  });
  
  // Build progress object
  const phases: GenerationProgress['phases'] = {};
  let totalCompleted = 0;
  let totalJobs = 0;
  
  const phaseOrder = ['CHARACTER_PORTRAIT', 'SHOT_IMAGE', 'DIALOGUE', 'MUSIC', 'SFX'];
  
  for (const type of phaseOrder) {
    const data = byType[type];
    if (!data) continue;
    
    const status = data.completed === data.total
      ? 'complete'
      : data.processing > 0
      ? 'processing'
      : data.total > 0
      ? 'pending'
      : 'pending';
    
    phases[type] = {
      status,
      completed: data.completed,
      total: data.total,
      currentItem: currentJob?.type === type ? currentJob.targetId : undefined,
    };
    
    totalCompleted += data.completed;
    totalJobs += data.total;
  }
  
  // Determine current phase
  let currentPhase = 'CHARACTER_PORTRAIT';
  for (const type of phaseOrder) {
    if (phases[type] && phases[type].status !== 'complete') {
      currentPhase = type;
      break;
    }
  }
  
  return {
    phase: currentPhase,
    phases,
    overallPercent: totalJobs > 0 ? Math.round((totalCompleted / totalJobs) * 100) : 0,
  };
}

// =============================================================================
// GENERATION RUNNER
// =============================================================================

export async function runGeneration(
  projectId: string,
  onProgress?: (progress: GenerationProgress) => void
): Promise<void> {
  // Update project status
  await db.project.update({
    where: { id: projectId },
    data: { status: 'GENERATING' },
  });
  
  // Process jobs until done
  let hasMore = true;
  
  while (hasMore) {
    hasMore = await processNextJob(projectId);
    
    // Report progress
    if (onProgress) {
      const progress = await getProgress(projectId);
      onProgress(progress);
    }
    
    // Small delay to prevent overwhelming APIs
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  // Check if all completed successfully
  const failedCount = await db.job.count({
    where: { projectId, status: 'FAILED' },
  });
  
  if (failedCount > 0) {
    await db.project.update({
      where: { id: projectId },
      data: { status: 'FAILED' },
    });
  } else {
    await db.project.update({
      where: { id: projectId },
      data: { status: 'PACKAGING' },
    });
  }
}
