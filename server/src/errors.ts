const STATUS = {
  VALIDATION: 400, UNAUTHORIZED: 401, NOT_FOUND: 404, CONFLICT: 409,
  RATE_LIMITED: 429, AI_UNAVAILABLE: 503, INTERNAL: 500,
} as const;
export type ErrorCode = keyof typeof STATUS;

export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
    this.status = STATUS[code];
  }
}

/** A tool failure whose message is safe to show to the farmer. */
export class ToolError extends Error {}
