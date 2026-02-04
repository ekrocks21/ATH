// =============================================================================
// /api/projects/[id]/progress - Get generation progress (SSE)
// =============================================================================

import { NextRequest } from 'next/server';
import db from '@/lib/db';
import { getProgress } from '@/lib/orchestrator';

// GET /api/projects/[id]/progress - Stream progress updates
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const encoder = new TextEncoder();
  
  const stream = new ReadableStream({
    async start(controller) {
      // Check project exists
      const project = await db.project.findUnique({
        where: { id: params.id },
        select: { status: true },
      });
      
      if (!project) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: 'Project not found' })}\n\n`));
        controller.close();
        return;
      }
      
      // Poll for progress updates
      let lastStatus = project.status;
      let pollCount = 0;
      const maxPolls = 60 * 60; // Max 1 hour (polling every second)
      
      const poll = async () => {
        try {
          pollCount++;
          
          if (pollCount > maxPolls) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: 'Timeout' })}\n\n`));
            controller.close();
            return;
          }
          
          // Get current project status
          const currentProject = await db.project.findUnique({
            where: { id: params.id },
            select: { status: true },
          });
          
          if (!currentProject) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: 'Project not found' })}\n\n`));
            controller.close();
            return;
          }
          
          // Get progress
          const progress = await getProgress(params.id);
          
          // Get recently completed assets
          const recentAssets = await db.asset.findMany({
            where: { projectId: params.id },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              type: true,
              category: true,
              targetId: true,
              url: true,
              thumbnailUrl: true,
            },
          });
          
          // Send update
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: 'progress',
                status: currentProject.status,
                progress,
                recentAssets,
              })}\n\n`
            )
          );
          
          // Check if complete or failed
          if (currentProject.status === 'COMPLETE' || currentProject.status === 'FAILED') {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: currentProject.status === 'COMPLETE' ? 'complete' : 'error',
                  status: currentProject.status,
                })}\n\n`
              )
            );
            controller.close();
            return;
          }
          
          // Continue polling
          lastStatus = currentProject.status;
          setTimeout(poll, 1000);
          
        } catch (error) {
          console.error('Progress polling error:', error);
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: 'Polling error' })}\n\n`
            )
          );
          // Continue polling despite error
          setTimeout(poll, 2000);
        }
      };
      
      // Start polling
      poll();
    },
  });
  
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
