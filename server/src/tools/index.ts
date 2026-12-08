// Tool registry. Risk is defined here and nowhere else.
import { z } from 'zod';
import type { Db } from '../db.js';
import { ToolError } from '../errors.js';
import type { Step, ToolName, Understood, User } from '../types.js';

export type ToolContext = { db: Db; runId: string; stepId: string; userId: string };
export type BuildContext = { db: Db; understood: Understood; user: User; steps: Step[] };

export type Tool = {
  risk: 'low' | 'high';
  input: z.ZodType;
  output: z.ZodType;
  /** Returns null when the step cannot run (it is then skipped). */
  buildInput(ctx: BuildContext): Promise<unknown | null>;
  execute(input: any, ctx: ToolContext): Promise<unknown>;
  fallback: unknown;
};

const treatmentOutput = z.object({
  found: z.boolean(),
  chemical: z.string().optional(),
  dosePerAcre: z.number().positive().optional(),
  unit: z.enum(['g', 'ml']).optional(),
  pricePerUnit: z.number().nonnegative().optional(),
  organicAlternative: z.string().optional(),
  source: z.string().optional(),
});

const lookupTreatment: Tool = {
  risk: 'low',
  input: z.object({ crop: z.string().min(1), disease: z.string().min(1) }),
  output: treatmentOutput,
  buildInput: async ({ understood }) => ({ crop: understood.crop, disease: understood.disease }),
  async execute({ crop, disease }, { db }) {
    const [row] = await db.query(
      `select chemical, dose_per_acre, unit, price_per_unit, organic_alternative, source
       from diseases where crop = $1 and disease = $2`,
      [crop, disease],
    );
    if (!row) return { found: false };
    return {
      found: true,
      chemical: row.chemical,
      dosePerAcre: Number(row.dose_per_acre),
      unit: row.unit,
      pricePerUnit: Number(row.price_per_unit),
      organicAlternative: row.organic_alternative,
      source: row.source,
    };
  },
  fallback: { found: false },
};

const istTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', hour12: true,
});
const istHour = (ms: number) => new Date(ms + 5.5 * 3600_000).getUTCHours();

const forecastSchema = z.object({
  hourly: z.object({
    time: z.array(z.number()),
    precipitation_probability: z.array(z.number().nullable()),
    wind_speed_10m: z.array(z.number().nullable()),
  }),
});

const sprayWindow: Tool = {
  risk: 'low',
  input: z.object({ district: z.string(), lat: z.number(), lon: z.number() }),
  output: z.object({
    available: z.boolean(),
    summary: z.string(),
    bestWindow: z.string().nullable(),
    maxRainProbability: z.number().nullable(),
  }),
  async buildInput({ db, understood }) {
    const [d] = await db.query('select lat, lon from districts where name = $1', [understood.district]);
    return d ? { district: understood.district, lat: Number(d.lat), lon: Number(d.lon) } : null;
  },
  async execute({ lat, lon }) {
    if (process.env.SIMULATE_WEATHER_FAIL === '1') throw new ToolError('Simulated weather service failure');
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: String(lat), longitude: String(lon),
      hourly: 'precipitation_probability,wind_speed_10m',
      forecast_days: '3', timeformat: 'unixtime',
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new ToolError(`Weather service returned HTTP ${res.status}`);
    const { hourly } = forecastSchema.parse(await res.json());

    const now = Date.now();
    const hours = hourly.time
      .map((t, i) => ({ at: t * 1000, rain: hourly.precipitation_probability[i], wind: hourly.wind_speed_10m[i] }))
      .filter((h) => h.at >= now && h.at < now + 48 * 3600_000);
    if (!hours.length) throw new ToolError('Weather service returned no forecast hours');

    // Best window: first 3 consecutive daytime hours (6am-6pm IST) with little rain and wind.
    const ok = (h: (typeof hours)[number]) =>
      h.rain !== null && h.wind !== null && h.rain < 30 && h.wind < 15 && istHour(h.at) >= 6 && istHour(h.at) < 18;
    const start = hours.findIndex((_, i) => i + 3 <= hours.length && hours.slice(i, i + 3).every(ok));
    const bestWindow = start < 0 ? null
      : `${istTime.format(hours[start].at)} - ${istTime.format(hours[start].at + 3 * 3600_000)} IST`;
    const maxRain = Math.max(...hours.map((h) => h.rain ?? 0));
    return {
      available: true,
      summary: bestWindow
        ? `Spray in ${bestWindow}. Highest rain chance in the next 48h: ${maxRain}%.`
        : `No calm, dry window in the next 48h (rain chance up to ${maxRain}%). Postpone spraying.`,
      bestWindow,
      maxRainProbability: maxRain,
    };
  },
  fallback: {
    available: false,
    summary: 'Weather unavailable. Do not spray if rain or strong wind is expected.',
    bestWindow: null,
    maxRainProbability: null,
  },
};

const dosageInput = z.object({
  dosePerAcre: z.number().positive(),
  unit: z.enum(['g', 'ml']),
  acres: z.number().positive().max(100),
  pricePerUnit: z.number().nonnegative(),
});
const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateDosage(input: z.infer<typeof dosageInput>) {
  const { dosePerAcre, unit, acres, pricePerUnit } = dosageInput.parse(input);
  const totalQuantity = round2(dosePerAcre * acres);
  // 200 litres of spray water per acre.
  return { totalQuantity, unit, estimatedCost: round2(totalQuantity * pricePerUnit), waterLitres: round2(200 * acres) };
}

const dosage: Tool = {
  risk: 'low',
  input: dosageInput,
  output: z.object({ totalQuantity: z.number(), unit: z.enum(['g', 'ml']), estimatedCost: z.number(), waterLitres: z.number() }),
  async buildInput({ steps, understood }) {
    const lookup = steps.find((s) => s.tool === 'lookup_treatment' && s.status === 'done');
    const t = treatmentOutput.safeParse(lookup?.output);
    if (!t.success || !t.data.found) return null;
    const { dosePerAcre, unit, pricePerUnit } = t.data;
    return { dosePerAcre, unit, acres: understood.acres, pricePerUnit };
  },
  execute: async (input) => calculateDosage(input),
  fallback: { note: 'Dosage could not be calculated. Ask an agriculture officer.' },
};

const notifyOfficer: Tool = {
  risk: 'high',
  input: z.object({ summary: z.string().min(1), farmerPhone: z.string().regex(/^\d{10}$/) }),
  output: z.object({ escalationId: z.string(), status: z.literal('sent') }),
  async buildInput({ understood: u, user }) {
    const summary =
      `${user.name} (${u.district}), ${u.acres} acre(s). Crop: ${u.crop}. Likely disease: ${u.disease}. ` +
      `Severity: ${u.severity}. Symptoms: ${u.symptoms.join(', ') || 'not given'}.`;
    return { summary, farmerPhone: user.phone };
  },
  async execute({ summary, farmerPhone }, { db, runId, stepId, userId }) {
    // Second line of defence: only for an approved step of a run that is still running.
    // 'for share' makes a concurrent cancel wait, or makes this insert see it.
    await db.query(
      `insert into escalations (run_id, step_id, user_id, summary, farmer_phone)
       select r.id, s.id, $3::uuid, $4::text, $5::text from run_steps s join runs r on r.id = s.run_id
       where s.id = $2 and r.id = $1 and s.approved_at is not null and r.status = 'running'
       for share of r
       on conflict (step_id) do nothing`,
      [runId, stepId, userId, summary, farmerPhone],
    );
    const [row] = await db.query('select id from escalations where step_id = $1', [stepId]);
    if (!row) throw new ToolError('Escalation was not approved or the run was stopped');
    return { escalationId: row.id, status: 'sent' };
  },
  fallback: { status: 'not_sent' },
};

export const TOOLS: Record<ToolName, Tool> = {
  lookup_treatment: lookupTreatment,
  get_spray_window: sprayWindow,
  calculate_dosage: dosage,
  notify_agri_officer: notifyOfficer,
};
