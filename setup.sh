#!/bin/bash
# =============================================================================
# StudioAI Quick Setup Script
# =============================================================================

echo "🎬 StudioAI Quick Setup"
echo "======================"
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Please install from https://nodejs.org"
    exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "❌ Node.js 18+ required. You have $(node -v)"
    exit 1
fi
echo "✅ Node.js $(node -v)"

# Install dependencies
echo ""
echo "📦 Installing dependencies..."
npm install

# Create .env if not exists
if [ ! -f .env ]; then
    echo ""
    echo "📝 Creating .env file..."
    cp .env.example .env
    
    echo ""
    echo "⚠️  IMPORTANT: Edit .env with your API keys!"
    echo ""
    echo "Required keys:"
    echo "  DATABASE_URL     - Get free DB from https://neon.tech"
    echo "  OPENAI_API_KEY   - From https://platform.openai.com/api-keys"
    echo "  ELEVENLABS_API_KEY - From https://elevenlabs.io"
    echo ""
    echo "Optional keys:"
    echo "  RUNWAY_API_KEY   - For video generation"
    echo "  STABILITY_API_KEY - For music generation"
    echo ""
else
    echo "✅ .env file exists"
fi

# Check for required env vars
echo ""
echo "🔍 Checking configuration..."

if [ -f .env ]; then
    source .env 2>/dev/null
    
    if [ -z "$DATABASE_URL" ] || [ "$DATABASE_URL" = "postgresql://user:password@localhost:5432/studioai" ]; then
        echo "⚠️  DATABASE_URL not configured"
        echo "   Get a free database at https://neon.tech"
    else
        echo "✅ DATABASE_URL configured"
    fi
    
    if [ -z "$OPENAI_API_KEY" ] || [ "$OPENAI_API_KEY" = "sk-..." ]; then
        echo "⚠️  OPENAI_API_KEY not configured"
    else
        echo "✅ OPENAI_API_KEY configured"
    fi
    
    if [ -z "$ELEVENLABS_API_KEY" ]; then
        echo "⚠️  ELEVENLABS_API_KEY not configured"
    else
        echo "✅ ELEVENLABS_API_KEY configured"
    fi
    
    if [ -n "$RUNWAY_API_KEY" ]; then
        echo "✅ RUNWAY_API_KEY configured (video enabled)"
    fi
fi

echo ""
echo "📋 Next steps:"
echo "1. Edit .env with your API keys"
echo "2. Run: npx prisma db push"
echo "3. Run: npm run dev"
echo "4. Open: http://localhost:3000"
echo ""
