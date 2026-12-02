export interface NewItem {
  name: string;
  description: string | null;
  priceCents: number;
}

export class ValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join("; "));
  }
}

export function parseNewItem(body: string | undefined): NewItem {
  let data: unknown;
  try {
    data = JSON.parse(body ?? "");
  } catch {
    throw new ValidationError(["body must be valid JSON"]);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new ValidationError(["body must be a JSON object"]);
  }
  const { name, description, priceCents } = data as Record<string, unknown>;
  const issues: string[] = [];

  if (typeof name !== "string" || name.trim().length === 0 || name.length > 200) {
    issues.push("name must be a non-empty string of at most 200 characters");
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    issues.push("description must be a string");
  }
  if (typeof priceCents !== "number" || !Number.isInteger(priceCents) || priceCents < 0) {
    issues.push("priceCents must be a non-negative integer");
  }
  if (issues.length) throw new ValidationError(issues);

  return {
    name: (name as string).trim(),
    description: (description as string | undefined) ?? null,
    priceCents: priceCents as number,
  };
}

export function parseLimit(raw: string | undefined): number {
  if (raw === undefined) return 20;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 100) {
    throw new ValidationError(["limit must be an integer between 1 and 100"]);
  }
  return n;
}

export function parseId(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) throw new ValidationError(["id must be a positive integer"]);
  return n;
}
