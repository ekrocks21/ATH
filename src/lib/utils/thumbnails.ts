// =============================================================================
// THUMBNAIL GENERATION
// =============================================================================

import sharp from 'sharp';

export interface ThumbnailOptions {
  width?: number;
  height?: number;
  fit?: 'cover' | 'contain' | 'fill' | 'inside' | 'outside';
  quality?: number;
  format?: 'jpeg' | 'png' | 'webp';
}

const DEFAULT_OPTIONS: Required<ThumbnailOptions> = {
  width: 200,
  height: 150,
  fit: 'cover',
  quality: 80,
  format: 'webp',
};

/**
 * Generate a thumbnail from an image buffer
 */
export async function generateThumbnail(
  imageBuffer: Buffer,
  options: ThumbnailOptions = {}
): Promise<Buffer> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  
  let pipeline = sharp(imageBuffer)
    .resize(opts.width, opts.height, { fit: opts.fit });
  
  switch (opts.format) {
    case 'jpeg':
      pipeline = pipeline.jpeg({ quality: opts.quality });
      break;
    case 'png':
      pipeline = pipeline.png({ quality: opts.quality });
      break;
    case 'webp':
    default:
      pipeline = pipeline.webp({ quality: opts.quality });
      break;
  }
  
  return pipeline.toBuffer();
}

/**
 * Generate a thumbnail from a URL
 */
export async function generateThumbnailFromUrl(
  imageUrl: string,
  options: ThumbnailOptions = {}
): Promise<Buffer> {
  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.statusText}`);
  }
  
  const imageBuffer = Buffer.from(await response.arrayBuffer());
  return generateThumbnail(imageBuffer, options);
}

/**
 * Generate a waveform thumbnail for audio files
 */
export async function generateAudioWaveform(
  audioBuffer: Buffer,
  options: { width?: number; height?: number; color?: string } = {}
): Promise<Buffer> {
  const width = options.width || 200;
  const height = options.height || 60;
  const color = options.color || '#f97316'; // Orange
  
  // Simple waveform visualization using random data
  // In production, you'd use a proper audio analysis library
  const bars = 50;
  const barWidth = Math.floor(width / bars) - 1;
  
  // Generate SVG waveform
  const svgBars = Array.from({ length: bars }, (_, i) => {
    const barHeight = Math.floor(Math.random() * (height * 0.8)) + height * 0.1;
    const x = i * (barWidth + 1);
    const y = (height - barHeight) / 2;
    return `<rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="${color}" rx="1"/>`;
  }).join('');
  
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#1f2937"/>
      ${svgBars}
    </svg>
  `;
  
  return sharp(Buffer.from(svg))
    .png()
    .toBuffer();
}

/**
 * Generate a placeholder thumbnail with text
 */
export async function generatePlaceholder(
  text: string,
  options: { width?: number; height?: number; bgColor?: string; textColor?: string } = {}
): Promise<Buffer> {
  const width = options.width || 200;
  const height = options.height || 150;
  const bgColor = options.bgColor || '#374151';
  const textColor = options.textColor || '#9ca3af';
  
  const fontSize = Math.min(width, height) / 6;
  const truncatedText = text.length > 20 ? text.slice(0, 17) + '...' : text;
  
  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="${bgColor}"/>
      <text 
        x="50%" 
        y="50%" 
        font-family="system-ui, sans-serif" 
        font-size="${fontSize}px" 
        fill="${textColor}" 
        text-anchor="middle" 
        dominant-baseline="middle"
      >${truncatedText}</text>
    </svg>
  `;
  
  return sharp(Buffer.from(svg))
    .png()
    .toBuffer();
}

/**
 * Get mime type for thumbnail format
 */
export function getThumbnailMimeType(format: ThumbnailOptions['format']): string {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
    default:
      return 'image/webp';
  }
}
