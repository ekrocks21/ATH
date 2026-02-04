# 🚀 StudioAI Quick Start Guide

Get StudioAI running in 10 minutes with just your OpenAI and ElevenLabs API keys.

---

## Step 1: Get a Free Database (2 minutes)

1. Go to **https://neon.tech**
2. Sign up with GitHub or email
3. Create a new project (any name)
4. Copy the connection string (looks like `postgresql://user:pass@ep-xxx.neon.tech/dbname`)

---

## Step 2: Get Your API Keys

You already have these! Just grab the actual key strings:

**OpenAI:**
- Go to https://platform.openai.com/api-keys
- Copy your API key (starts with `sk-`)

**ElevenLabs:**
- Go to https://elevenlabs.io → Profile → API Keys
- Copy your API key

**Runway (optional, for video):**
- Go to https://runwayml.com → Settings → API Keys
- Copy your API key

---

## Step 3: Setup (5 minutes)

Open Terminal and run:

```bash
# 1. Unzip and enter the folder
cd ~/Downloads  # or wherever you saved it
unzip studioai-mvp-v3.zip
cd studioai

# 2. Install dependencies
npm install

# 3. Create your config file
cp .env.local.example .env
```

---

## Step 4: Add Your Keys

Open the `.env` file in any text editor and fill in:

```env
DATABASE_URL="postgresql://YOUR_NEON_CONNECTION_STRING"
OPENAI_API_KEY="sk-YOUR_OPENAI_KEY"
ELEVENLABS_API_KEY="YOUR_ELEVENLABS_KEY"

# Optional - for video generation
RUNWAY_API_KEY="YOUR_RUNWAY_KEY"

# Keep this as local (no cloud storage needed)
STORAGE_MODE="local"
```

Save the file.

---

## Step 5: Initialize Database

```bash
npx prisma db push
```

You should see: "Your database is now in sync"

---

## Step 6: Run It!

```bash
npm run dev
```

Open your browser to: **http://localhost:3000**

---

## You're Done! 🎉

Now you can:
1. Upload your AMERICANA documents
2. Click "Preview First" to test with a few assets (~$0.50)
3. Review quality, tweak prompts
4. Generate the full project

---

## Troubleshooting

**"Cannot find module" errors:**
```bash
rm -rf node_modules
npm install
```

**Database connection errors:**
- Make sure your Neon database is active (free tier pauses after inactivity)
- Check the connection string in `.env`

**"OPENAI_API_KEY not configured":**
- Make sure there are no spaces around the `=` in your `.env` file
- Make sure the key doesn't have quotes if it contains special characters

**Port 3000 already in use:**
```bash
npm run dev -- -p 3001
```
Then open http://localhost:3001

---

## Cost Estimate

| Action | Cost |
|--------|------|
| Preview (2 chars, 5 shots, 3 dialogue, 1 music) | ~$0.50 |
| Full AMERICANA (12 chars, 487 shots, 500 dialogue, 67 music) | ~$40 |

---

## Need Help?

The generated files will be saved in `./public/generated/` - you can see them there even without downloading the ZIP.
