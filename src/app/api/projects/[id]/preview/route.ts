// =============================================================================
// /api/projects/[id]/preview - Preview generation
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import {
  selectPreviewItems,
  calculatePreviewCost,
  createPreview,
  generatePreview,
  regeneratePreviewAsset,
  getPreview,
  applyPreviewToProject,
  DEFAULT_PREVIEW_CONFIG,
  PREVIEW_COSTS,
  type PreviewConfig,
} from '@/lib/services/preview';
import type {
  ParsedScreenplay,
  ParsedCharacter,
  ParsedShot,
  ParsedMusicCue,
  StyleGuide,
} from '@/lib/types';

// GET /api/projects/[id]/preview - Get preview plan or existing preview
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const project = await db.project.findUnique({
      where: { id: params.id },
    });

    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    // Return existing preview if available
    const existingPreview = await getPreview(params.id);
    if (existingPreview) {
      return NextResponse.json({
        success: true,
        data: {
          hasPreview: true,
          preview: existingPreview,
        },
      });
    }

    // Otherwise return preview plan
    const screenplay = project.screenplay as ParsedScreenplay | null;
    const characters = (project.characters || []) as ParsedCharacter[];
    const shots = (project.shots || []) as ParsedShot[];
    const musicCues = (project.musicCues || []) as ParsedMusicCue[];

    const config = DEFAULT_PREVIEW_CONFIG;
    const selection = selectPreviewItems(screenplay, characters, shots, musicCues, config);
    const cost = calculatePreviewCost(selection);

    return NextResponse.json({
      success: true,
      data: {
        hasPreview: false,
        plan: {
          config,
          selection: {
            characters: selection.characters.map(c => ({
              name: c.name,
              role: c.role,
              description: c.description?.slice(0, 100),
            })),
            shots: selection.shots.map(s => ({
              code: s.code,
              framing: s.framing,
              description: s.description?.slice(0, 100),
              characters: s.characters,
            })),
            dialogueLines: selection.dialogueLines.map(d => ({
              id: d.id,
              character: d.character,
              text: d.text,
            })),
            musicCues: selection.musicCues.map(m => ({
              code: m.code,
              title: m.title,
              mood: m.mood,
            })),
          },
          estimatedCost: cost,
          costBreakdown: {
            characters: selection.characters.length * PREVIEW_COSTS.character,
            shots: selection.shots.length * PREVIEW_COSTS.shot,
            dialogue: selection.dialogueLines.length * PREVIEW_COSTS.dialogue,
            music: selection.musicCues.length * PREVIEW_COSTS.music,
          },
          estimatedTime: `${2 + selection.shots.length}+ minutes`,
        },
      },
    });

  } catch (error) {
    console.error('Error getting preview:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to get preview' },
      { status: 500 }
    );
  }
}

// POST /api/projects/[id]/preview - Create and generate preview
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json().catch(() => ({}));
    const action = body.action || 'generate';

    const project = await db.project.findUnique({
      where: { id: params.id },
    });

    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    // Action: Regenerate single asset
    if (action === 'regenerate' && body.assetId) {
      const asset = await regeneratePreviewAsset(
        params.id,
        body.assetId,
        body.prompt
      );

      if (!asset) {
        return NextResponse.json(
          { success: false, error: 'Asset not found' },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        data: { asset },
      });
    }

    // Action: Apply preview prompts to full project
    if (action === 'apply') {
      await applyPreviewToProject(params.id);
      return NextResponse.json({
        success: true,
        data: { applied: true },
      });
    }

    // Action: Create and generate preview
    const screenplay = project.screenplay as ParsedScreenplay | null;
    const characters = (project.characters || []) as ParsedCharacter[];
    const shots = (project.shots || []) as ParsedShot[];
    const musicCues = (project.musicCues || []) as ParsedMusicCue[];
    const styleGuide = project.styleGuide as StyleGuide | null;

    // Custom config or default
    const config: PreviewConfig = {
      characters: body.characters ?? DEFAULT_PREVIEW_CONFIG.characters,
      shots: body.shots ?? DEFAULT_PREVIEW_CONFIG.shots,
      dialogueLines: body.dialogueLines ?? DEFAULT_PREVIEW_CONFIG.dialogueLines,
      musicCues: body.musicCues ?? DEFAULT_PREVIEW_CONFIG.musicCues,
    };

    // Select items
    const selection = selectPreviewItems(screenplay, characters, shots, musicCues, config);

    // Create preview structure
    await createPreview(params.id, selection, styleGuide);

    // Generate preview assets
    const preview = await generatePreview(params.id);

    return NextResponse.json({
      success: true,
      data: { preview },
    });

  } catch (error) {
    console.error('Error with preview:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to process preview' },
      { status: 500 }
    );
  }
}

// DELETE /api/projects/[id]/preview - Clear preview
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await db.project.update({
      where: { id: params.id },
      data: { preview: null },
    });

    return NextResponse.json({
      success: true,
      data: { cleared: true },
    });

  } catch (error) {
    console.error('Error clearing preview:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to clear preview' },
      { status: 500 }
    );
  }
}
