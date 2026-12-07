# Study Radio — Frontend

Next.js (TypeScript) + Tailwind UI for the Cantonese Radio Show Generator.

**Step 3 scope:** upload / paste → generate → in-app player + script highlight. Question insert (director UI) lands in a later step.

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
- Frontend: http://localhost:3000 (API status + generate → player)

## Generate + play flow

On the home page (`ShowStudio` composition):

1. Phase **loading** — optional course name; upload PDF/TXT or paste text.
2. Phase **generating** — sync API call (often tens of seconds); keep the tab open.
3. Phase **playing** — play / pause / seek; script list highlights the current line (Ah Ming / Miss Chan) via cumulative `duration_est` (scaled to real MP3 duration when available).

Director hooks for Phase 2 (`getCurrentTime`, `pauseMain`, `resumeMain`, `playClip`) live on `useAudioDirector` / `AudioDirectorHandle` — unused by the UI until the ask/insert step.
