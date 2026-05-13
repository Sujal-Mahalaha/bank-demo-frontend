# ANZ OCR Frontend - Setup Guide

## Architecture Overview

**Simple, No-Auth, In-Memory Frontend** → **Backend API**

- ✅ No authentication/login required
- ✅ No database - all data stored in React state (in-memory)
- ✅ No JWT or sessions
- ✅ Direct API calls - no status polling needed
- ✅ Synchronous processing - wait for results
- ⚠️ Data cleared on page refresh (in-memory only)

## Environment Setup

### 1. Configure Environment Variables

Create/update `.env` file:

```bash
# Backend API URL (change this when deploying)
NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
```

That's it! Just one environment variable needed.

### 2. Install Dependencies

```bash
npm install
```

### 3. Run Development Server

```bash
npm run dev
```

App will be available at `http://localhost:3000`

## How It Works

### Two-Step Process Per Document

For each of the 5 steps (ATE Forms, Education, MOJ Check, Prior Experience, Service Letter):

#### Step 1: OCR Extraction
```
User uploads PDF → POST /ocr/extract → Returns OCR text
```
- **Synchronous call** - waits for OCR to complete
- Can take time for large PDFs (loading state shown)
- Returns page-by-page text content

#### Step 2: Agent Formatting
```
OCR data → POST /agent/{agent-name}/process → Returns structured data
```
- **Synchronous call** - waits for agent to complete
- Agent endpoint based on step:
  - Step 1: `/agent/ate-forms/process`
  - Step 2: `/agent/education/process`
  - Step 3: `/agent/moj-check/process`
  - Step 4: `/agent/prior-experience/process`
  - Step 5: `/agent/service-letter/process`

### UI Flow

1. **Upload PDF** - User selects file
2. **OCR Processing** - Shows "Extracting text from PDF..."
3. **OCR Complete** - Green checkmark with page count
4. **Agent Processing** - Shows "Formatting data with AI agent..."
5. **Results Display** - Structured data shown in tables
6. **Stored in Memory** - Saved in React state (session-based)

## API Endpoints Used

### Backend APIs (Your Python Backend)
- `POST /ocr/extract` - OCR text extraction
- `POST /agent/{agent-name}/process` - Agent formatting

### Frontend State Management
- All sessions stored in React state (in-memory)
- Step results stored per session in React state
- ⚠️ Data is lost on page refresh
- No API routes needed for session/step management

## Deployment

### Backend URL Update

When deploying, update `NEXT_PUBLIC_BACKEND_URL` in `.env`:

```bash
NEXT_PUBLIC_BACKEND_URL=https://your-backend-url.com
```

### Deploy Frontend

```bash
npm run build
npm start
```

Or deploy to Vercel/Netlify (they'll automatically pick up `.env` variables).

## Key Files

- **`lib/backendApi.ts`** - Backend API client (OCR + Agent calls)
- **`app/sections/StepperView.tsx`** - Main verification workflow UI
- **`app/page.tsx`** - App entry point with session management
- **`.env`** - Environment configuration

## Troubleshooting

### Backend not connecting
- Check `NEXT_PUBLIC_BACKEND_URL` is correct
- Ensure backend is running on specified port
- Check CORS is enabled on backend for frontend origin

### OCR taking too long
- Normal for large PDFs (can take 30-60 seconds)
- Loading state will show progress
- If timeout occurs, increase backend timeout settings

### Results disappear on refresh
- Normal behavior - app uses in-memory storage only
- All data is stored in React state
- For persistent storage, consider adding database later

## Ultra-Simple Architecture

This is a minimal internal tool with:
- ❌ No user login
- ❌ No JWT tokens
- ❌ No database
- ❌ No session persistence
- ✅ Direct access to verification workflow
- ✅ In-memory React state only
- ✅ Pure frontend + backend API

Perfect for:
- Quick document processing workflows
- Internal/trusted environments
- When persistence isn't critical
- Rapid prototyping

**Note:** For persistent storage, you can add MongoDB integration later using the existing API route structure in the codebase (currently disabled).


