import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createObjectMediaStore, mediaChecksum, stableMediaKey } from "../src/lib/object-media";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

describe("object media storage abstraction", () => {
  it("writes private object files and verifies checksums", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "zawada-media-"));
    roots.push(root);
    const store = createObjectMediaStore({ OBJECT_MEDIA_ROOT: root });
    expect(store).not.toBeNull();
    const key = stableMediaKey("product", "prod_123");
    const bytes = new Uint8Array([137, 80, 78, 71]);
    const written = await store!.put(key, bytes, "image/png");
    expect(written.checksum).toBe(mediaChecksum(bytes));
    expect(await store!.get(key)).toEqual({ bytes, mime: "image/png", checksum: mediaChecksum(bytes) });
  });

  it("rejects traversal and malformed stable keys", () => {
    expect(() => stableMediaKey("product", "../secret")).toThrow("INVALID_MEDIA_KEY");
    expect(() => stableMediaKey("brand", "")).toThrow("INVALID_MEDIA_KEY");
  });

  it("returns null when storage is not configured", () => {
    expect(createObjectMediaStore({})).toBeNull();
  });
});
