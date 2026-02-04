// =============================================================================
// UNIFIED STORAGE - Auto-selects local or S3 based on config
// =============================================================================

import * as LocalStorage from './storage-local';
import * as S3Storage from './storage';

// Detect storage mode
const USE_LOCAL = !process.env.AWS_ACCESS_KEY_ID || process.env.STORAGE_MODE === 'local';

console.log(`[Storage] Using ${USE_LOCAL ? 'LOCAL' : 'S3'} storage`);

// =============================================================================
// EXPORTS - Proxy to appropriate storage backend
// =============================================================================

export async function uploadFile(
  key: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  if (USE_LOCAL) {
    return LocalStorage.uploadFile(key, buffer, contentType);
  }
  return S3Storage.uploadFile(key, buffer, contentType);
}

export async function uploadImage(
  projectId: string,
  category: string,
  targetId: string,
  imageBuffer: Buffer,
  variant: number = 0
): Promise<string> {
  if (USE_LOCAL) {
    return LocalStorage.uploadImage(projectId, category, targetId, imageBuffer, variant);
  }
  return S3Storage.uploadImage(projectId, category, targetId, imageBuffer, variant);
}

export async function uploadAudio(
  projectId: string,
  category: string,
  targetId: string,
  audioBuffer: Buffer,
  format: 'mp3' | 'wav' = 'mp3'
): Promise<string> {
  if (USE_LOCAL) {
    return LocalStorage.uploadAudio(projectId, category, targetId, audioBuffer, format);
  }
  return S3Storage.uploadAudio(projectId, category, targetId, audioBuffer, format);
}

export async function uploadVideo(
  projectId: string,
  targetId: string,
  videoBuffer: Buffer
): Promise<string> {
  if (USE_LOCAL) {
    return LocalStorage.uploadVideo(projectId, targetId, videoBuffer);
  }
  return S3Storage.uploadVideo(projectId, targetId, videoBuffer);
}

export async function createProjectZip(
  projectId: string,
  projectName: string
): Promise<string> {
  if (USE_LOCAL) {
    return LocalStorage.createProjectZip(projectId, projectName);
  }
  return S3Storage.createProjectZip(projectId, projectName);
}

export function getStorageMode(): 'local' | 's3' {
  return USE_LOCAL ? 'local' : 's3';
}

// Re-export from S3 storage for compatibility
export { getSignedDownloadUrl } from './storage';
