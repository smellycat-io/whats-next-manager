import { badRequest } from "./errors";

/**
 * The request body as a plain object of optional fields. Express 5 leaves
 * `req.body` undefined when a request has no body.
 */
export function bodyOf<T extends object>(body: unknown): Partial<T> {
  return (body ?? {}) as Partial<T>;
}

/**
 * The listed fields that are present on `body` — what a PUT should write.
 * Fields left out of the request are left unchanged; anything not listed
 * is ignored, so a client can't write keys a route doesn't own.
 */
export function pickDefinedFields<T extends object>(
  body: Partial<T>,
  fields: readonly (keyof T & string)[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    if (body[field] !== undefined) picked[field] = body[field];
  }
  return picked;
}

/**
 * Rejects a value outside `allowed` with a 400 naming the field. Absent
 * values pass, so optional fields only need checking when sent.
 */
export function assertOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldName: string,
): asserts value is T | undefined {
  if (value !== undefined && !allowed.includes(value as T)) {
    throw badRequest(`${fieldName} must be one of: ${allowed.join(", ")}`);
  }
}

/** The most ids a saved order holds (a list's, an epic's, a place's epics): about 200 KB, well inside one item. */
export const MAX_ORDERED_IDS = 5000;

/**
 * A list of ids from a request, without repeats: at most `max` of them, and
 * only ones in `allowed` when it's given. Anything else is rejected with
 * `message`, which says what the list must be.
 */
export function idListOf(value: unknown, message: string, { max = Infinity, allowed }: { max?: number; allowed?: readonly string[] } = {}): string[] {
  if (!Array.isArray(value) || value.length > max || value.some((id) => typeof id !== "string" || (allowed !== undefined && !allowed.includes(id)))) throw badRequest(message);
  return [...new Set(value as string[])];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Rejects a value that isn't a `YYYY-MM-DD` date. Absent values pass. */
export function assertIsoDate(value: unknown, fieldName: string): asserts value is string | undefined {
  if (value !== undefined && (typeof value !== "string" || !ISO_DATE.test(value))) {
    throw badRequest(`${fieldName} must be a date in YYYY-MM-DD form`);
  }
}

/** Rejects a value that isn't a finite number of zero or more. Absent values pass. */
export function assertNonNegativeNumber(
  value: unknown,
  fieldName: string,
): asserts value is number | undefined {
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
    throw badRequest(`${fieldName} must be a number of zero or more`);
  }
}

/** Rejects a value that isn't a whole number from min to max. Absent values pass. */
export function assertIntegerInRange(
  value: unknown,
  min: number,
  max: number,
  fieldName: string,
): asserts value is number | undefined {
  if (value !== undefined && (!Number.isInteger(value) || (value as number) < min || (value as number) > max)) {
    throw badRequest(`${fieldName} must be a whole number from ${min} to ${max}`);
  }
}
