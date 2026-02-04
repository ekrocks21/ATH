// =============================================================================
// /api/projects/[id]/assets - Get project assets with thumbnails
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';

// GET /api/projects/[id]/assets - Get all assets with pagination and filtering
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get('category');
    const type = searchParams.get('type');
    const selectedOnly = searchParams.get('selected') === 'true';
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    
    // Build filter
    const where: Record<string, unknown> = {
      projectId: params.id,
    };
    
    if (category) {
      where.category = category;
    }
    if (type) {
      where.type = type;
    }
    if (selectedOnly) {
      where.selected = true;
    }
    
    // Get total count
    const total = await db.asset.count({ where });
    
    // Get assets
    const assets = await db.asset.findMany({
      where,
      select: {
        id: true,
        type: true,
        category: true,
        targetId: true,
        variant: true,
        filename: true,
        url: true,
        thumbnailUrl: true,
        size: true,
        mimeType: true,
        width: true,
        height: true,
        duration: true,
        metadata: true,
        selected: true,
        createdAt: true,
      },
      orderBy: [
        { category: 'asc' },
        { targetId: 'asc' },
        { variant: 'asc' },
      ],
      skip: (page - 1) * limit,
      take: limit,
    });
    
    // Group by category for easier UI rendering
    const byCategory: Record<string, typeof assets> = {};
    for (const asset of assets) {
      if (!byCategory[asset.category]) {
        byCategory[asset.category] = [];
      }
      byCategory[asset.category].push(asset);
    }
    
    // Count by category
    const categoryCounts = await db.asset.groupBy({
      by: ['category'],
      where: { projectId: params.id },
      _count: { id: true },
    });
    
    const counts: Record<string, number> = {};
    for (const cat of categoryCounts) {
      counts[cat.category] = cat._count.id;
    }
    
    return NextResponse.json({
      success: true,
      data: {
        assets,
        byCategory,
        counts,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
    
  } catch (error) {
    console.error('Error fetching assets:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch assets' },
      { status: 500 }
    );
  }
}

// PATCH /api/projects/[id]/assets - Update asset selection
export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    
    // Select a specific variant
    if (body.selectAssetId) {
      const asset = await db.asset.findUnique({
        where: { id: body.selectAssetId },
        select: { projectId: true, targetId: true, category: true },
      });
      
      if (!asset || asset.projectId !== params.id) {
        return NextResponse.json(
          { success: false, error: 'Asset not found' },
          { status: 404 }
        );
      }
      
      // Deselect all other variants of the same target
      await db.asset.updateMany({
        where: {
          projectId: params.id,
          targetId: asset.targetId,
          category: asset.category,
        },
        data: { selected: false },
      });
      
      // Select the chosen one
      await db.asset.update({
        where: { id: body.selectAssetId },
        data: { selected: true },
      });
      
      return NextResponse.json({
        success: true,
        data: { selected: body.selectAssetId },
      });
    }
    
    // Bulk selection
    if (body.selections && typeof body.selections === 'object') {
      for (const [targetId, assetId] of Object.entries(body.selections)) {
        // Deselect others
        await db.asset.updateMany({
          where: {
            projectId: params.id,
            targetId,
          },
          data: { selected: false },
        });
        
        // Select chosen
        await db.asset.update({
          where: { id: assetId as string },
          data: { selected: true },
        });
      }
      
      return NextResponse.json({
        success: true,
        data: { updated: Object.keys(body.selections).length },
      });
    }
    
    return NextResponse.json(
      { success: false, error: 'Invalid request body' },
      { status: 400 }
    );
    
  } catch (error) {
    console.error('Error updating assets:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update assets' },
      { status: 500 }
    );
  }
}

// DELETE /api/projects/[id]/assets - Delete assets
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const body = await request.json();
    
    if (!body.assetIds || !Array.isArray(body.assetIds)) {
      return NextResponse.json(
        { success: false, error: 'assetIds array required' },
        { status: 400 }
      );
    }
    
    // Delete assets
    const result = await db.asset.deleteMany({
      where: {
        id: { in: body.assetIds },
        projectId: params.id,
      },
    });
    
    return NextResponse.json({
      success: true,
      data: { deleted: result.count },
    });
    
  } catch (error) {
    console.error('Error deleting assets:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete assets' },
      { status: 500 }
    );
  }
}
