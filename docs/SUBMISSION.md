# Raitu Mitra: submission

**Theme 11: Voice & Multimodal Agents** (with a social-good focus)

## Problem statement
Smallholder farmers in Andhra Pradesh and Telangana often read Telugu more easily than English. When a crop gets sick, showing it is easier than describing it, and expert guidance may not arrive in time or in their language. They need to go from "my leaves look like this" to clear next steps: what it may be, what to apply and how much, what it may cost, whether rain makes spraying a bad idea, and when to involve an agriculture officer.

## Solution description
Raitu Mitra takes a leaf photo and a typed or spoken note, shows what it understood so the farmer can correct it, plans the work, runs real tools step by step with a visible trace, asks before sharing the case with an agriculture officer, and returns a Telugu and English action report. A separate Ask page answers farming questions by voice or text in the farmer's own language.

### Agent
One custom plan, execute, observe and replan orchestrator with four AI stages:

| Stage | What happens |
|---|---|
| Understand | Reads photo and text into structured data: crop, disease, symptoms, confidence, severity, and a question if unsure |
| Plan | Builds steps from a fixed tool list; the AI gives the reasons and can ask for an officer, while the server fixes the order |
| Replan | After a failure or a missing treatment entry, revises the remaining steps and can add the officer step |
| Report | Writes the Telugu and English summary: what was done, what is still to do, disclaimer |

### Tools
- `lookup_treatment`: database query for the treatment entry
- `get_spray_window`: Open-Meteo rain forecast for the district
- `calculate_dosage`: deterministic quantity, cost and water calculation
- `notify_agri_officer`: records an escalation in the database; high risk, needs approval

### AI integration
Google Gemini (via `@google/genai`, with a backup model) handles photo and text understanding, voice transcription, planning, report writing and the Ask answers. It is called only from the backend. Its output is schema-validated. The model cannot set a step's risk level or write tool inputs; the server does both.

### Key features
- Photo, recorded voice (transcribed by Gemini) and text input
- Ask page: farming questions answered in the same language, with no doses given
- Editable "what I understood" panel
- Reviewable plan with skippable steps
- Live trace of tool calls, inputs, outputs, timings, retries and replans
- Server-enforced approve or reject for escalation
- Retry, fallback and replan on tool failure
- Telugu and English report
- Run history with rerun
- JWT login with bcrypt password hashing

### Tech stack
React + Vite + React Router + Tailwind (on Vercel); Node + Express (TypeScript) + Zod (on Render); Supabase PostgreSQL; Open-Meteo.

## Requirements coverage

| Requirement | How it is met |
|---|---|
| Goal, plan, step execution, result | Understand, plan, one-step-at-a-time execution, report |
| At least two real tools | Database lookup, weather API, calculator, database write |
| Visible trace | Stored trace events shown as a timeline |
| Errors and uncertainty | Retry, fallback, replan, clarifying question |
| Approval for risky actions | Server refuses `notify_agri_officer` without approval |
| Non-text input | Leaf photo and voice note |
| Input to structured data | Validated understanding object |
| Two or more tools after understanding | Treatment lookup, spray window, dosage |
| Show and correct understanding | Editable panel |
| Text fallback | A typed description alone starts a diagnosis |

## Expected impact and how to measure it
The aim is to shorten the path from noticing a problem to a safe next step. No impact has been measured yet. A pilot could track:
- share of runs that reach a report
- how often farmers correct the crop or disease (understanding accuracy)
- how often the agent asks for clarification
- escalations approved, and how fast an officer responds
- expert review of whether the diagnosis and advice were right

## Limitations
- Treatment doses and prices are sample data and must be verified with ANGRAU or PJTSAU.
- Crops covered: paddy, cotton, chilli, tomato, groundnut, with a limited disease list.
- Escalations are recorded in the database; no officer is messaged.
- Voice needs microphone permission and internet; typing always works.
- Ask answers come from the AI alone, without live data, and can be wrong.
- The free server sleeps when idle and free AI limits are small.
- A photo diagnosis can be wrong. This is guidance, not a replacement for an expert.

## Links
- GitHub: https://github.com/surya06-K/raitu-mitra
- Live app: https://raitu-mitra-theta.vercel.app
- Demo video: (add your link)
