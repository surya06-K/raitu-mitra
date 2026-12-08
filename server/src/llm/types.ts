import { z } from 'zod';
import { CROPS, TOOL_NAMES, type DiseasePair, type Step, type Understood } from '../types.js';

export const understandingSchema = z.object({
  crop: z.enum(CROPS),
  disease: z.string(),
  symptoms: z.array(z.string()),
  confidence: z.number(),
  severity: z.enum(['low', 'medium', 'high']),
  question: z.string().nullable(),
});
export const planSchema = z.object({
  steps: z.array(z.object({ tool: z.enum(TOOL_NAMES), reason: z.string() })),
});
export const reportSchema = z.object({ te: z.string(), en: z.string() });

export type Understanding = z.infer<typeof understandingSchema>;
export type PlanItem = z.infer<typeof planSchema>['steps'][number];
export type ImageInput = { mimeType: string; data: string };

export type UnderstandInput = { text: string; image?: ImageInput; allowed: DiseasePair[] };
export type ReplanInput = { understood: Understood; steps: Step[]; failure: string };
export type ReportInput = { understood: Understood; steps: Step[]; done: string[]; todo: string[] };

export interface Llm {
  understand(input: UnderstandInput): Promise<Understanding>;
  plan(understood: Understood): Promise<PlanItem[]>;
  replan(input: ReplanInput): Promise<PlanItem[]>;
  report(input: ReportInput): Promise<{ te: string; en: string }>;
}
