// =============================================================================
// /api/projects/[id]/regenerate - Regenerate specific assets
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import { regenerateAsset, regenerateBatch, getAssetPrompt, saveAssetPrompt } from '@/lib/services/regeneration';

// POST /api/projects/[id]/regenerate - Regenerate asset(s)
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    
    // Validate project
    const project = await db.project.findUnique({
      where: { id: params.id },
      select: { id: true, status: true },
    });
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }
    
    // Single asset regeneration
    if (body.assetId) {
      const result = await regenerateAsset({
        projectId: params.id,
        assetId: body.assetId,
        options: {
          promptOverride: body.prompt,
          variant: body.variant,
        },
      });
      
      return NextResponse.json({
        success: result.success,
        data: result,
        error: result.error,
      });
    }
    
    // Batch regeneration
    if (body.assetIds && Array.isArray(body.assetIds)) {
      const results = await regenerateBatch({
        projectId: params.id,
        assetIds: body.assetIds,
        options: {
          promptOverride: body.prompt,
        },
      });
      
      const succeeded = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      
      return NextResponse.json({
        success: failed === 0,
        data: {
          results,
          summary: { succeeded, failed, total: results.length },
          totalCreditsUsed: results.reduce((sum, r) => sum + r.creditsUsed, 0),
        },
      });
    }
    
    return NextResponse.json(
      { success: false, error: 'Must provide assetId or assetIds' },
      { status: 400 }
    );
    
  } catch (error) {
    console.error('Regeneration error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to regenerate asset(s)' },
      { status: 500 }
    );
  }
}

// GET /api/projects/[id]/regenerate?assetId=xxx - Get asset prompt
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const assetId = request.nextUrl.searchParams.get('assetId');
    
    if (!assetId) {
      return NextResponse.json(
        { success: false, error: 'assetId required' },
        { status: 400 }
      );
    }
    
    const prompt = await getAssetPrompt(assetId);
    
    return NextResponse.json({
      success: true,
      data: { prompt },
    });
    
  } catch (error) {
    console.error('Error getting prompt:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to get prompt' },
      { status: 500 }
    );
  }
}

// PUT /api/projects/[id]/regenerate - Save custom prompt
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    
    if (!body.assetId || !body.prompt) {
      return NextResponse.json(
        { success: false, error: 'assetId and prompt required' },
        { status: 400 }
      );
    }
    
    await saveAssetPrompt(body.assetId, body.prompt);
    
    return NextResponse.json({
      success: true,
      data: { saved: true },
    });
    
  } catch (error) {
    console.error('Error saving prompt:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to save prompt' },
      { status: 500 }
    );
  }
}
