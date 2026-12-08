// Deterministic plan / replan / report used when the AI is unavailable (and by the mock).
import type { Understood } from '../types.js';
import type { PlanItem, ReplanInput, ReportInput } from './types.js';

export function fallbackPlan(u: Understood): PlanItem[] {
  const plan: PlanItem[] = [
    { tool: 'lookup_treatment', reason: `Find a treatment for ${u.crop} / ${u.disease}` },
    { tool: 'get_spray_window', reason: `Check rain and wind in ${u.district} before spraying` },
    { tool: 'calculate_dosage', reason: `Work out quantity and cost for ${u.acres} acre(s)` },
  ];
  if (u.severity !== 'low' || u.disease === 'unknown') {
    plan.push({ tool: 'notify_agri_officer', reason: 'Ask an agriculture officer to confirm (needs your approval)' });
  }
  return plan;
}

export function fallbackReplan({ steps, failure }: ReplanInput): PlanItem[] {
  const remaining: PlanItem[] = steps
    .filter((s) => s.status === 'pending')
    .map((s) => ({ tool: s.tool, reason: `${s.reason} (continuing after: ${failure})` }));
  if (!steps.some((s) => s.tool === 'notify_agri_officer')) {
    remaining.push({ tool: 'notify_agri_officer', reason: `A step failed (${failure}). An officer can help.` });
  }
  return remaining;
}

export function fallbackReport({ understood: u, steps, done, todo }: ReportInput): { te: string; en: string } {
  const out = (tool: string) => steps.find((s) => s.tool === tool && s.status === 'done')?.output as any;
  const t = out('lookup_treatment');
  const d = out('calculate_dosage');
  const w = steps.find((s) => s.tool === 'get_spray_window')?.output as any;

  const en = [`Crop: ${u.crop}. Likely problem: ${u.disease}.`];
  const te = [`పంట: ${u.crop}. అనుమానిత సమస్య: ${u.disease}.`];
  if (t?.found) {
    en.push(`Treatment: ${t.chemical}. Organic option: ${t.organicAlternative}.`);
    te.push(`మందు: ${t.chemical}. సేంద్రియ ప్రత్యామ్నాయం: ${t.organicAlternative}.`);
  } else {
    en.push('No verified treatment entry was found. Please consult an agriculture officer.');
    te.push('ధృవీకరించిన చికిత్స సమాచారం లేదు. వ్యవసాయ అధికారిని సంప్రదించండి.');
  }
  if (d) {
    en.push(`Use ${d.totalQuantity} ${d.unit} in ${d.waterLitres} litres of water. Estimated cost: Rs ${d.estimatedCost}.`);
    te.push(`${d.waterLitres} లీటర్ల నీటిలో ${d.totalQuantity} ${d.unit} కలపండి. అంచనా ఖర్చు: రూ. ${d.estimatedCost}.`);
  }
  if (w?.bestWindow) {
    en.push(`Best time to spray: ${w.bestWindow}.`);
    te.push(`పిచికారీకి మంచి సమయం: ${w.bestWindow}.`);
  } else if (w) {
    en.push(w.summary);
    te.push('వర్షం లేదా బలమైన గాలి ఉంటే పిచికారీ చేయవద్దు.');
  }
  if (done.length) en.push(`Done: ${done.join('; ')}.`);
  if (todo.length) en.push(`Still to do: ${todo.join('; ')}.`);
  return { te: te.join('\n'), en: en.join('\n') };
}
