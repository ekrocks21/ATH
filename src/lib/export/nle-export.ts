// =============================================================================
// NLE EXPORT GENERATORS
// =============================================================================
// Generates timeline import files for Premiere Pro, Final Cut Pro, and DaVinci

import type { ParsedScene, ParsedShot } from '../types';

// =============================================================================
// TYPES
// =============================================================================

interface ExportAsset {
  type: 'image' | 'video' | 'audio';
  filename: string;
  path: string;
  duration?: number;
  frameRate?: number;
  width?: number;
  height?: number;
}

interface ExportScene {
  number: number;
  heading: string;
  shots: Array<{
    code: string;
    duration: number;
    image?: ExportAsset;
    video?: ExportAsset;
    dialogue?: Array<{
      character: string;
      text: string;
      audio: ExportAsset;
    }>;
  }>;
  music?: ExportAsset[];
}

interface ExportConfig {
  projectName: string;
  frameRate: number;
  width: number;
  height: number;
  scenes: ExportScene[];
}

// =============================================================================
// PREMIERE PRO XML (FCP7 XML)
// =============================================================================

export function generatePremiereXML(config: ExportConfig): string {
  const { projectName, frameRate, width, height, scenes } = config;
  const timebase = frameRate;
  
  // Calculate total duration
  let totalFrames = 0;
  const clips: string[] = [];
  const audioClips: string[] = [];
  let clipId = 1;
  
  // Track for video (V1), dialogue (A1), music (A2)
  let videoTrackItems = '';
  let dialogueTrackItems = '';
  let musicTrackItems = '';
  
  let currentFrame = 0;
  
  for (const scene of scenes) {
    for (const shot of scene.shots) {
      const shotDuration = Math.round(shot.duration * timebase);
      const startFrame = currentFrame;
      const endFrame = currentFrame + shotDuration;
      
      // Video/Image clip
      const asset = shot.video || shot.image;
      if (asset) {
        videoTrackItems += `
          <clipitem id="clipitem-${clipId}">
            <masterclipid>masterclip-${clipId}</masterclipid>
            <name>${shot.code}</name>
            <enabled>TRUE</enabled>
            <duration>${shotDuration}</duration>
            <rate>
              <timebase>${timebase}</timebase>
              <ntsc>FALSE</ntsc>
            </rate>
            <start>${startFrame}</start>
            <end>${endFrame}</end>
            <in>0</in>
            <out>${shotDuration}</out>
            <file id="file-${clipId}">
              <name>${asset.filename}</name>
              <pathurl>file://localhost/${asset.path.replace(/\\/g, '/')}</pathurl>
              <rate>
                <timebase>${timebase}</timebase>
              </rate>
              <duration>${shotDuration}</duration>
              <media>
                <video>
                  <samplecharacteristics>
                    <width>${width}</width>
                    <height>${height}</height>
                  </samplecharacteristics>
                </video>
              </media>
            </file>
          </clipitem>`;
        clipId++;
      }
      
      // Dialogue clips
      if (shot.dialogue) {
        for (const line of shot.dialogue) {
          const audioDuration = Math.round((line.audio.duration || shot.duration) * timebase);
          dialogueTrackItems += `
          <clipitem id="clipitem-${clipId}">
            <masterclipid>masterclip-${clipId}</masterclipid>
            <name>${line.character}: ${line.text.slice(0, 30)}...</name>
            <enabled>TRUE</enabled>
            <duration>${audioDuration}</duration>
            <rate>
              <timebase>${timebase}</timebase>
            </rate>
            <start>${startFrame}</start>
            <end>${startFrame + audioDuration}</end>
            <in>0</in>
            <out>${audioDuration}</out>
            <file id="file-${clipId}">
              <name>${line.audio.filename}</name>
              <pathurl>file://localhost/${line.audio.path.replace(/\\/g, '/')}</pathurl>
              <rate>
                <timebase>${timebase}</timebase>
              </rate>
              <duration>${audioDuration}</duration>
              <media>
                <audio>
                  <channelcount>2</channelcount>
                  <samplecharacteristics>
                    <depth>16</depth>
                    <samplerate>48000</samplerate>
                  </samplecharacteristics>
                </audio>
              </media>
            </file>
          </clipitem>`;
          clipId++;
        }
      }
      
      currentFrame = endFrame;
    }
  }
  
  totalFrames = currentFrame;
  
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence id="sequence-1">
    <name>${projectName}</name>
    <duration>${totalFrames}</duration>
    <rate>
      <timebase>${timebase}</timebase>
      <ntsc>FALSE</ntsc>
    </rate>
    <timecode>
      <rate>
        <timebase>${timebase}</timebase>
        <ntsc>FALSE</ntsc>
      </rate>
      <string>00:00:00:00</string>
      <frame>0</frame>
      <displayformat>NDF</displayformat>
    </timecode>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            <width>${width}</width>
            <height>${height}</height>
            <anamorphic>FALSE</anamorphic>
            <pixelaspectratio>square</pixelaspectratio>
            <fielddominance>none</fielddominance>
            <rate>
              <timebase>${timebase}</timebase>
              <ntsc>FALSE</ntsc>
            </rate>
          </samplecharacteristics>
        </format>
        <track>
          ${videoTrackItems}
        </track>
      </video>
      <audio>
        <format>
          <samplecharacteristics>
            <depth>16</depth>
            <samplerate>48000</samplerate>
          </samplecharacteristics>
        </format>
        <track>
          ${dialogueTrackItems}
        </track>
        <track>
          ${musicTrackItems}
        </track>
      </audio>
    </media>
  </sequence>
</xmeml>`;
}

// =============================================================================
// FINAL CUT PRO X (FCPXML)
// =============================================================================

export function generateFCPXML(config: ExportConfig): string {
  const { projectName, frameRate, width, height, scenes } = config;
  
  // Calculate total duration in frames
  let totalDuration = 0;
  const assetElements: string[] = [];
  const clipElements: string[] = [];
  let assetId = 1;
  
  // Build assets and clips
  let timelineOffset = 0;
  
  for (const scene of scenes) {
    for (const shot of scene.shots) {
      const durationFrames = Math.round(shot.duration * frameRate);
      const durationFraction = `${durationFrames}/${frameRate}s`;
      const offsetFraction = `${timelineOffset}/${frameRate}s`;
      
      const asset = shot.video || shot.image;
      if (asset) {
        // Add asset
        assetElements.push(`
      <asset id="r${assetId}" name="${asset.filename}" src="file://${asset.path.replace(/\\/g, '/')}" hasVideo="1" format="r1" hasAudio="0" duration="${durationFraction}"/>`);
        
        // Add clip
        clipElements.push(`
          <asset-clip ref="r${assetId}" offset="${offsetFraction}" name="${shot.code}" duration="${durationFraction}" start="0s" tcFormat="NDF"/>`);
        
        assetId++;
      }
      
      // Dialogue audio
      if (shot.dialogue) {
        for (const line of shot.dialogue) {
          const audioDuration = Math.round((line.audio.duration || shot.duration) * frameRate);
          const audioDurationFrac = `${audioDuration}/${frameRate}s`;
          
          assetElements.push(`
      <asset id="r${assetId}" name="${line.audio.filename}" src="file://${line.audio.path.replace(/\\/g, '/')}" hasVideo="0" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000" duration="${audioDurationFrac}"/>`);
          assetId++;
        }
      }
      
      timelineOffset += durationFrames;
    }
  }
  
  totalDuration = timelineOffset;
  const totalDurationFrac = `${totalDuration}/${frameRate}s`;
  
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat${height}p${frameRate}" frameDuration="1/${frameRate}s" width="${width}" height="${height}"/>
    ${assetElements.join('')}
  </resources>
  <library location="file:///Users/Shared/${projectName}.fcpbundle">
    <event name="${projectName}">
      <project name="${projectName}">
        <sequence format="r1" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            ${clipElements.join('')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`;
}

// =============================================================================
// EDL (Edit Decision List)
// =============================================================================

export function generateEDL(config: ExportConfig): string {
  const { projectName, frameRate, scenes } = config;
  
  const lines: string[] = [];
  lines.push(`TITLE: ${projectName}`);
  lines.push(`FCM: NON-DROP FRAME`);
  lines.push('');
  
  let editNumber = 1;
  let currentTC = 0;
  
  for (const scene of scenes) {
    for (const shot of scene.shots) {
      const durationFrames = Math.round(shot.duration * frameRate);
      
      const startTC = framesToTimecode(currentTC, frameRate);
      const endTC = framesToTimecode(currentTC + durationFrames, frameRate);
      const srcIn = '00:00:00:00';
      const srcOut = framesToTimecode(durationFrames, frameRate);
      
      const asset = shot.video || shot.image;
      const filename = asset?.filename || shot.code;
      
      // EDL format: EDIT# REEL TRACK TYPE TRANSITION SRC-IN SRC-OUT REC-IN REC-OUT
      lines.push(`${String(editNumber).padStart(3, '0')}  ${filename.slice(0, 8).padEnd(8)} V     C        ${srcIn} ${srcOut} ${startTC} ${endTC}`);
      lines.push(`* FROM CLIP NAME: ${shot.code}`);
      lines.push('');
      
      editNumber++;
      currentTC += durationFrames;
    }
  }
  
  return lines.join('\n');
}

// Helper: Convert frames to timecode
function framesToTimecode(frames: number, frameRate: number): string {
  const totalSeconds = Math.floor(frames / frameRate);
  const remainingFrames = frames % frameRate;
  
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
    String(remainingFrames).padStart(2, '0'),
  ].join(':');
}

// =============================================================================
// DAVINCI RESOLVE XML
// =============================================================================

export function generateDaVinciXML(config: ExportConfig): string {
  // DaVinci Resolve can import FCP7 XML, so we use the same format
  // with some DaVinci-specific metadata
  return generatePremiereXML(config);
}

// =============================================================================
// COMBINED EXPORT FUNCTION
// =============================================================================

export type ExportFormat = 'premiere' | 'fcpx' | 'davinci' | 'edl';

export function generateNLEExport(
  format: ExportFormat,
  config: ExportConfig
): { content: string; filename: string; mimeType: string } {
  switch (format) {
    case 'premiere':
      return {
        content: generatePremiereXML(config),
        filename: `${config.projectName}_premiere.xml`,
        mimeType: 'application/xml',
      };
    case 'fcpx':
      return {
        content: generateFCPXML(config),
        filename: `${config.projectName}.fcpxml`,
        mimeType: 'application/xml',
      };
    case 'davinci':
      return {
        content: generateDaVinciXML(config),
        filename: `${config.projectName}_davinci.xml`,
        mimeType: 'application/xml',
      };
    case 'edl':
      return {
        content: generateEDL(config),
        filename: `${config.projectName}.edl`,
        mimeType: 'text/plain',
      };
    default:
      throw new Error(`Unsupported export format: ${format}`);
  }
}

// =============================================================================
// BUILD CONFIG FROM PROJECT DATA
// =============================================================================

export function buildExportConfig(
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
  options: {
    frameRate?: number;
    width?: number;
    height?: number;
  } = {}
): ExportConfig {
  const frameRate = options.frameRate || 24;
  const width = options.width || 1920;
  const height = options.height || 1080;
  
  const safeName = projectName.replace(/[^a-zA-Z0-9]/g, '_');
  const basePath = `${safeName}_Assets`;
  
  // Group assets by target
  const assetMap = new Map<string, typeof assets>();
  for (const asset of assets) {
    const key = `${asset.category}:${asset.targetId}`;
    if (!assetMap.has(key)) {
      assetMap.set(key, []);
    }
    assetMap.get(key)!.push(asset);
  }
  
  // Build export scenes
  const exportScenes: ExportScene[] = scenes.map(scene => {
    const sceneShots = shots.filter(s => s.sceneNumber === scene.number);
    
    return {
      number: scene.number,
      heading: scene.heading,
      shots: sceneShots.map(shot => {
        const shotAssets = assetMap.get(`shot:${shot.code}`) || [];
        const imageAsset = shotAssets.find(a => a.type === 'IMAGE');
        const videoAsset = shotAssets.find(a => a.type === 'VIDEO');
        
        // Get dialogue for this shot
        const dialogueAssets = (assetMap.get(`dialogue:${shot.code}`) || [])
          .filter(a => a.type === 'AUDIO');
        
        return {
          code: shot.code,
          duration: shot.duration,
          image: imageAsset ? {
            type: 'image' as const,
            filename: imageAsset.filename,
            path: `${basePath}/scenes/SC${String(scene.number).padStart(2, '0')}/shots/${imageAsset.filename}`,
            width,
            height,
          } : undefined,
          video: videoAsset ? {
            type: 'video' as const,
            filename: videoAsset.filename,
            path: `${basePath}/scenes/SC${String(scene.number).padStart(2, '0')}/shots/${videoAsset.filename}`,
            duration: videoAsset.duration || shot.duration,
            frameRate,
            width,
            height,
          } : undefined,
          dialogue: dialogueAssets.map(d => ({
            character: (d.metadata?.character as string) || 'Unknown',
            text: (d.metadata?.text as string) || '',
            audio: {
              type: 'audio' as const,
              filename: d.filename,
              path: `${basePath}/scenes/SC${String(scene.number).padStart(2, '0')}/dialogue/${d.filename}`,
              duration: d.duration,
            },
          })),
        };
      }),
    };
  });
  
  return {
    projectName,
    frameRate,
    width,
    height,
    scenes: exportScenes,
  };
}
