// =============================================================================
// DOCUMENT PARSERS
// =============================================================================

import { v4 as uuid } from 'uuid';
import type {
  ParsedScreenplay,
  ParsedScene,
  DialogueLine,
  ParsedShot,
  ParsedCharacter,
  ParsedMusicCue,
  ParsedSFXCue,
  StyleGuide,
  FileType,
} from './types';

// =============================================================================
// FILE TYPE DETECTION
// =============================================================================

export function detectFileType(filename: string, content: string): FileType {
  const lower = filename.toLowerCase();
  
  // Check filename patterns - ORDER MATTERS (more specific first)
  if (lower.includes('screenplay') || lower.endsWith('.fountain') || lower.endsWith('.fdx')) {
    return 'SCREENPLAY';
  }
  if (lower.includes('shot_library') || lower.includes('shotlist') || (lower.includes('shot') && lower.includes('library'))) {
    return 'SHOT_LIBRARY';
  }
  if (lower.includes('music') || lower.includes('score') || (lower.includes('cue') && !lower.includes('sfx'))) {
    return 'MUSIC_SUITE';
  }
  // Check style/visual BEFORE bible (because Bible_Visual_Style should be STYLE_GUIDE)
  if (lower.includes('visual_style') || lower.includes('style_guide') || (lower.includes('visual') && lower.includes('style'))) {
    return 'STYLE_GUIDE';
  }
  if (lower.includes('character') || (lower.includes('bible') && lower.includes('character'))) {
    return 'CHARACTER_BIBLE';
  }
  if (lower.includes('audio') || lower.includes('voice') || lower.includes('sfx')) {
    return 'AUDIO_GUIDE';
  }
  if (lower.includes('dialogue') && lower.includes('script')) {
    return 'DIALOGUE_SCRIPT';
  }

  // Content-based detection
  if (/^(INT\.|EXT\.|INT\/EXT\.)/im.test(content)) {
    return 'SCREENPLAY';
  }
  if (/SC\d{1,3}-\d{1,3}/i.test(content) || /Shot \d+/i.test(content)) {
    return 'SHOT_LIBRARY';
  }
  if (/[Mm]\d{1,3}[\s:–-]/.test(content) && content.toLowerCase().includes('mood')) {
    return 'MUSIC_SUITE';
  }
  if (content.toLowerCase().includes('physical description') || content.toLowerCase().includes('appearance')) {
    return 'CHARACTER_BIBLE';
  }
  if (content.toLowerCase().includes('color palette') || content.toLowerCase().includes('visual style')) {
    return 'STYLE_GUIDE';
  }

  return 'OTHER';
}

// =============================================================================
// SCREENPLAY PARSER (Fountain Format)
// =============================================================================

export function parseScreenplay(content: string): ParsedScreenplay {
  const lines = content.split('\n');
  const scenes: ParsedScene[] = [];
  const characterSet = new Set<string>();
  
  let title = 'Untitled';
  let author: string | undefined;
  let currentScene: ParsedScene | null = null;
  let sceneNumber = 0;
  let lastCharacter: string | null = null;
  let inTitlePage = true;
  let dialogueLineNum = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    
    if (!trimmed) {
      lastCharacter = null;
      continue;
    }
    
    // Title page
    if (inTitlePage) {
      if (trimmed.toLowerCase().startsWith('title:')) {
        title = trimmed.slice(6).trim();
        continue;
      }
      if (trimmed.toLowerCase().startsWith('author:') || trimmed.toLowerCase().startsWith('by:')) {
        author = trimmed.split(':')[1]?.trim();
        continue;
      }
      if (isSceneHeading(trimmed)) {
        inTitlePage = false;
      } else {
        continue;
      }
    }
    
    // Scene heading
    if (isSceneHeading(trimmed)) {
      if (currentScene) {
        scenes.push(currentScene);
      }
      
      sceneNumber++;
      const { location, interior, exterior, timeOfDay } = parseSceneHeading(trimmed);
      
      currentScene = {
        number: sceneNumber,
        heading: trimmed,
        location,
        timeOfDay,
        interior,
        exterior,
        action: [],
        dialogueLines: [],
      };
      lastCharacter = null;
      continue;
    }
    
    if (!currentScene) continue;
    
    // Character cue
    if (isCharacterCue(trimmed, lines, i)) {
      const charName = extractCharacterName(trimmed);
      characterSet.add(charName);
      lastCharacter = charName;
      continue;
    }
    
    // Parenthetical
    if (trimmed.startsWith('(') && trimmed.endsWith(')') && lastCharacter) {
      // Store parenthetical for next dialogue
      continue;
    }
    
    // Dialogue
    if (lastCharacter) {
      dialogueLineNum++;
      currentScene.dialogueLines.push({
        id: uuid(),
        character: lastCharacter,
        text: trimmed,
        lineNumber: dialogueLineNum,
      });
      lastCharacter = null; // Reset after dialogue
      continue;
    }
    
    // Transition
    if (isTransition(trimmed)) {
      continue;
    }
    
    // Action
    currentScene.action.push(trimmed);
  }
  
  // Don't forget last scene
  if (currentScene) {
    scenes.push(currentScene);
  }
  
  return {
    title,
    author,
    scenes,
    characters: Array.from(characterSet).sort(),
  };
}

function isSceneHeading(line: string): boolean {
  return /^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i.test(line.trim());
}

function parseSceneHeading(heading: string): {
  location: string;
  interior: boolean;
  exterior: boolean;
  timeOfDay: string;
} {
  const upper = heading.toUpperCase();
  const interior = upper.startsWith('INT') || upper.includes('INT/EXT');
  const exterior = upper.startsWith('EXT') || upper.includes('INT/EXT');
  
  let location = heading
    .replace(/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)\s*/i, '')
    .trim();
  
  let timeOfDay = 'DAY';
  const timeMatch = location.match(/\s*[-–—]\s*(DAY|NIGHT|DAWN|DUSK|MORNING|EVENING|AFTERNOON|CONTINUOUS|LATER|SAME)$/i);
  if (timeMatch) {
    timeOfDay = timeMatch[1].toUpperCase();
    location = location.replace(timeMatch[0], '').trim();
  }
  
  return { location, interior, exterior, timeOfDay };
}

function isCharacterCue(line: string, lines: string[], index: number): boolean {
  const trimmed = line.trim();
  const cleaned = trimmed
    .replace(/\s*\(V\.?O\.?\)/gi, '')
    .replace(/\s*\(O\.?S\.?\)/gi, '')
    .replace(/\s*\(CONT'?D?\)/gi, '')
    .trim();
  
  // Must be uppercase, at least 2 chars, and followed by dialogue
  if (cleaned.length < 2 || !/^[A-Z][A-Z\s'.-]+$/.test(cleaned)) {
    return false;
  }
  if (isSceneHeading(trimmed) || isTransition(trimmed)) {
    return false;
  }
  
  // Check if next non-empty line is dialogue (not uppercase)
  for (let i = index + 1; i < lines.length; i++) {
    const next = lines[i].trim();
    if (!next) continue;
    if (next.startsWith('(')) continue; // Parenthetical
    return !/^[A-Z][A-Z\s'.-]+$/.test(next); // Next line should be dialogue (not all caps)
  }
  
  return false;
}

function extractCharacterName(cue: string): string {
  return cue
    .replace(/\s*\(V\.?O\.?\)/gi, '')
    .replace(/\s*\(O\.?S\.?\)/gi, '')
    .replace(/\s*\(CONT'?D?\)/gi, '')
    .trim();
}

function isTransition(line: string): boolean {
  const upper = line.toUpperCase().trim();
  return upper.endsWith('TO:') || upper === 'FADE IN:' || upper === 'FADE OUT.' || upper === 'CUT TO BLACK.';
}

// =============================================================================
// SHOT LIBRARY PARSER
// =============================================================================

export function parseShotLibrary(content: string): ParsedShot[] {
  const shots: ParsedShot[] = [];
  const lines = content.split('\n');

  let currentSceneNum = 0;
  let currentShot: Partial<ParsedShot> | null = null;
  let inCodeBlock = false;
  let promptLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Scene header: # SCENE 1: OPENING or ## SCENE 1 or similar
    const sceneMatch = trimmed.match(/^#{1,2}\s*(?:SCENE\s*)?(\d+)[:\s]/i);
    if (sceneMatch) {
      currentSceneNum = parseInt(sceneMatch[1], 10);
      continue;
    }

    // AMERICANA format: ## 1.1 — MANHATTAN TOWNHOUSE (Wide Establishing)
    // Also handles: ## 1.1 - Description (Framing)
    const americanaMatch = trimmed.match(/^##\s*(\d+)\.(\d+)\s*[—–-]\s*(.+)$/);
    if (americanaMatch) {
      // Save previous shot
      if (currentShot?.code) {
        if (promptLines.length > 0) {
          currentShot.prompt = promptLines.join(' ').trim();
        }
        shots.push(finalizeShot(currentShot));
      }

      const sceneNum = parseInt(americanaMatch[1], 10);
      const shotNum = parseInt(americanaMatch[2], 10);
      const description = americanaMatch[3].trim();

      // Extract framing from parentheses if present
      const framingMatch = description.match(/\(([^)]+)\)\s*$/);
      let framing = 'MEDIUM';
      let descText = description;
      if (framingMatch) {
        framing = normalizeFraming(framingMatch[1]);
        descText = description.replace(/\s*\([^)]+\)\s*$/, '').trim();
      }

      // Generate code in SC format
      const code = `SC${String(sceneNum).padStart(2, '0')}-${String(shotNum).padStart(3, '0')}`;

      currentShot = {
        id: uuid(),
        code,
        sceneNumber: sceneNum,
        framing,
        description: descText,
        characters: [],
        duration: 3,
        prompt: '',
      };
      promptLines = [];
      inCodeBlock = false;
      continue;
    }

    // Legacy format: ### SC01-001 | EXTREME WIDE or **SC01-001** - Description
    const legacyMatch = trimmed.match(/^(?:#{1,4}\s*)?\*?\*?(SC\d{1,3}-\d{1,3}[a-z]?)\*?\*?\s*(?:\||[-–])\s*(.+)?$/i);
    if (legacyMatch) {
      // Save previous shot
      if (currentShot?.code) {
        if (promptLines.length > 0) {
          currentShot.prompt = promptLines.join(' ').trim();
        }
        shots.push(finalizeShot(currentShot));
      }

      const code = legacyMatch[1].toUpperCase();
      const sceneNum = parseInt(code.match(/SC(\d+)/)?.[1] || '0', 10) || currentSceneNum;

      currentShot = {
        id: uuid(),
        code,
        sceneNumber: sceneNum,
        framing: legacyMatch[2]?.trim() || 'MEDIUM',
        description: '',
        characters: [],
        duration: 3,
        prompt: '',
      };
      promptLines = [];
      inCodeBlock = false;
      continue;
    }

    if (!currentShot) continue;

    // Code block start (prompts are in code blocks in AMERICANA format)
    if (trimmed.startsWith('```') && !inCodeBlock) {
      inCodeBlock = true;
      promptLines = [];
      continue;
    }

    // Code block end
    if (trimmed === '```' && inCodeBlock) {
      inCodeBlock = false;
      // Don't clear promptLines - they'll be added to the shot
      continue;
    }

    // Inside code block - collect prompt lines
    if (inCodeBlock) {
      promptLines.push(trimmed);
      continue;
    }

    // Field: **Camera:** value, **Duration:** value, etc.
    // Note: colon is inside the bold markers in AMERICANA format
    const fieldMatch = trimmed.match(/^\*\*([^*]+?):\*\*\s*(.+)$/);
    if (fieldMatch) {
      const key = fieldMatch[1].toLowerCase().trim();
      const value = fieldMatch[2].trim();

      switch (key) {
        case 'description':
        case 'desc':
          currentShot.description = value;
          break;
        case 'framing':
        case 'shot type':
        case 'type':
          currentShot.framing = normalizeFraming(value);
          break;
        case 'camera':
        case 'movement':
        case 'camera movement':
          currentShot.cameraMovement = value;
          break;
        case 'duration':
        case 'time':
          currentShot.duration = parseDuration(value);
          break;
        case 'characters':
        case 'character':
        case 'subject':
          currentShot.characters = parseList(value);
          break;
        case 'action':
          currentShot.action = value;
          break;
        case 'vfx':
        case 'effects':
        case 'visual effects':
          currentShot.vfx = value;
          break;
        case 'audio':
        case 'sound':
          // Store audio notes in action if not already set
          if (!currentShot.action) {
            currentShot.action = `Audio: ${value}`;
          }
          break;
        case 'note':
        case 'notes':
          // Append notes to description
          if (currentShot.description) {
            currentShot.description += ` (${value})`;
          }
          break;
        case 'prompt':
        case 'ai prompt':
          currentShot.prompt = value;
          break;
      }
      continue;
    }

    // Blockquote prompt content (legacy format)
    if (trimmed.startsWith('>')) {
      promptLines.push(trimmed.replace(/^>\s*/, ''));
      continue;
    }
  }

  // Don't forget last shot
  if (currentShot?.code) {
    if (promptLines.length > 0) {
      currentShot.prompt = promptLines.join(' ').trim();
    }
    shots.push(finalizeShot(currentShot));
  }

  return shots;
}

function finalizeShot(data: Partial<ParsedShot>): ParsedShot {
  // Build prompt from description if not provided
  let prompt = data.prompt || '';
  if (!prompt && data.description) {
    prompt = `${data.framing || 'Medium'} shot. ${data.description}`;
    if (data.cameraMovement) prompt += ` Camera: ${data.cameraMovement}.`;
  }
  
  return {
    id: data.id || uuid(),
    code: data.code || 'SC00-000',
    sceneNumber: data.sceneNumber || 0,
    framing: data.framing || 'MEDIUM',
    description: data.description || '',
    action: data.action,
    characters: data.characters || [],
    duration: data.duration || 3,
    cameraMovement: data.cameraMovement,
    prompt,
    vfx: data.vfx,
  };
}

function normalizeFraming(value: string): string {
  const map: Record<string, string> = {
    'ews': 'EXTREME WIDE',
    'extreme wide': 'EXTREME WIDE',
    'ws': 'WIDE',
    'wide': 'WIDE',
    'full': 'FULL',
    'mws': 'MEDIUM WIDE',
    'ms': 'MEDIUM',
    'medium': 'MEDIUM',
    'mcu': 'MEDIUM CLOSE-UP',
    'cu': 'CLOSE-UP',
    'close': 'CLOSE-UP',
    'ecu': 'EXTREME CLOSE-UP',
    'insert': 'INSERT',
    'ots': 'OVER-THE-SHOULDER',
    'pov': 'POV',
    'two-shot': 'TWO-SHOT',
  };
  return map[value.toLowerCase()] || value.toUpperCase();
}

function parseDuration(value: string | number): number {
  if (typeof value === 'number') return value;
  const match = value.match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 3;
}

function parseList(value: string): string[] {
  return value.split(/[,;]|\band\b/i).map(s => s.trim()).filter(Boolean);
}

// =============================================================================
// CHARACTER BIBLE PARSER
// =============================================================================

export function parseCharacterBible(content: string): ParsedCharacter[] {
  const characters: ParsedCharacter[] = [];
  const lines = content.split('\n');

  let currentChar: Partial<ParsedCharacter> | null = null;
  let currentSection = '';
  let sectionContent: string[] = [];
  let inCodeBlock = false;
  let codeBlockContent: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Code block start
    if (trimmed.startsWith('```') && !inCodeBlock) {
      inCodeBlock = true;
      codeBlockContent = [];
      continue;
    }

    // Code block end
    if (trimmed === '```' && inCodeBlock) {
      inCodeBlock = false;
      // Apply code block content based on current section
      if (currentChar && codeBlockContent.length > 0) {
        const prompt = codeBlockContent.join(' ').trim();
        const sectionLower = currentSection.toLowerCase();
        if (sectionLower.includes('seed prompt') || sectionLower.includes('midjourney') || sectionLower.includes('dall-e')) {
          currentChar.promptAnchors = { ...currentChar.promptAnchors, seedPrompt: prompt };
        } else if (sectionLower.includes('character reference') || sectionLower.includes('reference prompt')) {
          currentChar.promptAnchors = { ...currentChar.promptAnchors, referencePrompt: prompt };
        } else if (sectionLower.includes('negative')) {
          currentChar.promptAnchors = { ...currentChar.promptAnchors, negativePrompt: prompt };
        }
      }
      continue;
    }

    // Inside code block
    if (inCodeBlock) {
      codeBlockContent.push(trimmed);
      continue;
    }

    // Character header - must be ## level and look like a name
    const charMatch = trimmed.match(/^##\s+([A-Z][A-Z\s'".-]+)$/);
    if (charMatch) {
      const potentialName = charMatch[1].trim();
      // Skip section headers that aren't character names
      const skipPatterns = ['overview', 'introduction', 'principal', 'supporting', 'character consistency', 'character interaction'];
      if (!skipPatterns.some(p => potentialName.toLowerCase().includes(p))) {
        // Save previous character
        if (currentChar?.name) {
          applySection(currentChar, currentSection, sectionContent);
          characters.push(finalizeCharacter(currentChar));
        }

        currentChar = {
          id: uuid(),
          name: potentialName.toUpperCase(),
          role: 'supporting',
          description: '',
          voiceSettings: { stability: 0.5, similarity: 0.75, style: 0.5 },
          promptAnchors: {},
          dialogueCount: 0,
        };
        currentSection = '';
        sectionContent = [];
        continue;
      }
    }

    if (!currentChar) continue;

    // Section header: ### Section Name or **Section Name**
    const sectionMatch = trimmed.match(/^(?:#{3,4}\s+|\*\*)([^*#]+?)(?:\*\*)?(?:\s*\([^)]+\))?:?\s*$/);
    if (sectionMatch) {
      applySection(currentChar, currentSection, sectionContent);
      currentSection = sectionMatch[1].toLowerCase().trim();
      sectionContent = [];
      continue;
    }

    // Property line: - **Key:** value or **Key:** value (colon can be inside or outside bold)
    const propMatch = trimmed.match(/^[-*]?\s*\*\*([^*]+?)(?::\*\*|\*\*:)\s*(.+)$/);
    if (propMatch) {
      applyCharacterProperty(currentChar, propMatch[1], propMatch[2]);
      continue;
    }

    // Simple property: Key: value
    const simpleMatch = trimmed.match(/^([A-Za-z\s]+):\s+(.+)$/);
    if (simpleMatch && !trimmed.startsWith('#')) {
      applyCharacterProperty(currentChar, simpleMatch[1], simpleMatch[2]);
      continue;
    }

    // Table row (expression variants): | Emotion | Description |
    const tableMatch = trimmed.match(/^\|\s*\*\*([^|*]+)\*\*\s*\|\s*([^|]+)\s*\|/);
    if (tableMatch) {
      // Store expression variants in promptAnchors
      const emotion = tableMatch[1].trim().toLowerCase();
      const desc = tableMatch[2].trim();
      if (!currentChar.promptAnchors!.expressions) {
        currentChar.promptAnchors!.expressions = '';
      }
      currentChar.promptAnchors!.expressions += `${emotion}: ${desc}; `;
      continue;
    }

    // Content for current section
    if (trimmed && !trimmed.startsWith('|') && !trimmed.startsWith('#')) {
      sectionContent.push(trimmed.replace(/^[-*]\s*/, ''));
    }
  }

  // Don't forget last character
  if (currentChar?.name) {
    applySection(currentChar, currentSection, sectionContent);
    characters.push(finalizeCharacter(currentChar));
  }

  return characters;
}

function applyCharacterProperty(char: Partial<ParsedCharacter>, key: string, value: string): void {
  const k = key.toLowerCase().trim();
  
  switch (k) {
    case 'name':
      char.name = value.toUpperCase();
      break;
    case 'role':
    case 'type':
      char.role = normalizeRole(value);
      break;
    case 'age':
      char.age = value;
      break;
    case 'gender':
      char.gender = value;
      break;
    case 'description':
    case 'physical':
    case 'physical description':
    case 'appearance':
      char.physicalDescription = value;
      break;
    case 'personality':
      char.personality = value;
      break;
    case 'voice':
    case 'voice description':
      char.voiceDescription = value;
      break;
    case 'voice id':
    case 'voiceid':
      char.voiceId = value;
      break;
    case 'face':
    case 'facial features':
      char.promptAnchors = { ...char.promptAnchors, face: value };
      break;
    case 'hair':
    case 'hairstyle':
      char.promptAnchors = { ...char.promptAnchors, hair: value };
      break;
    case 'build':
    case 'body':
      char.promptAnchors = { ...char.promptAnchors, build: value };
      break;
    case 'clothing':
    case 'wardrobe':
    case 'costume':
      char.promptAnchors = { ...char.promptAnchors, clothing: value };
      break;
    case 'distinctive':
    case 'distinctive features':
      char.promptAnchors = { ...char.promptAnchors, distinctive: value };
      break;
  }
}

function applySection(char: Partial<ParsedCharacter>, section: string, content: string[]): void {
  if (!section || content.length === 0) return;
  
  const text = content.join(' ');
  
  switch (section) {
    case 'description':
    case 'physical':
    case 'physical description':
    case 'appearance':
      char.physicalDescription = text;
      break;
    case 'personality':
    case 'personality traits':
      char.personality = text;
      break;
    case 'voice':
    case 'voice description':
      char.voiceDescription = text;
      break;
    case 'visual anchors':
    case 'ai anchors':
    case 'prompt anchors':
      // Parse individual anchor lines
      for (const line of content) {
        const match = line.match(/([^:]+):\s*(.+)/);
        if (match) {
          applyCharacterProperty(char, match[1], match[2]);
        }
      }
      break;
  }
}

function normalizeRole(value: string): ParsedCharacter['role'] {
  const v = value.toLowerCase();
  if (v.includes('lead') || v.includes('main') || v.includes('protagonist')) return 'lead';
  if (v.includes('support')) return 'supporting';
  if (v.includes('minor')) return 'minor';
  if (v.includes('extra') || v.includes('background')) return 'extra';
  return 'supporting';
}

function finalizeCharacter(data: Partial<ParsedCharacter>): ParsedCharacter {
  // Use seed prompt as primary description if available, otherwise build from parts
  let description = data.description || '';

  // If we have a seed prompt, use it as the main description for AI generation
  const seedPrompt = data.promptAnchors?.seedPrompt;
  if (seedPrompt) {
    description = seedPrompt;
  } else if (!description) {
    const parts = [];
    if (data.age) parts.push(data.age);
    if (data.gender) parts.push(data.gender);
    if (data.physicalDescription) parts.push(data.physicalDescription);
    description = parts.join(', ');
  }

  return {
    id: data.id || uuid(),
    name: data.name || 'UNNAMED',
    role: data.role || 'supporting',
    description,
    age: data.age,
    gender: data.gender,
    physicalDescription: data.physicalDescription,
    personality: data.personality,
    voiceDescription: data.voiceDescription,
    voiceId: data.voiceId,
    voiceSettings: data.voiceSettings || { stability: 0.5, similarity: 0.75, style: 0.5 },
    promptAnchors: data.promptAnchors || {},
    dialogueCount: data.dialogueCount || 0,
  };
}

// =============================================================================
// MUSIC SUITE PARSER
// =============================================================================

export function parseMusicSuite(content: string): ParsedMusicCue[] {
  const cues: ParsedMusicCue[] = [];
  const lines = content.split('\n');

  let currentCue: Partial<ParsedMusicCue> | null = null;
  let promptLines: string[] = [];
  let inCodeBlock = false;
  let cueCounter = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // AMERICANA format: ### SUNO PROMPT — Main Theme "The Bridge" (Full Version)
    const sunoMatch = trimmed.match(/^###\s*(?:SUNO|UDIO)?\s*PROMPT\s*[—–-]\s*(.+)$/i);
    if (sunoMatch) {
      // Save previous cue
      if (currentCue?.code) {
        currentCue.prompt = promptLines.join(' ').trim() || buildMusicPrompt(currentCue);
        cues.push(finalizeMusicCue(currentCue));
      }

      cueCounter++;
      const titleFull = sunoMatch[1].trim();
      // Extract variation from parentheses if present
      const varMatch = titleFull.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const title = varMatch ? `${varMatch[1]} - ${varMatch[2]}` : titleFull;

      currentCue = {
        id: uuid(),
        code: `M${String(cueCounter).padStart(2, '0')}`,
        title: title.replace(/["']/g, ''),
        description: '',
        mood: [],
        duration: 120,
        sceneNumbers: [],
        prompt: '',
        instrumental: true,
      };
      promptLines = [];
      inCodeBlock = false;
      continue;
    }

    // AMERICANA format: ### CUE 3.1.1 — Bamboo Room Swing (Up-tempo)
    const cueNumMatch = trimmed.match(/^###\s*CUE\s*(\d+(?:\.\d+)*)\s*[—–-]\s*(.+)$/i);
    if (cueNumMatch) {
      // Save previous cue
      if (currentCue?.code) {
        currentCue.prompt = promptLines.join(' ').trim() || buildMusicPrompt(currentCue);
        cues.push(finalizeMusicCue(currentCue));
      }

      const cueNum = cueNumMatch[1].replace(/\./g, '-');
      const titleFull = cueNumMatch[2].trim();
      const varMatch = titleFull.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const title = varMatch ? `${varMatch[1]} - ${varMatch[2]}` : titleFull;

      currentCue = {
        id: uuid(),
        code: `CUE-${cueNum}`,
        title: title,
        description: '',
        mood: [],
        duration: 120,
        sceneNumbers: [],
        prompt: '',
        instrumental: true,
      };
      promptLines = [];
      inCodeBlock = false;
      continue;
    }

    // Legacy format: ## M01 - Title or ### M01: Title
    const legacyMatch = trimmed.match(/^#{1,4}\s*(M\d{1,3})[\s:–-]+(.+)$/i);
    if (legacyMatch) {
      // Save previous cue
      if (currentCue?.code) {
        currentCue.prompt = promptLines.join(' ').trim() || buildMusicPrompt(currentCue);
        cues.push(finalizeMusicCue(currentCue));
      }

      currentCue = {
        id: uuid(),
        code: legacyMatch[1].toUpperCase(),
        title: legacyMatch[2].trim(),
        description: '',
        mood: [],
        duration: 120,
        sceneNumbers: [],
        prompt: '',
        instrumental: true,
      };
      promptLines = [];
      inCodeBlock = false;
      continue;
    }

    if (!currentCue) continue;

    // Code block start
    if (trimmed.startsWith('```') && !inCodeBlock) {
      inCodeBlock = true;
      promptLines = [];
      continue;
    }

    // Code block end
    if (trimmed === '```' && inCodeBlock) {
      inCodeBlock = false;
      continue;
    }

    // Inside code block - parse prompt fields and content
    if (inCodeBlock) {
      // Parse Style:, Tempo:, Key: lines within code blocks
      const codeFieldMatch = trimmed.match(/^(Style|Tempo|Key|Tags):\s*(.+)$/i);
      if (codeFieldMatch) {
        const fieldKey = codeFieldMatch[1].toLowerCase();
        const fieldVal = codeFieldMatch[2].trim();
        switch (fieldKey) {
          case 'style':
            currentCue.style = fieldVal;
            break;
          case 'tempo':
            currentCue.tempo = fieldVal;
            break;
          case 'tags':
            // Extract mood from tags
            currentCue.mood = parseList(fieldVal);
            break;
        }
      }
      // Add all lines to prompt
      promptLines.push(trimmed);
      continue;
    }

    // Field parsing outside code block: **Duration:** 3:15 (colon can be inside or outside bold)
    const fieldMatch = trimmed.match(/^\*\*([^*]+?)(?::\*\*|\*\*:)\s*(.+)$/);
    if (fieldMatch) {
      const key = fieldMatch[1].toLowerCase().trim();
      const value = fieldMatch[2].trim();

      switch (key) {
        case 'description':
        case 'desc':
        case 'musical description':
          currentCue.description = value;
          break;
        case 'mood':
        case 'moods':
        case 'emotion':
          currentCue.mood = parseList(value);
          break;
        case 'duration':
        case 'length':
          currentCue.duration = parseMusicDuration(value);
          break;
        case 'usage':
        case 'scene':
        case 'scenes':
          // Extract scene numbers from usage if present, otherwise store as description
          const sceneNums = value.match(/\d+/g);
          if (sceneNums) {
            currentCue.sceneNumbers = sceneNums.map(Number);
          }
          if (!currentCue.description) {
            currentCue.description = value;
          }
          break;
        case 'tempo':
          currentCue.tempo = value;
          break;
        case 'style':
        case 'genre':
          currentCue.style = value;
          break;
        case 'instrumental':
          currentCue.instrumental = !value.toLowerCase().includes('vocal');
          break;
        case 'prompt':
        case 'ai prompt':
        case 'suno prompt':
          promptLines.push(value);
          break;
      }
      continue;
    }

    // Blockquote prompt content
    if (trimmed.startsWith('>')) {
      promptLines.push(trimmed.replace(/^>\s*/, ''));
    }
  }

  // Don't forget last cue
  if (currentCue?.code) {
    currentCue.prompt = promptLines.join(' ').trim() || buildMusicPrompt(currentCue);
    cues.push(finalizeMusicCue(currentCue));
  }

  return cues;
}

function parseMusicDuration(value: string): number {
  // "2:30" or "2m30s" or "150s" or "2.5 min"
  const minSecMatch = value.match(/(\d+)[m:](\d+)/);
  if (minSecMatch) {
    return parseInt(minSecMatch[1], 10) * 60 + parseInt(minSecMatch[2], 10);
  }
  
  const minMatch = value.match(/(\d+(?:\.\d+)?)\s*m/i);
  if (minMatch) {
    return parseFloat(minMatch[1]) * 60;
  }
  
  const secMatch = value.match(/(\d+)\s*s/i);
  if (secMatch) {
    return parseInt(secMatch[1], 10);
  }
  
  const num = parseFloat(value);
  return isNaN(num) ? 120 : (num > 10 ? num : num * 60); // Assume minutes if small number
}

function buildMusicPrompt(cue: Partial<ParsedMusicCue>): string {
  const parts = [];
  if (cue.style) parts.push(cue.style);
  if (cue.description) parts.push(cue.description);
  if (cue.mood?.length) parts.push(`mood: ${cue.mood.join(', ')}`);
  if (cue.tempo) parts.push(`tempo: ${cue.tempo}`);
  if (cue.instrumental) parts.push('instrumental, no vocals');
  return parts.join(', ');
}

function finalizeMusicCue(data: Partial<ParsedMusicCue>): ParsedMusicCue {
  return {
    id: data.id || uuid(),
    code: data.code || 'M00',
    title: data.title || 'Untitled',
    description: data.description || '',
    mood: data.mood || [],
    duration: data.duration || 120,
    sceneNumbers: data.sceneNumbers || [],
    prompt: data.prompt || '',
    instrumental: data.instrumental !== false,
    tempo: data.tempo,
    style: data.style,
  };
}

// =============================================================================
// AUDIO GUIDE PARSER (for SFX)
// =============================================================================

export function parseAudioGuide(content: string): { sfx: ParsedSFXCue[]; voiceNotes: Record<string, string> } {
  const sfx: ParsedSFXCue[] = [];
  const voiceNotes: Record<string, string> = {};
  const lines = content.split('\n');
  
  let inSFXSection = false;
  let inVoiceSection = false;
  let currentSFX: Partial<ParsedSFXCue> | null = null;
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // Section headers
    if (trimmed.toLowerCase().includes('sound effect') || trimmed.toLowerCase().includes('sfx')) {
      inSFXSection = true;
      inVoiceSection = false;
      continue;
    }
    if (trimmed.toLowerCase().includes('voice') || trimmed.toLowerCase().includes('dialogue')) {
      inSFXSection = false;
      inVoiceSection = true;
      continue;
    }
    
    // SFX entry
    if (inSFXSection) {
      const sfxMatch = trimmed.match(/^[-*]?\s*\*?\*?([^:*]+)\*?\*?[:\s]+(.+)$/);
      if (sfxMatch && !trimmed.startsWith('#')) {
        sfx.push({
          id: uuid(),
          name: sfxMatch[1].trim(),
          description: sfxMatch[2].trim(),
          prompt: sfxMatch[2].trim(),
        });
      }
    }
    
    // Voice notes (character: description)
    if (inVoiceSection) {
      const voiceMatch = trimmed.match(/^[-*]?\s*\*?\*?([A-Z][A-Z\s]+)\*?\*?[:\s]+(.+)$/);
      if (voiceMatch) {
        voiceNotes[voiceMatch[1].trim()] = voiceMatch[2].trim();
      }
    }
  }
  
  return { sfx, voiceNotes };
}

// =============================================================================
// STYLE GUIDE PARSER
// =============================================================================

export function parseStyleGuide(content: string): StyleGuide {
  const style: Partial<StyleGuide> = {
    globalPromptSuffix: '',
  };
  
  const lines = content.split('\n');
  let promptLines: string[] = [];
  let inPromptSection = false;
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // Check for prompt section
    if (trimmed.toLowerCase().includes('global prompt') || trimmed.toLowerCase().includes('ai suffix')) {
      inPromptSection = true;
      continue;
    }
    
    if (inPromptSection && trimmed && !trimmed.startsWith('#')) {
      promptLines.push(trimmed.replace(/^[-*>]\s*/, ''));
      continue;
    }
    
    // Property lines (colon can be inside or outside bold)
    const propMatch = trimmed.match(/^[-*]?\s*\*\*([^*]+?)(?::\*\*|\*\*:)\s*(.+)$/);
    if (propMatch) {
      const key = propMatch[1].toLowerCase();
      const value = propMatch[2];
      
      if (key.includes('era') || key.includes('period')) style.era = value;
      else if (key.includes('film stock')) style.filmStock = value;
      else if (key.includes('aspect')) style.aspectRatio = value;
      else if (key.includes('lighting')) style.lighting = value;
      else if (key.includes('grain')) style.grain = value;
      else if (key.includes('color') || key.includes('palette')) {
        style.colorPalette = parseList(value);
      }
    }
  }
  
  // Build global suffix if not explicitly provided
  if (promptLines.length > 0) {
    style.globalPromptSuffix = promptLines.join(', ');
  } else {
    const parts = ['cinematic'];
    if (style.era) parts.push(style.era);
    if (style.filmStock) parts.push(style.filmStock);
    if (style.aspectRatio) parts.push(style.aspectRatio);
    if (style.grain) parts.push(`${style.grain} film grain`);
    style.globalPromptSuffix = parts.join(', ');
  }
  
  return style as StyleGuide;
}

// =============================================================================
// DIALOGUE SCRIPT PARSER
// =============================================================================

export interface ParsedDialogueScript {
  totalLines: number;
  scenes: {
    number: number;
    title: string;
    location?: string;
    time?: string;
    dialogueLines: DialogueLine[];
  }[];
}

export function parseDialogueScript(content: string): ParsedDialogueScript {
  const lines = content.split('\n');
  const scenes: ParsedDialogueScript['scenes'] = [];

  let currentScene: ParsedDialogueScript['scenes'][0] | null = null;
  let currentCharacter: string | null = null;
  let currentParenthetical: string | null = null;
  let lineNumber = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Scene header: ### SCENE 1: TITLE or ### SCENE 1 — TITLE
    const sceneMatch = trimmed.match(/^###\s*SCENE\s*(\d+)[:\s—–-]+(.+)$/i);
    if (sceneMatch) {
      if (currentScene) {
        scenes.push(currentScene);
      }

      const sceneNum = parseInt(sceneMatch[1], 10);
      const title = sceneMatch[2].trim();

      currentScene = {
        number: sceneNum,
        title,
        dialogueLines: [],
      };
      currentCharacter = null;
      continue;
    }

    // Location/time line: *Location: ... | Time: ...*
    const locationMatch = trimmed.match(/^\*Location:\s*([^|]+)(?:\|\s*Time:\s*(.+))?\*$/i);
    if (locationMatch && currentScene) {
      currentScene.location = locationMatch[1].trim();
      if (locationMatch[2]) {
        currentScene.time = locationMatch[2].trim();
      }
      continue;
    }

    if (!currentScene) continue;

    // Character name: **CHARACTER** or **CHARACTER** *(O.S.)*
    const charMatch = trimmed.match(/^\*\*([A-Z][A-Z\s'.-]+)\*\*(?:\s*\*\(([^)]+)\)\*)?$/);
    if (charMatch) {
      currentCharacter = charMatch[1].trim();
      currentParenthetical = charMatch[2] || null;
      continue;
    }

    // Parenthetical on its own line: *(whispered)*
    const parenMatch = trimmed.match(/^\*\(([^)]+)\)\*$/);
    if (parenMatch && currentCharacter) {
      currentParenthetical = parenMatch[1];
      continue;
    }

    // Dialogue line: > dialogue text
    if (trimmed.startsWith('>') && currentCharacter) {
      lineNumber++;
      const dialogueText = trimmed.replace(/^>\s*/, '').trim();

      currentScene.dialogueLines.push({
        id: uuid(),
        character: currentCharacter,
        text: dialogueText,
        parenthetical: currentParenthetical || undefined,
        lineNumber,
      });

      currentParenthetical = null;
      continue;
    }

    // Reset character on empty line or divider
    if (!trimmed || trimmed === '---') {
      currentCharacter = null;
      currentParenthetical = null;
    }
  }

  // Don't forget last scene
  if (currentScene) {
    scenes.push(currentScene);
  }

  const totalLines = scenes.reduce((sum, s) => sum + s.dialogueLines.length, 0);

  return { totalLines, scenes };
}
