# Raitu Mitra: client/server contract (source of truth)

Server: http://localhost:4000 . Client: http://localhost:5173 . All bodies are JSON.
Auth: `Authorization: Bearer <jwt>` on everything except /health, /auth/*, /options.
Errors (all non-2xx): `{ "error": { "code": string, "message": string } }`
Codes: VALIDATION (400), UNAUTHORIZED (401), NOT_FOUND (404, also for other users' runs), CONFLICT (409, wrong run/step state), RATE_LIMITED (429), AI_UNAVAILABLE (503), INTERNAL (500).

## Types
```ts
type User = { id: string; name: string; phone: string; district: string }
type Understood = {
  crop: string            // 'paddy'|'cotton'|'chilli'|'tomato'|'groundnut'|'unknown'
  disease: string         // a name from /options.diseases, or 'unknown'
  symptoms: string[]
  confidence: number      // 0..1
  severity: 'low'|'medium'|'high'
  needsClarification: boolean
  question: string | null // in Telugu + English, set when needsClarification
  district: string
  acres: number           // > 0, <= 100
}
type ToolName = 'lookup_treatment'|'get_spray_window'|'calculate_dosage'|'notify_agri_officer'
type StepStatus = 'pending'|'running'|'done'|'failed'|'awaiting_approval'|'rejected'|'skipped'
type RunStatus = 'needs_clarification'|'understood'|'planned'|'running'|'awaiting_approval'|'completed'|'cancelled'|'failed'
type Step = { id: string; idx: number; tool: ToolName; reason: string; risk: 'low'|'high'; status: StepStatus;
  input: unknown|null; output: unknown|null; error: string|null; attempts: number; durationMs: number|null; approvedAt: string|null }
type TraceEvent = { id: number; type: 'understand'|'plan'|'tool_call'|'observation'|'retry'|'replan'|'approval'|'error'|'report';
  message: string; tool?: ToolName; input?: unknown; output?: unknown; durationMs?: number; attempt?: number; createdAt: string }
type Report = { te: string; en: string; done: string[]; todo: string[]; disclaimer: string; totalCost: number|null; sprayWindow: string|null }
type Run = { id: string; status: RunStatus; inputText: string; hadImage: boolean; understood: Understood;
  steps: Step[]; trace: TraceEvent[]; report: Report|null; createdAt: string; updatedAt: string }
type RunSummary = { id: string; status: RunStatus; crop: string; disease: string; createdAt: string }
```

## Endpoints
| Method + path | Body | Success |
|---|---|---|
| GET /health | - | `{ ok: true }` |
| GET /options | - | `{ districts: {name,state}[], diseases: {crop,disease}[] }` |
| POST /auth/register | `{ name, phone (10 digits), password (>=8), district }` | 201 `{ token, user }` |
| POST /auth/login | `{ phone, password }` | `{ token, user }` |
| POST /runs | `{ text: string, image?: dataURL (jpeg/png/webp, base64), district, acres }` (text or image required) | 201 `{ run }` |
| GET /runs?page=1 | - | `{ runs: RunSummary[], page, hasMore }` (10 per page) |
| GET /runs/:id | - | `{ run }` |
| PATCH /runs/:id/understood | `{ crop, disease, symptoms, district, acres }` | `{ run }` status becomes 'understood', steps cleared, needsClarification false, confidence 1 (farmer confirmed). Allowed in needs_clarification/understood/planned |
| POST /runs/:id/plan | `{}` | `{ run }` status 'planned' (409 unless 'understood') |
| PATCH /runs/:id/plan | `{ skipStepIds: string[] }` | `{ run }` listed pending steps become 'skipped', others back to 'pending'. Only in 'planned' |
| POST /runs/:id/advance | `{}` | `{ run }` |
| POST /runs/:id/steps/:stepId/approve | `{}` | `{ run }` |
| POST /runs/:id/steps/:stepId/reject | `{}` | `{ run }` |
| POST /runs/:id/cancel | `{}` | `{ run }` |
| POST /runs/:id/rerun | `{}` | 201 `{ run }` new run copying inputText + understood, status 'understood' |

## Execution rules (server enforces)
- advance executes at most ONE step (the lowest idx 'pending'). Allowed in 'planned'/'running'; in 'awaiting_approval'/'completed' it returns the run unchanged.
- The client loops advance while status is 'planned' or 'running'. It stops on awaiting_approval/completed/cancelled/failed.
- Step risk comes from the tool registry, never from the LLM. A high-risk step with approvedAt null is NOT executed: step and run become 'awaiting_approval'. approve sets approvedAt, step 'pending', run 'running'. reject sets step 'rejected', run 'running'.
- Only notify_agri_officer is high-risk. It inserts one `escalations` row (step_id is unique, so never twice).
- Tool inputs are built by the SERVER from understood + earlier step outputs (not by the LLM), Zod-validated in and out, and stored in step.input/output.
- Tool failure: one retry (trace 'retry'), then step 'failed' with a fallback output, trace 'error', then replan the remaining steps (trace 'replan'). Max 2 replans per run.
- lookup_treatment with no row: step 'done' with `{ found: false }`, calculate_dosage is skipped, replan ensures notify_agri_officer is present.
- When no pending step remains, that same advance call writes the report and sets 'completed'. If the LLM fails here, build a template report from step outputs.
- needsClarification (confidence < 0.6 or crop/disease unknown from the AI) -> status 'needs_clarification'; the client shows the question and the editable form. Confirming with disease 'unknown' is allowed; the plan then includes notify_agri_officer.
- Rate limit: 20 new runs per user per hour.

## Tool outputs (for UI display)
- lookup_treatment: `{ found, chemical?, dosePerAcre?, unit?, pricePerUnit?, organicAlternative?, source? }`
- get_spray_window: `{ available, summary, bestWindow: string|null, maxRainProbability: number|null }`
- calculate_dosage: `{ totalQuantity, unit, estimatedCost, waterLitres }`
- notify_agri_officer: `{ escalationId, status: 'sent' }`
