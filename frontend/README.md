# Study Radio — Frontend

Next.js (TypeScript) + Tailwind UI for the Cantonese Radio Show Generator.

**Step 6 scope:** mid-playback Q&A director — ask while the show plays, insert the answer clip at the next script-line boundary, then resume the main track.

## Prerequisites

- Node.js 20+
- Backend running on port **8000** (see `../backend/README.md`) with TTS/LLM configured for `/ask`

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
- `ask({ job_id, question, current_script_id?, current_time_sec? })` → `POST /ask`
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
- Frontend: http://localhost:3000 (generate → player → mid-show ask)

## Generate + play + ask flow

On the home page (`ShowStudio` composition):

1. Phase **loading** — optional course name; upload PDF/TXT or paste text.
2. Phase **generating** — sync API call (often tens of seconds); keep the tab open.
3. Phase **playing** — play / pause / seek; script highlight uses measured `cues` when the API returns them (else scaled `duration_est`).
4. **Ask mid-show** — type a question while the main track plays. Status shows「主持人正在睇你嘅問題…」and **main audio keeps playing**. When the clip is ready, the UI waits for the end of the current (or server-hinted) script line, then `pauseMain` → play insertion → `resumeMain` at the saved position. Overlapping asks are disabled until the insert finishes. Answer text appears under the ask panel.
