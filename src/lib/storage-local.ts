// =============================================================================
// LOCAL STORAGE - Save files to disk instead of S3
// =============================================================================
// Use this for local development without cloud storage setup

import fs from 'fs/promises';
import path from 'path';

const OUTPUT_DIR = process.env.LOCAL_STORAGE_PATH || './public/generated';

// Ensure directory exists
async function ensureDir(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (err) {
    // Directory exists
  }
}

// =============================================================================
// UPLOAD FUNCTIONS (save to local disk)
// =============================================================================

export async function uploadFile(
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const filePath = path.join(OUTPUT_DIR, key);
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, buffer);
  
  // Return URL path (relative to public folder)
  return `/generated/${key}`;
}

export async function uploadImage(
  projectId: string,
  category: string,
  targetId: string,
  imageBuffer: Buffer,
  variant: number = 0
): Promise<string> {
  const key = `${projectId}/${category}/${targetId}_v${variant}.png`;
  return uploadFile(key, imageBuffer, 'image/png');
}

export async function uploadAudio(
  projectId: string,
  category: string,
  targetId: string,
  audioBuffer: Buffer,
  format: 'mp3' | 'wav' = 'mp3'
): Promise<string> {
  const key = `${projectId}/${category}/${targetId}.${format}`;
  const contentType = format === 'mp3' ? 'audio/mpeg' : 'audio/wav';
  return uploadFile(key, audioBuffer, contentType);
}

export async function uploadVideo(
  projectId: string,
  targetId: string,
  videoBuffer: Buffer
): Promise<string> {
  const key = `${projectId}/videos/${targetId}.mp4`;
  return uploadFile(key, videoBuffer, 'video/mp4');
}

// =============================================================================
// DOWNLOAD / READ
// =============================================================================

export async function readFile(key: string): Promise<Buffer> {
  const filePath = path.join(OUTPUT_DIR, key);
  return fs.readFile(filePath);
}

export async function fileExists(key: string): Promise<boolean> {
  try {
    const filePath = path.join(OUTPUT_DIR, key);
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

// =============================================================================
// ZIP CREATION (for download)
// =============================================================================

import archiver from 'archiver';
import { createWriteStream, createReadStream } from 'fs';

export async function createProjectZip(
  projectId: string,
  projectName: string
): Promise<string> {
  const projectDir = path.join(OUTPUT_DIR, projectId);
  const zipName = `${projectName.replace(/[^a-zA-Z0-9]/g, '_')}_Assets.zip`;
  const zipPath = path.join(OUTPUT_DIR, projectId, zipName);
  
  await ensureDir(path.dirname(zipPath));
  
  return new Promise((resolve, reject) => {
    const output = createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    
    output.on('close', () => {
      resolve(`/generated/${projectId}/${zipName}`);
    });
    
    archive.on('error', reject);
    archive.pipe(output);
    
    // Add all files from project directory
    archive.directory(projectDir, false);
    
    archive.finalize();
  });
}

// =============================================================================
// CLEANUP
// =============================================================================

export async function deleteProject(projectId: string): Promise<void> {
  const projectDir = path.join(OUTPUT_DIR, projectId);
  try {
    await fs.rm(projectDir, { recursive: true, force: true });
  } catch (err) {
    console.error('Failed to delete project directory:', err);
  }
}

// =============================================================================
// STORAGE MODE DETECTION
// =============================================================================

export function isLocalMode(): boolean {
  return !process.env.AWS_ACCESS_KEY_ID || process.env.STORAGE_MODE === 'local';
}

export function getStorageMode(): 'local' | 's3' {
  return isLocalMode() ? 'local' : 's3';
}
