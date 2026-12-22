export type IdempotencyAttempt = { signature: string; key: string };

function isAttempt(value: unknown): value is IdempotencyAttempt {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.signature === "string"
    && typeof candidate.key === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate.key);
}

export function idempotencyAttemptFor(
  previous: IdempotencyAttempt | null | undefined,
  signature: string,
  createKey: () => string,
): IdempotencyAttempt {
  return isAttempt(previous) && previous.signature === signature
    ? previous
    : { signature, key: createKey() };
}
