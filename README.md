# Raitu Mitra (రైతు మిత్ర)

A voice and photo agent that helps smallholder farmers in Andhra Pradesh and Telangana act on a sick crop.
Hackathon Theme 11: Voice & Multimodal Agents.

> **Sample data.** Treatment doses and prices in this repo are demo data, not verified advice. Verify with ANGRAU (AP) or PJTSAU (Telangana) before any real use.

## Problem
Farmers who read Telugu more easily than English often find it easier to photograph a sick crop than to describe it. Expert guidance can be far away, slow to reach, or in the wrong language.

## Solution
1. The farmer uploads a leaf photo and/or types or speaks a note, with district and acres.
2. The agent shows what it understood (crop, disease, symptoms, confidence, severity). The farmer can correct it.
3. It makes a plan. The farmer can untick steps before running.
4. It runs the plan one step at a time, with a visible trace.
5. It pauses for approval before sharing the case with an agriculture officer.
6. It returns a Telugu and English action report.

## Agent architecture
One custom orchestrator (plan, execute, observe, replan). Gemini is used to understand, plan, replan and write the report. The server, not the model, builds tool inputs and assigns risk.

```mermaid
flowchart TD
    A["Photo, voice or text + district + acres"] --> U["Understand (Gemini)"]
    U -->|"low confidence or unknown"| Q["Ask the farmer"]
    Q --> C["Farmer confirms or corrects"]
    U --> C
    C --> P["Plan (Gemini, whitelisted tools)"]
    P --> R["Farmer reviews, may skip steps"]
    R --> X["advance: execute one step"]
    X -->|"high risk, not approved"| H{"Approve?"}
    H -->|"approve"| X
    H -->|"reject: step marked rejected"| X
    X -->|"tool fails"| T["Retry once, then fallback output"]
    T --> RP["Replan remaining steps (max 2)"]
    RP --> X
    X -->|"steps remain"| X
    X -->|"no pending steps"| REP["Report in Telugu + English"]
    X <--> DB[("Supabase Postgres: runs, steps, trace")]
```

- **Client-driven stepping:** `POST /runs/:id/advance` runs at most one step and the UI loops. No background workers are needed.
- **Trace:** understanding, plan, tool calls, observations, retries, replans, approvals, errors and the report are stored in `trace_events`.
- **API contract:** [shared/contract.md](shared/contract.md).

## Voice
- The mic records audio and Gemini transcribes it (`/voice/transcribe`), so it does not depend on the browser's speech service.
- **Ask** page: a farming question by voice or text, answered in the same language (`/voice/ask`). It gives no doses.

## Tools
Inputs and outputs are Zod-validated.

| Tool | What it does | Risk | Fallback |
|---|---|---|---|
| `lookup_treatment` | Reads the `diseases` table | low | No row: returns `found: false`, dosage is skipped, officer escalation is added to the plan |
| `get_spray_window` | Open-Meteo rain forecast for the district | low | One retry, then a "weather unavailable" fallback and a replan |
| `calculate_dosage` | Quantity, cost and water for the farm's acres | low | Skipped when there is no treatment row |
| `notify_agri_officer` | Writes an `escalations` row with the diagnosis and farmer phone | **high** | Needs approval. If rejected, nothing is written |

`notify_agri_officer` records the escalation in the database. It does not send an SMS or email.

If the model fails while writing the final report, a template report is built from the step outputs.

## Tech stack
React, Vite, React Router, Tailwind CSS (client). Node, Express, TypeScript, JWT, bcrypt, Zod (server). Gemini via `@google/genai`. Supabase Postgres. Open-Meteo.

## Setup and run
Needs Node.js 20.20 or later (deploys on 22.x), a Supabase project and a Gemini API key.

1. **Database:** set `DATABASE_URL` in `server/.env`, then run `npm run db:migrate` in `server/`.
2. **Server** (http://localhost:4000):
   ```bash
   cd server
   npm install
   cp .env.example .env
   npm run dev
   ```
3. **Client** (http://localhost:5173):
   ```bash
   cd client
   npm install
   cp .env.example .env
   npm run dev
   ```
4. Check http://localhost:4000/health returns `{ "ok": true }`.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | server | Gemini access |
| `DATABASE_URL` | server | Supabase Postgres connection string |
| `JWT_SECRET` | server | Signs login tokens |
| `GEMINI_MODEL` | server | Primary model (default `gemini-3.5-flash`) |
| `CLIENT_ORIGIN` | server | Allowed client origin |
| `GEMINI_FALLBACK_MODEL` | server | Used if the primary model fails (default `gemini-flash-lite-latest`) |
| `SIMULATE_WEATHER_FAIL` | server | Set to `1` to force the weather tool to fail (demo only); restart after changing |
| `VITE_API_URL` | client | Server base URL |

Never put a secret in a `VITE_` variable; it ships to the browser.

## Deploy (Vercel web app, Render server, Supabase)
1. **Supabase:** create a project and apply both SQL files. Use a connection string suited to serverless (the transaction pooler).
2. **Server (Render):** New > Blueprint on this repo (`render.yaml`), then enter `DATABASE_URL` and `GEMINI_API_KEY`.
3. **Web app (Vercel):** import the repo with Root Directory `client`. Set the API URL variable to the server's URL.
4. Allow the client's URL in the server's CORS setting, then redeploy the server.
5. Check `/health`, then run one photo case and one text case on the live site.

- Live app: https://raitu-mitra-theta.vercel.app
- API: https://raitu-mitra-api.onrender.com
- Demo video: TODO(verify)

## Safety notes
- **Sample treatment data.** Every seeded row is marked "sample - verify with ANGRAU/PJTSAU", and prices are not real quotes.
- **Approval gate on the server.** A high-risk step with no `approvedAt` is not executed, whatever the UI or model says. Each step can create at most one escalation.
- **Model limits.** Tools come from a fixed list; risk and tool inputs are set by the server.
- **Uncertainty.** Low confidence or an unknown crop or disease leads to a question, not a guess.
- **Access.** JWT auth, bcrypt password hashes, other users' runs return 404, 20 new runs per user per hour.
- **Database.** RLS is enabled on every table with no policies, so the public Supabase API is blocked. Only the server connects.
- **Secrets** stay in server environment variables. `.env` files are not committed.

## More
- [Submission text](docs/SUBMISSION.md)
- [Demo script](docs/DEMO_SCRIPT.md)
