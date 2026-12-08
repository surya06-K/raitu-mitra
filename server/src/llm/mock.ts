// Deterministic, input-sensitive stand-in for Gemini (MOCK_LLM=1).
import { clip } from '../types.js';
import { fallbackPlan, fallbackReplan, fallbackReport } from './fallback.js';
import type { Llm, Understanding } from './types.js';

const CROP_WORDS: [string, RegExp][] = [
  ['paddy', /paddy|rice|వరి/i],
  ['cotton', /cotton|పత్తి/i],
  ['chilli', /chill?i|mirchi|మిర్చి|మిరప/i],
  ['tomato', /tomato|టమాట|టొమాట/i],
  ['groundnut', /groundnut|peanut|వేరుశనగ|పల్లీ/i],
];
const DISEASE_WORDS: [string, RegExp][] = [
  ['bacterial leaf blight', /bacterial leaf blight|ఎండు తెగులు/i],
  ['sheath blight', /sheath|పొడ తెగులు/i],
  ['brown spot', /brown spot|గోధుమ మచ్చ/i],
  ['blast', /blast|అగ్గి తెగులు/i],
  ['pink bollworm', /bollworm|గులాబీ/i],
  ['sucking pests', /sucking|aphid|jassid|పేనుబంక|రసం పీల్చే/i],
  ['bacterial blight', /bacterial blight|నల్ల మచ్చ/i],
  ['alternaria leaf spot', /alternaria/i],
  ['anthracnose', /anthracnose|కాయ కుళ్ళు/i],
  ['leaf curl', /curl|ముడత|ముడుచు/i],
  ['powdery mildew', /mildew|powder|బూడిద/i],
  ['early blight', /early blight/i],
  ['late blight', /late blight/i],
  ['tikka leaf spot', /tikka|టిక్కా/i],
  ['rust', /rust|తుప్పు/i],
];
const SEVERE = ['leaf curl', 'blast', 'late blight', 'pink bollworm'];
const QUESTION =
  'ఏ పంట? ఆకులపై ఏమి కనిపిస్తోంది? స్పష్టమైన ఫోటో పంపండి. / Which crop is it, and what do you see on the leaves? Please send a clear photo.';

function understanding(crop: string, disease: string, confidence: number, text: string): Understanding {
  const known = disease !== 'unknown';
  return {
    crop: crop as Understanding['crop'],
    disease,
    symptoms: text ? [clip(text, 120)] : known ? ['curled small leaves'] : [],
    confidence,
    severity: SEVERE.includes(disease) ? 'high' : 'medium',
    question: known ? null : QUESTION,
  };
}

export const mockLlm: Llm = {
  async understand({ text, image, allowed }) {
    const t = text.trim();
    const crop = CROP_WORDS.find(([, re]) => re.test(t))?.[0];
    const disease = DISEASE_WORDS.find(
      ([name, re]) => re.test(t) && allowed.some((p) => p.disease === name && (!crop || p.crop === crop)),
    )?.[0];
    if (disease) return understanding(crop ?? allowed.find((p) => p.disease === disease)!.crop, disease, 0.88, t);
    if (crop) return understanding(crop, 'unknown', 0.4, t);
    if (image) return understanding('chilli', 'leaf curl', t ? 0.7 : 0.82, t);
    return understanding('unknown', 'unknown', 0.2, t);
  },
  plan: async (u) => fallbackPlan(u),
  replan: async (input) => fallbackReplan(input),
  report: async (input) => fallbackReport(input),
};
