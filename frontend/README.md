# Study Radio — Frontend

Next.js (TypeScript) + Tailwind UI for the Cantonese Radio Show Generator.

**Step 2 scope:** upload / paste → generate flow with loading and success/error states. In-app audio player and Q&A land in later steps.

## Prerequisites

- Node.js 20+
- Backend running on port **8000** (see `../backend/README.md`)

## Setup

```bash
cd frontend
cp .env.example .env.local   # optional; defaults already match local backend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000` | FastAPI base URL (CORS allows `:3000` / `:3001`) |

## Scripts

- `npm run dev` — development server on **:3000**
- `npm run build` / `npm start` — production build
- `npm run lint` — ESLint

## API client

`src/lib/api.ts` wraps:

- `health()` → `GET /health`
- `upload(file, courseName?)` → `POST /upload`
- `generate(text, courseName?)` → `POST /generate`
- `resolveAudioUrl`, `audioUrlForJob`, `staticAudioUrlForJob`

## Side-by-side local run

```bash
# terminal 1 — backend
cd backend
# configure .env from env_template.txt, then:
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# terminal 2 — frontend
cd frontend
npm run dev
```

- Backend: http://localhost:8000 (docs at `/docs`, health at `/health`)
- Frontend: http://localhost:3000 (API status + upload/paste generate form)

## Generate flow

On the home page:

1. Optional course name (passed to `/upload` or `/generate`; backend injects it into Agent A).
2. **Upload file** — PDF/TXT → `POST /upload`
3. **Paste text** — notes → `POST /generate`
4. While submitting, a clear “Generating…” panel stays visible (sync API, often tens of seconds).
5. On success: `job_id`, script line count, and a clickable audio URL (open manually; player is Step 3).
