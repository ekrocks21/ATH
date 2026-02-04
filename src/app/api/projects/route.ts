// =============================================================================
// /api/projects - Create and list projects
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import db from '@/lib/db';

// GET /api/projects - List all projects
export async function GET() {
  try {
    const projects = await db.project.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        status: true,
        stats: true,
        createdAt: true,
        completedAt: true,
      },
    });
    
    return NextResponse.json({ success: true, data: projects });
  } catch (error) {
    console.error('Error listing projects:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to list projects' },
      { status: 500 }
    );
  }
}

// POST /api/projects - Create new project
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name } = body;
    
    if (!name || typeof name !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Project name is required' },
        { status: 400 }
      );
    }
    
    const project = await db.project.create({
      data: {
        id: uuid(),
        name: name.trim(),
        status: 'UPLOADING',
      },
    });
    
    return NextResponse.json({
      success: true,
      data: { projectId: project.id },
    });
  } catch (error) {
    console.error('Error creating project:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create project' },
      { status: 500 }
    );
  }
}
