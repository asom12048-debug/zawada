export type BoundedJsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413; code: string };

/**
 * Read and parse JSON while enforcing the byte limit on the actual request
 * stream. Content-Length is an early rejection hint, never the only limit.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number,
  tooLargeCode: string,
): Promise<BoundedJsonBodyResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || !tooLargeCode.trim()) {
    throw new RangeError("A positive byte limit and non-empty size error code are required");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^[0-9]+$/.test(declaredLength)) return { ok: false, status: 400, code: "VALIDATION_ERROR" };
    if (Number(declaredLength) > maxBytes) return { ok: false, status: 413, code: tooLargeCode };
  }

  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400, code: "VALIDATION_ERROR" };

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, status: 413, code: tooLargeCode };
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return { ok: true, value: JSON.parse(body) as unknown };
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, status: 400, code: "VALIDATION_ERROR" };
  } finally {
    reader.releaseLock();
  }
}
