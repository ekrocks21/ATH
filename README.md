# StudioAI MVP

**Transform production documents into ready-to-edit media assets.**

StudioAI is an artifact-to-assets generator that takes your pre-production documents (screenplay, shot library, character bible, music suite) and automatically generates all the media assets you need for your video project, organized for immediate import into professional editing software.

## Features

### Core
- **Document Parsing** - Automatically parse screenplays, shot libraries, character bibles, music suites
- **AI Generation** - Generate images (DALL-E), voice (ElevenLabs), music (Stability Audio), video (Runway)
- **NLE Export** - Premiere Pro XML, Final Cut Pro XML, EDL formats
- **ZIP Packaging** - Organized folder structure ready for editing

### v0.2.0 New Features
- **Asset Preview** - Thumbnails and previews for all generated assets
- **Selective Regeneration** - Regenerate specific assets with custom prompts
- **Rate Limiting** - Smart rate limiting with exponential backoff
- **Retry Logic** - Automatic retries for failed API calls
- **Credit System** - Purchase credits via Stripe
- **Music Generation** - Full Stability Audio integration
- **Video Generation** - Runway Gen-3 Turbo integration

### v0.3.0 Preview Mode 🆕
- **Test Before Committing** - Generate a small sample (~$0.50) before full generation (~$40)
- **Smart Sample Selection** - Automatically picks lead characters, diverse shots, sample dialogue
- **Edit & Regenerate** - Tweak prompts on individual assets and regenerate
- **Prompt Transfer** - Approved prompt changes apply to full generation

## What It Does

```
📄 Upload Documents → 🔍 Preview Sample → ✏️ Tweak Prompts → 🤖 Generate All → 📦 Download ZIP
```

## Preview Mode

Preview Mode lets you test a small representative sample before committing to full generation:

1. **Click "Preview First"** on the review screen
2. **Review auto-selected samples:**
   - 2 lead characters
   - 5 diverse shots (different framings)
   - 3 dialogue lines (short/medium/long)
   - 1 music cue (main theme)
3. **Edit prompts** - Click any asset to adjust its prompt
4. **Regenerate** - Create new versions with updated prompts
5. **Approve** - When happy, generate the full project

**Preview cost: ~$0.50** vs **Full generation: ~$40** for a typical 15-minute short

1. **Upload** your production documents (screenplay, shot library, character bible, music cues)
2. **Parse** documents to extract scenes, characters, shots, dialogue, and music requirements
3. **Generate** all assets using AI:
   - Character portraits (3 variations each)
   - Shot images (storyboard frames)
   - Dialogue voice-over (per character voices)
   - Music cues (instrumental tracks)
   - Sound effects
4. **Package** into organized folder structure with NLE import files
5. **Download** ZIP ready for Premiere Pro, Final Cut Pro, or DaVinci Resolve

## Output Structure

```
AMERICANA_Assets/
├── _manifest.json              # Project metadata and asset index
├── _import/
│   ├── AMERICANA_premiere.xml  # Premiere Pro import
│   ├── AMERICANA.fcpxml        # Final Cut Pro import
│   └── AMERICANA.edl           # Universal edit decision list
├── characters/
│   ├── ELEANOR/
│   │   ├── ELEANOR_v0.png
│   │   ├── ELEANOR_v1.png
│   │   └── ELEANOR_v2.png
│   └── ...
├── scenes/
│   ├── SC01_INT_FARMHOUSE/
│   │   ├── shots/
│   │   │   ├── SC01-001_v0.png
│   │   │   ├── SC01-002_v0.png
│   │   │   └── ...
│   │   └── dialogue/
│   │       ├── SC01_ELEANOR_001.mp3
│   │       └── ...
│   └── ...
├── music/
│   ├── M01_main_theme.mp3
│   └── ...
└── sfx/
    ├── wind_howling.mp3
    └── ...
```

## Installation

### Prerequisites

- Node.js 18+
- PostgreSQL database
- S3-compatible storage (AWS S3, Cloudflare R2, MinIO)

### Setup

```bash
# Clone and install
cd studioai
npm install

# Setup database
npx prisma db push

# Configure environment
cp .env.example .env
# Edit .env with your API keys

# Run development server
npm run dev
```

## Environment Variables

```env
# Database
DATABASE_URL="postgresql://user:pass@localhost:5432/studioai"

# AI Providers
OPENAI_API_KEY="sk-..."           # For DALL-E image generation
ELEVENLABS_API_KEY="..."          # For voice and SFX generation
STABILITY_API_KEY="..."           # Optional: for music generation
RUNWAY_API_KEY="..."              # Optional: for video generation

# Storage (S3-compatible)
AWS_ACCESS_KEY_ID="..."
AWS_SECRET_ACCESS_KEY="..."
AWS_REGION="us-east-1"
S3_BUCKET="studioai-assets"
S3_ENDPOINT=""                    # Optional: for R2/MinIO
CDN_URL=""                        # Optional: CDN distribution URL
```

## Supported Document Formats

### Screenplay
- **Fountain** (.fountain) - Industry standard plaintext format
- **Final Draft** (.fdx) - Final Draft XML
- **Markdown** with scene headings and dialogue blocks

### Shot Library
- **Markdown** with shot codes (SC01-001) and properties
- **JSON** array of shot objects
- **CSV** with header row

### Character Bible
- **Markdown** with character profiles
- **JSON** array of character objects

### Music Suite
- **Markdown** with cue codes (M01) and properties
- **JSON** array of cue objects

## Document Examples

### Screenplay (Markdown)
```markdown
## Scene 1: INT. FARMHOUSE - DAY

The dust-covered kitchen. ELEANOR (35) stands at the window.

**ELEANOR**
(weary)
Another day of nothing.

She turns to THOMAS (40), who sits at the table.

**THOMAS**
We'll get through this. We always do.
```

### Shot Library (Markdown)
```markdown
## SC01-001
**Framing:** EXTREME WIDE
**Duration:** 5s
**Characters:** None
**Camera:** STATIC
**Prompt:** Vast dust bowl landscape at dawn, abandoned farmhouse silhouette...

## SC01-002
**Framing:** MEDIUM
**Duration:** 3s
**Characters:** ELEANOR
**Camera:** PUSH IN
**Prompt:** Eleanor at window, dust particles in morning light...
```

### Character Bible (Markdown)
```markdown
# ELEANOR WINTERS

## Role
Lead protagonist

## Physical Description
35 years old, weathered but determined. Lean build from farm work.

## Visual Anchors
- **Face:** Angular features, high cheekbones, sun-weathered skin
- **Hair:** Dark brown, usually tied back, streaks of gray
- **Build:** Lean, wiry, strong hands
- **Clothing:** Faded cotton dress, worn apron
- **Distinctive:** Small scar above right eyebrow

## Voice
Strong, clear alto. Midwestern accent. Speaks sparingly.
```

### Music Suite (Markdown)
```markdown
# M01 - Main Theme

**Type:** Theme
**Mood:** Melancholy, hopeful, expansive
**Duration:** 180s
**Tempo:** Slow (60 BPM)
**Instrumentation:** Solo piano, strings, subtle harmonica

**Prompt:** Melancholy americana piano theme, sparse strings...
```

## API Endpoints

### Project Management
```
POST   /api/projects              Create new project
GET    /api/projects/:id          Get project details
DELETE /api/projects/:id          Delete project
```

### Upload & Parse
```
POST   /api/projects/:id/upload   Upload document
POST   /api/projects/:id/parse    Parse all uploaded documents
```

### Generation
```
POST   /api/projects/:id/generate Start asset generation
GET    /api/projects/:id/progress Get generation progress (SSE)
```

### Assets
```
GET    /api/projects/:id/assets   Get all assets with thumbnails
PATCH  /api/projects/:id/assets   Update asset selection
DELETE /api/projects/:id/assets   Delete assets
```

### Regeneration
```
GET    /api/projects/:id/regenerate?assetId=xxx  Get asset prompt
POST   /api/projects/:id/regenerate              Regenerate asset(s)
PUT    /api/projects/:id/regenerate              Save custom prompt
```

### Download
```
GET    /api/projects/:id/download Get download URL for ZIP
```

### Billing
```
GET    /api/billing/checkout      Get credit pack options
POST   /api/billing/checkout      Create Stripe checkout session
POST   /api/billing/webhook       Stripe webhook handler
```

## AI Providers

| Asset Type | Provider | Notes |
|------------|----------|-------|
| Character portraits | DALL-E 3 | 1024x1024, 3 variations per character |
| Shot images | DALL-E 3 | 1792x1024, cinematic aspect ratio |
| Dialogue | ElevenLabs | Multilingual v2, per-character voices |
| Sound effects | ElevenLabs | Sound generation API |
| Music | Stability Audio | Or pre-generated royalty-free |
| Video | Runway Gen-3 | Optional, requires enterprise access |

## Cost Estimates

| Asset | Cost | Notes |
|-------|------|-------|
| Image | $0.04 | Per DALL-E generation |
| Voice | $0.00003/char | ElevenLabs per character |
| SFX | $0.05 | Per sound effect |
| Music | $0.10/min | Per minute of music |
| Video | $0.05/sec | Runway, if enabled |

**Example: 15-minute short film**
- 12 characters × 3 portraits = 36 images = $1.44
- 487 shots × 1 variation = 487 images = $19.48
- ~500 dialogue lines × 50 chars = $0.75
- 67 music cues × 2 min avg = $13.40
- 30 SFX = $1.50

**Total: ~$36.57** (without video generation)

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Frontend                            │
│    React + TailwindCSS (Single Page Application)           │
└─────────────────┬───────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────┐
│                      API Routes                             │
│   /api/projects/* - RESTful endpoints                      │
└─────────────────┬───────────────────────────────────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────┐
│                    Core Libraries                           │
├──────────────┬──────────────┬──────────────┬───────────────┤
│   Parsers    │ Orchestrator │  AI Providers │   Storage    │
│              │              │               │              │
│ - Screenplay │ - Job Queue  │ - DALL-E      │ - S3/R2      │
│ - Shots      │ - Processing │ - ElevenLabs  │ - ZIP        │
│ - Characters │ - Progress   │ - Stability   │ - NLE Export │
│ - Music      │              │ - Runway      │              │
└──────────────┴──────────────┴──────────────┴───────────────┘
                  │
┌─────────────────▼───────────────────────────────────────────┐
│                      Database                               │
│           PostgreSQL + Prisma ORM                          │
│                                                            │
│  - Project (parsed data, settings, progress)              │
│  - Document (uploaded files)                               │
│  - Job (generation queue)                                  │
│  - Asset (generated files)                                 │
└─────────────────────────────────────────────────────────────┘
```

## Development

```bash
# Run development server
npm run dev

# Type checking
npm run typecheck

# Database management
npx prisma studio      # GUI for database
npx prisma db push     # Apply schema changes
npx prisma generate    # Regenerate client
```

## Production Deployment

For production, we recommend:

1. **Database**: Neon, Supabase, or managed PostgreSQL
2. **Storage**: Cloudflare R2 (S3-compatible, no egress fees)
3. **Hosting**: Vercel, Railway, or Fly.io
4. **Job Queue**: For large projects, add Bull/BullMQ for background processing

## Roadmap

- [ ] Selective regeneration (re-do specific assets)
- [ ] Asset preview in UI before download
- [ ] Credit purchase system
- [ ] Team/organization support
- [ ] Template library
- [ ] Real-time collaboration
- [ ] Direct cloud storage export (Google Drive, Dropbox)

## License

MIT © 2026
