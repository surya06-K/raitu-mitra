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
Needs Node.js (TODO(verify): minimum version), a Supabase project and a Gemini API key.

1. **Database:** run `server/db/001_init.sql`, then `server/db/002_seed.sql`, in the Supabase SQL editor.
2. **Server** (http://localhost:4000):
   ```bash
   cd server
   npm install
   cp .env.example .env   # TODO(verify): file exists
   npm run dev            # TODO(verify): script name
   ```
3. **Client** (http://localhost:5173):
   ```bash
   cd client
   npm install
   cp .env.example .env   # TODO(verify): file exists
   npm run dev            # TODO(verify): script name
   ```
4. Check http://localhost:4000/health returns `{ "ok": true }`.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | server | Gemini access |
| `DATABASE_URL` TODO(verify) | server | Supabase Postgres connection string |
| `JWT_SECRET` TODO(verify) | server | Signs login tokens |
| `GEMINI_MODEL` TODO(verify) | server | Model ID, if configurable |
| `CORS_ORIGIN` TODO(verify) | server | Allowed client origin |
| `SIMULATE_WEATHER_FAIL` | server | Set to `1` to force the weather tool to fail (demo only); restart after changing |
| `VITE_API_URL` TODO(verify) | client | Server base URL |

Never put a secret in a `VITE_` variable; it ships to the browser.

## Deploy (two Vercel projects + Supabase)
1. **Supabase:** create a project and apply both SQL files. Use a connection string suited to serverless (the transaction pooler). TODO(verify): the server's database client works with it.
2. **Server project:** import the repo in Vercel with Root Directory `server`. Set the server variables above. Leave `SIMULATE_WEATHER_FAIL` unset. TODO(verify): whether a `vercel.json` or specific entry file is needed.
3. **Client project:** import the same repo with Root Directory `client`. Set the API URL variable to the server's URL.
4. Allow the client's URL in the server's CORS setting, then redeploy the server.
5. Check `/health`, then run one photo case and one text case on the live site.

- Live app: TODO(verify)
- API: TODO(verify)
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
