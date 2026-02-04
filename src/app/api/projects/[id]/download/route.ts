// =============================================================================
// /api/projects/[id]/download - Download project assets as ZIP
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import {
  createProjectZip,
  buildZipStructure,
  generateManifest,
  uploadFile,
  addNLEExportsToZip,
} from '@/lib/storage';
import type { ParsedScreenplay, ParsedShot } from '@/lib/types';

// GET /api/projects/[id]/download - Get download URL
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const project = await db.project.findUnique({
      where: { id: params.id },
      include: {
        assets: {
          select: {
            id: true,
            type: true,
            category: true,
            targetId: true,
            variant: true,
            filename: true,
            url: true,
            thumbnailUrl: true,
            metadata: true,
            selected: true,
          },
        },
      },
    });
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }
    
    // If already has output URL, return it
    if (project.outputUrl) {
      return NextResponse.json({
        success: true,
        data: {
          url: project.outputUrl,
          size: project.outputSize,
        },
      });
    }
    
    // Check if generation is complete
    if (project.status !== 'COMPLETE' && project.status !== 'PACKAGING') {
      return NextResponse.json(
        { success: false, error: 'Project generation is not complete' },
        { status: 400 }
      );
    }
    
    // Update status
    await db.project.update({
      where: { id: params.id },
      data: { status: 'PACKAGING' },
    });
    
    // Get screenplay for scene info
    const screenplay = project.screenplay as ParsedScreenplay | null;
    const scenes = screenplay?.scenes.map(s => ({
      number: s.number,
      heading: s.heading,
    })) || [];
    
    const characters = (project.characters as Array<{ name: string }>) || [];
    
    // Build ZIP structure
    const zipAssets = buildZipStructure(
      project.name,
      project.assets.map(a => ({
        id: a.id,
        type: a.type,
        category: a.category,
        targetId: a.targetId,
        url: a.url,
        filename: a.filename,
        variant: a.variant,
      })),
      scenes,
      characters
    );
    
    // Add NLE project files for editing software
    const shots = (project.shots as ParsedShot[]) || [];
    addNLEExportsToZip(
      zipAssets,
      project.name,
      screenplay?.scenes || [],
      shots,
      project.assets.map(a => ({
        type: a.type,
        category: a.category,
        targetId: a.targetId,
        filename: a.filename,
        url: a.url,
        duration: (a.metadata as { duration?: number })?.duration,
        metadata: a.metadata as Record<string, unknown>,
      })),
      ['premiere', 'fcpx', 'edl']
    );
    
    // Add manifest
    const manifestData = {
      characters: characters.map(c => ({
        name: c.name,
        assets: project.assets
          .filter(a => a.category === 'character' && a.targetId === c.name)
          .map(a => a.filename),
      })),
      scenes: scenes.map(scene => {
        const sceneShots = project.assets.filter(
          a => a.category === 'shot' && a.targetId.startsWith(`SC${String(scene.number).padStart(2, '0')}`)
        );
        const sceneDialogue = project.assets.filter(
          a => a.category === 'dialogue' && a.targetId.startsWith(`SC${String(scene.number).padStart(2, '0')}`)
        );
        const sceneMusic = project.assets.filter(a => a.category === 'music');
        
        return {
          number: scene.number,
          heading: scene.heading,
          shots: [...new Set(sceneShots.map(s => s.targetId))].map(code => ({
            code,
            images: sceneShots.filter(s => s.targetId === code && s.type === 'IMAGE').map(s => s.filename),
            video: sceneShots.find(s => s.targetId === code && s.type === 'VIDEO')?.filename,
            dialogue: sceneDialogue
              .filter(d => d.targetId.includes(code))
              .map(d => ({
                character: (d.metadata as { character?: string })?.character || '',
                text: (d.metadata as { text?: string })?.text || '',
                audio: d.filename,
              })),
          })),
          music: sceneMusic.map(m => m.filename),
        };
      }),
      music: project.assets
        .filter(a => a.category === 'music')
        .map(a => ({
          code: a.targetId,
          title: a.targetId,
          file: a.filename,
        })),
      sfx: project.assets
        .filter(a => a.category === 'sfx')
        .map(a => ({
          name: a.targetId,
          file: a.filename,
        })),
    };
    
    const manifest = generateManifest(project.name, manifestData);
    const safeName = project.name.replace(/[^a-zA-Z0-9]/g, '_');
    
    zipAssets.push({
      path: `${safeName}_Assets/_manifest.json`,
      content: Buffer.from(JSON.stringify(manifest, null, 2)),
    });
    
    // Create ZIP
    const zipBuffer = await createProjectZip(project.name, zipAssets);
    
    // Upload ZIP
    const zipUrl = await uploadFile(
      `projects/${params.id}/exports/${safeName}_Assets.zip`,
      zipBuffer,
      'application/zip'
    );
    
    // Update project
    await db.project.update({
      where: { id: params.id },
      data: {
        status: 'COMPLETE',
        outputUrl: zipUrl,
        outputSize: zipBuffer.length,
        completedAt: new Date(),
      },
    });
    
    return NextResponse.json({
      success: true,
      data: {
        url: zipUrl,
        size: zipBuffer.length,
      },
    });
  } catch (error) {
    console.error('Error creating download:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create download' },
      { status: 500 }
    );
  }
}
