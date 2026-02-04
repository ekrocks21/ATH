// =============================================================================
// STORAGE UTILITIES
// =============================================================================

import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import archiver from 'archiver';
import { Readable } from 'stream';

// =============================================================================
// S3/R2 CLIENT
// =============================================================================

const s3 = new S3Client({
  region: process.env.AWS_REGION || 'auto',
  endpoint: process.env.S3_ENDPOINT, // For Cloudflare R2 or other S3-compatible
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const BUCKET = process.env.S3_BUCKET || 'studioai-assets';

// =============================================================================
// UPLOAD FUNCTIONS
// =============================================================================

export async function uploadFile(
  key: string,
  data: Buffer | Readable,
  contentType: string,
  metadata?: Record<string, string>
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: data,
    ContentType: contentType,
    Metadata: metadata,
  });
  
  await s3.send(command);
  
  // Return the URL
  if (process.env.CDN_URL) {
    return `${process.env.CDN_URL}/${key}`;
  }
  
  return `https://${BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
}

export async function uploadImage(
  projectId: string,
  category: string,
  targetId: string,
  imageBuffer: Buffer,
  variant: number = 0
): Promise<string> {
  const key = `projects/${projectId}/${category}/${targetId}_v${variant}.png`;
  return uploadFile(key, imageBuffer, 'image/png');
}

export async function uploadAudio(
  projectId: string,
  category: string,
  targetId: string,
  audioBuffer: Buffer,
  format: 'mp3' | 'wav' = 'mp3'
): Promise<string> {
  const key = `projects/${projectId}/${category}/${targetId}.${format}`;
  const contentType = format === 'mp3' ? 'audio/mpeg' : 'audio/wav';
  return uploadFile(key, audioBuffer, contentType);
}

export async function uploadVideo(
  projectId: string,
  targetId: string,
  videoBuffer: Buffer
): Promise<string> {
  const key = `projects/${projectId}/videos/${targetId}.mp4`;
  return uploadFile(key, videoBuffer, 'video/mp4');
}

// =============================================================================
// DOWNLOAD FUNCTIONS
// =============================================================================

export async function getSignedDownloadUrl(key: string, expiresIn: number = 3600): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });
  
  return getSignedUrl(s3, command, { expiresIn });
}

export async function downloadFile(key: string): Promise<Buffer> {
  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });
  
  const response = await s3.send(command);
  const stream = response.Body as Readable;
  
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  
  return Buffer.concat(chunks);
}

// =============================================================================
// ZIP PACKAGING
// =============================================================================

interface AssetForZip {
  path: string;        // Path within ZIP
  url?: string;        // URL to download
  content?: Buffer;    // Or direct content
}

export async function createProjectZip(
  projectName: string,
  assets: AssetForZip[]
): Promise<Buffer> {
  return new Promise(async (resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 5 } });
    const chunks: Buffer[] = [];
    
    archive.on('data', (chunk) => chunks.push(chunk));
    archive.on('error', reject);
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    
    // Add each asset
    for (const asset of assets) {
      try {
        let content: Buffer;
        
        if (asset.content) {
          content = asset.content;
        } else if (asset.url) {
          // Download from URL
          const response = await fetch(asset.url);
          const arrayBuffer = await response.arrayBuffer();
          content = Buffer.from(arrayBuffer);
        } else {
          continue;
        }
        
        archive.append(content, { name: asset.path });
      } catch (error) {
        console.error(`Failed to add ${asset.path} to ZIP:`, error);
      }
    }
    
    archive.finalize();
  });
}

// Build the folder structure for the ZIP
export function buildZipStructure(
  projectName: string,
  assets: Array<{
    id: string;
    type: string;
    category: string;
    targetId: string;
    url: string;
    filename: string;
    variant?: number;
  }>,
  scenes: Array<{ number: number; heading: string }>,
  characters: Array<{ name: string }>
): AssetForZip[] {
  const zipAssets: AssetForZip[] = [];
  const safeName = projectName.replace(/[^a-zA-Z0-9]/g, '_');
  
  // Group assets by category and target
  for (const asset of assets) {
    let path: string;
    
    switch (asset.category) {
      case 'character':
        path = `${safeName}_Assets/characters/${asset.targetId}/${asset.filename}`;
        break;
        
      case 'shot':
        // Extract scene number from shot code (SC01-001 -> 01)
        const sceneNum = asset.targetId.match(/SC(\d+)/)?.[1] || '00';
        const scene = scenes.find(s => s.number === parseInt(sceneNum, 10));
        const sceneFolder = scene 
          ? `SC${sceneNum.padStart(2, '0')}_${scene.heading.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30)}`
          : `SC${sceneNum.padStart(2, '0')}`;
        path = `${safeName}_Assets/scenes/${sceneFolder}/shots/${asset.filename}`;
        break;
        
      case 'dialogue':
        // Dialogue: scenes/SC01_xxx/dialogue/SC01_CHARACTER_001.mp3
        const dlgSceneNum = asset.targetId.match(/SC(\d+)/)?.[1] || '00';
        const dlgScene = scenes.find(s => s.number === parseInt(dlgSceneNum, 10));
        const dlgSceneFolder = dlgScene
          ? `SC${dlgSceneNum.padStart(2, '0')}_${dlgScene.heading.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30)}`
          : `SC${dlgSceneNum.padStart(2, '0')}`;
        path = `${safeName}_Assets/scenes/${dlgSceneFolder}/dialogue/${asset.filename}`;
        break;
        
      case 'music':
        path = `${safeName}_Assets/music/${asset.filename}`;
        break;
        
      case 'sfx':
        path = `${safeName}_Assets/sfx/${asset.filename}`;
        break;
        
      default:
        path = `${safeName}_Assets/other/${asset.filename}`;
    }
    
    zipAssets.push({ path, url: asset.url });
  }
  
  return zipAssets;
}

// =============================================================================
// NLE EXPORT GENERATION
// =============================================================================

import {
  generateNLEExport,
  buildExportConfig,
  type ExportFormat,
} from './export/nle-export';
import type { ParsedScene, ParsedShot } from './types';

export function addNLEExportsToZip(
  zipAssets: AssetForZip[],
  projectName: string,
  scenes: ParsedScene[],
  shots: ParsedShot[],
  assets: Array<{
    type: string;
    category: string;
    targetId: string;
    filename: string;
    url: string;
    duration?: number;
    metadata?: Record<string, unknown>;
  }>,
  formats: ExportFormat[] = ['premiere', 'fcpx', 'edl']
): void {
  const safeName = projectName.replace(/[^a-zA-Z0-9]/g, '_');
  
  // Build export config
  const config = buildExportConfig(projectName, scenes, shots, assets);
  
  // Generate each format
  for (const format of formats) {
    try {
      const { content, filename } = generateNLEExport(format, config);
      zipAssets.push({
        path: `${safeName}_Assets/_import/${filename}`,
        content: Buffer.from(content, 'utf-8'),
      });
    } catch (error) {
      console.error(`Failed to generate ${format} export:`, error);
    }
  }
}

// =============================================================================
// MANIFEST GENERATION
// =============================================================================

export interface ProjectManifest {
  name: string;
  createdAt: string;
  stats: {
    characters: number;
    scenes: number;
    shots: number;
    dialogueLines: number;
    musicCues: number;
    sfxCues: number;
  };
  characters: Array<{
    name: string;
    portraits: string[];
  }>;
  scenes: Array<{
    number: number;
    heading: string;
    shots: Array<{
      code: string;
      images: string[];
      video?: string;
      dialogue: Array<{
        character: string;
        text: string;
        audio: string;
      }>;
    }>;
    music: string[];
  }>;
  music: Array<{
    code: string;
    title: string;
    file: string;
  }>;
  sfx: Array<{
    name: string;
    file: string;
  }>;
}

export function generateManifest(
  projectName: string,
  data: {
    characters: Array<{ name: string; assets: string[] }>;
    scenes: Array<{
      number: number;
      heading: string;
      shots: Array<{
        code: string;
        images: string[];
        video?: string;
        dialogue: Array<{ character: string; text: string; audio: string }>;
      }>;
      music: string[];
    }>;
    music: Array<{ code: string; title: string; file: string }>;
    sfx: Array<{ name: string; file: string }>;
  }
): ProjectManifest {
  return {
    name: projectName,
    createdAt: new Date().toISOString(),
    stats: {
      characters: data.characters.length,
      scenes: data.scenes.length,
      shots: data.scenes.reduce((sum, s) => sum + s.shots.length, 0),
      dialogueLines: data.scenes.reduce(
        (sum, s) => sum + s.shots.reduce((ss, sh) => ss + sh.dialogue.length, 0),
        0
      ),
      musicCues: data.music.length,
      sfxCues: data.sfx.length,
    },
    characters: data.characters.map(c => ({
      name: c.name,
      portraits: c.assets,
    })),
    scenes: data.scenes,
    music: data.music,
    sfx: data.sfx,
  };
}
