// Mirrors shared/contract.md.
/** Truncate without leaving half an emoji (or NUL), which Postgres jsonb rejects. */
export const clip = (s: string, max: number) => s.slice(0, max).replace(/\0|\p{Surrogate}/gu, '');

export const CROPS = ['paddy', 'cotton', 'chilli', 'tomato', 'groundnut', 'unknown'] as const;
export const TOOL_NAMES = ['lookup_treatment', 'get_spray_window', 'calculate_dosage', 'notify_agri_officer'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];
export type Severity = 'low' | 'medium' | 'high';
export type User = { id: string; name: string; phone: string; district: string };
export type Understood = {
  crop: string; disease: string; symptoms: string[]; confidence: number; severity: Severity;
  needsClarification: boolean; question: string | null; district: string; acres: number;
};
export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'awaiting_approval' | 'rejected' | 'skipped';
export type RunStatus =
  | 'needs_clarification' | 'understood' | 'planned' | 'running' | 'awaiting_approval' | 'completed' | 'cancelled' | 'failed';
export type Step = {
  id: string; idx: number; tool: ToolName; reason: string; risk: 'low' | 'high'; status: StepStatus;
  input: unknown; output: unknown; error: string | null; attempts: number; durationMs: number | null; approvedAt: string | null;
};
export type TraceType = 'understand' | 'plan' | 'tool_call' | 'observation' | 'retry' | 'replan' | 'approval' | 'error' | 'report';
export type TracePayload = { message: string; tool?: ToolName; input?: unknown; output?: unknown; durationMs?: number; attempt?: number };
export type TraceEvent = TracePayload & { id: number; type: TraceType; createdAt: string };
export type Report = {
  te: string; en: string; done: string[]; todo: string[]; disclaimer: string; totalCost: number | null; sprayWindow: string | null;
};
export type Run = {
  id: string; status: RunStatus; inputText: string; hadImage: boolean; understood: Understood;
  steps: Step[]; trace: TraceEvent[]; report: Report | null; createdAt: string; updatedAt: string;
};
export type RunSummary = { id: string; status: RunStatus; crop: string; disease: string; createdAt: string };
export type DiseasePair = { crop: string; disease: string };
