// Mirrors shared/contract.md
export type User = { id: string; name: string; phone: string; district: string }
export type Understood = {
  crop: string; disease: string; symptoms: string[]; confidence: number
  severity: 'low' | 'medium' | 'high'; needsClarification: boolean; question: string | null
  district: string; acres: number
}
export type ToolName = 'lookup_treatment' | 'get_spray_window' | 'calculate_dosage' | 'notify_agri_officer'
export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'awaiting_approval' | 'rejected' | 'skipped'
export type RunStatus = 'needs_clarification' | 'understood' | 'planned' | 'running' | 'awaiting_approval' | 'completed' | 'cancelled' | 'failed'
export type Step = {
  id: string; idx: number; tool: ToolName; reason: string; risk: 'low' | 'high'; status: StepStatus
  input: unknown; output: unknown; error: string | null; attempts: number; durationMs: number | null; approvedAt: string | null
}
export type TraceEvent = {
  id: number; type: 'understand' | 'plan' | 'tool_call' | 'observation' | 'retry' | 'replan' | 'approval' | 'error' | 'report'
  message: string; tool?: ToolName; input?: unknown; output?: unknown; durationMs?: number; attempt?: number; createdAt: string
}
export type Report = { te: string; en: string; done: string[]; todo: string[]; disclaimer: string; totalCost: number | null; sprayWindow: string | null }
export type Run = {
  id: string; status: RunStatus; inputText: string; hadImage: boolean; understood: Understood
  steps: Step[]; trace: TraceEvent[]; report: Report | null; createdAt: string; updatedAt: string
}
export type RunSummary = { id: string; status: RunStatus; crop: string; disease: string; createdAt: string }
export type Options = { districts: { name: string; state: string }[]; diseases: { crop: string; disease: string }[] }
