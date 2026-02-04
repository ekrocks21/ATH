// =============================================================================
// /api/projects/[id]/parse - Parse all uploaded documents
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import db from '@/lib/db';
import {
  parseScreenplay,
  parseShotLibrary,
  parseCharacterBible,
  parseMusicSuite,
  parseAudioGuide,
  parseStyleGuide,
  parseDialogueScript,
} from '@/lib/parsers';
import type {
  ParsedScreenplay,
  ParsedShot,
  ParsedCharacter,
  ParsedMusicCue,
  ParsedSFXCue,
  StyleGuide,
  ProjectStats,
  DialogueLine,
} from '@/lib/types';

// POST /api/projects/[id]/parse - Parse all uploaded files
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // Get project with files
    const project = await db.project.findUnique({
      where: { id: params.id },
      include: {
        uploadedFiles: true,
      },
    });
    
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }
    
    // Update status
    await db.project.update({
      where: { id: params.id },
      data: { status: 'PARSING' },
    });
    
    // Parsed data containers
    let screenplay: ParsedScreenplay | null = null;
    let shots: ParsedShot[] = [];
    let characters: ParsedCharacter[] = [];
    let musicCues: ParsedMusicCue[] = [];
    let sfxCues: ParsedSFXCue[] = [];
    let styleGuide: StyleGuide | null = null;
    const allDialogueLines: DialogueLine[] = [];

    const warnings: string[] = [];
    
    // Parse each file
    for (const file of project.uploadedFiles) {
      if (!file.content) continue;
      
      try {
        switch (file.type) {
          case 'SCREENPLAY':
            screenplay = parseScreenplay(file.content);
            break;
            
          case 'SHOT_LIBRARY':
            shots = [...shots, ...parseShotLibrary(file.content)];
            break;
            
          case 'CHARACTER_BIBLE':
            characters = [...characters, ...parseCharacterBible(file.content)];
            break;
            
          case 'MUSIC_SUITE':
            musicCues = [...musicCues, ...parseMusicSuite(file.content)];
            break;
            
          case 'AUDIO_GUIDE':
            const audioData = parseAudioGuide(file.content);
            sfxCues = [...sfxCues, ...audioData.sfx];
            // Apply voice notes to characters
            for (const [charName, voiceDesc] of Object.entries(audioData.voiceNotes)) {
              const char = characters.find(
                c => c.name.toUpperCase() === charName.toUpperCase()
              );
              if (char) {
                char.voiceDescription = voiceDesc;
              }
            }
            break;
            
          case 'STYLE_GUIDE':
            styleGuide = parseStyleGuide(file.content);
            break;

          case 'DIALOGUE_SCRIPT':
            const dialogueData = parseDialogueScript(file.content);
            // Add dialogue lines from the script
            for (const scene of dialogueData.scenes) {
              allDialogueLines.push(...scene.dialogueLines);
            }
            break;
        }
        
        // Mark file as parsed
        await db.uploadedFile.update({
          where: { id: file.id },
          data: { parsed: true },
        });
        
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        warnings.push(`Failed to parse ${file.originalName}: ${errorMessage}`);
        
        await db.uploadedFile.update({
          where: { id: file.id },
          data: { parsed: false, parseError: errorMessage },
        });
      }
    }
    
    // Extract characters from screenplay if no character bible
    if (screenplay && characters.length === 0) {
      characters = screenplay.characters.map((name, index) => ({
        id: `char_${index}`,
        name: name.toUpperCase(),
        role: 'supporting' as const,
        description: '',
        voiceSettings: { stability: 0.5, similarity: 0.75, style: 0.5 },
        promptAnchors: {},
        dialogueCount: 0,
      }));
    }
    
    // Count dialogue per character
    if (screenplay) {
      for (const scene of screenplay.scenes) {
        for (const line of scene.dialogueLines) {
          const char = characters.find(
            c => c.name.toUpperCase() === line.character.toUpperCase()
          );
          if (char) {
            char.dialogueCount++;
          }
        }
      }
    }
    
    // Add dialogue lines from screenplay (if any)
    if (screenplay) {
      for (const scene of screenplay.scenes) {
        allDialogueLines.push(...scene.dialogueLines);
      }
    }
    
    // Calculate scenes from screenplay OR from unique scene numbers in shots
    let sceneCount = screenplay?.scenes.length || 0;
    if (sceneCount === 0 && shots.length > 0) {
      // Derive scene count from unique scene numbers in shots
      const uniqueScenes = new Set(shots.map(s => s.sceneNumber));
      sceneCount = uniqueScenes.size;
    }

    // Calculate stats
    const stats: ProjectStats = {
      scenes: sceneCount,
      shots: shots.length,
      characters: characters.length,
      dialogueLines: allDialogueLines.length,
      musicCues: musicCues.length,
      sfxCues: sfxCues.length,
    };
    
    // Save parsed data to project
    await db.project.update({
      where: { id: params.id },
      data: {
        status: 'REVIEWING',
        screenplay: screenplay ? JSON.parse(JSON.stringify(screenplay)) : null,
        shots: JSON.parse(JSON.stringify(shots)),
        characters: JSON.parse(JSON.stringify(characters)),
        musicCues: JSON.parse(JSON.stringify(musicCues)),
        sfxCues: JSON.parse(JSON.stringify(sfxCues)),
        styleGuide: styleGuide ? JSON.parse(JSON.stringify(styleGuide)) : null,
        stats: JSON.parse(JSON.stringify(stats)),
      },
    });
    
    return NextResponse.json({
      success: true,
      data: {
        stats,
        warnings,
        screenplay: screenplay ? {
          title: screenplay.title,
          scenes: screenplay.scenes.length,
          characters: screenplay.characters.length,
        } : null,
        shots: shots.length,
        characters: characters.map(c => ({
          name: c.name,
          role: c.role,
          dialogueCount: c.dialogueCount,
        })),
        musicCues: musicCues.length,
        sfxCues: sfxCues.length,
        hasStyleGuide: !!styleGuide,
      },
    });
  } catch (error) {
    console.error('Error parsing files:', error);
    
    await db.project.update({
      where: { id: params.id },
      data: { status: 'FAILED' },
    });
    
    return NextResponse.json(
      { success: false, error: 'Failed to parse files' },
      { status: 500 }
    );
  }
}
