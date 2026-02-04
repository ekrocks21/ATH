// =============================================================================
// /api/projects/[id]/generate - Start asset generation
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { createAllJobs, runGeneration } from '@/lib/orchestrator';
import type {
  ParsedScreenplay,
  ParsedShot,
  ParsedCharacter,
  ParsedMusicCue,
  ParsedSFXCue,
  StyleGuide,
  GenerationSettings,
  DialogueLine,
} from '@/lib/types';

// POST /api/projects/[id]/generate - Start generation
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    const settings: GenerationSettings = {
      imageVariations: body.imageVariations || 1,
      videoEnabled: body.videoEnabled || false,
      dialogueEnabled: body.dialogueEnabled !== false,
      musicEnabled: body.musicEnabled !== false,
      sfxEnabled: body.sfxEnabled !== false,
    };
    
    // Get project with parsed data
    const project = await db.project.findUnique({
      where: { id: params.id },
    });
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }
    
    if (project.status !== 'REVIEWING') {
      return NextResponse.json(
        { success: false, error: 'Project must be in REVIEWING status to generate' },
        { status: 400 }
      );
    }
    
    // Extract parsed data
    const screenplay = project.screenplay as ParsedScreenplay | null;
    const shots = (project.shots as ParsedShot[]) || [];
    const characters = (project.characters as ParsedCharacter[]) || [];
    const musicCues = (project.musicCues as ParsedMusicCue[]) || [];
    const sfxCues = (project.sfxCues as ParsedSFXCue[]) || [];
    const styleGuide = project.styleGuide as StyleGuide | null;
    
    // Extract all dialogue lines
    const dialogueLines: DialogueLine[] = [];
    if (screenplay) {
      for (const scene of screenplay.scenes) {
        dialogueLines.push(...scene.dialogueLines);
      }
    }
    
    // Create all jobs
    const { totalJobs, jobsByType } = await createAllJobs(
      params.id,
      settings,
      {
        characters,
        shots,
        dialogueLines,
        musicCues,
        sfxCues,
        styleGuide,
      }
    );
    
    // Start generation in background
    // In production, this would be handled by a job queue (Bull, etc.)
    runGeneration(params.id).catch(error => {
      console.error('Generation failed:', error);
    });
    
    return NextResponse.json({
      success: true,
      data: {
        totalJobs,
        jobsByType,
        message: 'Generation started',
      },
    });
  } catch (error) {
    console.error('Error starting generation:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to start generation' },
      { status: 500 }
    );
  }
}
