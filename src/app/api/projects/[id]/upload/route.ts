// =============================================================================
// /api/projects/[id]/upload - Upload files to project
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import db from '@/lib/db';
import { detectFileType } from '@/lib/parsers';

// POST /api/projects/[id]/upload - Upload a file
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    
    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file provided' },
        { status: 400 }
      );
    }
    
    // Check project exists
    const project = await db.project.findUnique({
      where: { id: params.id },
    });
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }
    
    // Read file content
    const content = await file.text();
    
    // Detect file type
    const fileType = detectFileType(file.name, content);
    
    // Generate unique filename
    const fileId = uuid();
    
    // Create database record (store content directly, no cloud upload needed)
    const uploadedFile = await db.uploadedFile.create({
      data: {
        id: fileId,
        projectId: params.id,
        filename: file.name,
        originalName: file.name,
        type: fileType,
        url: '', // Not needed for local processing
        size: file.size,
        mimeType: file.type || 'text/plain',
        content, // Store content for parsing
        parsed: false,
      },
    });
    
    return NextResponse.json({
      success: true,
      data: {
        fileId: uploadedFile.id,
        filename: uploadedFile.originalName,
        type: uploadedFile.type,
        size: uploadedFile.size,
      },
    });
  } catch (error) {
    console.error('Error uploading file:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to upload file' },
      { status: 500 }
    );
  }
}
