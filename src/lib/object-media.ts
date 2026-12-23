import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export type MediaKind = "product" | "brand" | "gallery" | "field-shop";
export type MediaPayload = Readonly<{ bytes: Uint8Array; mime: string; checksum: string }>;

export interface ObjectMediaStore {
  put(key: string, bytes: Uint8Array, mime: string): Promise<MediaPayload>;
  get(key: string): Promise<MediaPayload | null>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export function stableMediaKey(kind: MediaKind, id: string): string {
  const normalized = id.trim();
  if (!normalized || normalized.length > 160 || normalized.includes("\0") || /[\\/]/.test(normalized)) {
    throw new Error("INVALID_MEDIA_KEY");
  }
  return `zawada/media/${kind}/${normalized.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
}

export function mediaChecksum(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function rootPath() {
  const root = process.env.OBJECT_MEDIA_ROOT;
  if (!root) return null;
  return path.resolve(root);
}

function safeFilePath(root: string, key: string) {
  if (!/^zawada\/media\/(?:product|brand|gallery|field-shop)\/[a-zA-Z0-9._-]+$/.test(key)) {
    throw new Error("INVALID_MEDIA_OBJECT_KEY");
  }
  const target = path.resolve(root, key);
  if (target !== path.resolve(root) && !target.startsWith(`${path.resolve(root)}${path.sep}`)) {
    throw new Error("MEDIA_PATH_TRAVERSAL");
  }
  return target;
}

class FilesystemObjectMediaStore implements ObjectMediaStore {
  constructor(private readonly root: string) {}

  async put(key: string, bytes: Uint8Array, mime: string): Promise<MediaPayload> {
    const target = safeFilePath(this.root, key);
    await mkdir(path.dirname(target), { recursive: true });
    const checksum = mediaChecksum(bytes);
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, bytes, { mode: 0o600, flag: "wx" });
    await rename(temp, target);
    await writeFile(`${target}.sha256`, `${checksum}  ${path.basename(target)}\n`, { mode: 0o600, flag: "w" });
    await writeFile(`${target}.mime`, `${mime}\n`, { mode: 0o600, flag: "w" });
    return { bytes, mime, checksum };
  }

  async get(key: string): Promise<MediaPayload | null> {
    const target = safeFilePath(this.root, key);
    try {
      const [bytes, mimeText, checksumText] = await Promise.all([
        readFile(target),
        readFile(`${target}.mime`, "utf8"),
        readFile(`${target}.sha256`, "utf8"),
      ]);
      const mime = mimeText.trim();
      const checksum = checksumText.trim().split(/\s+/)[0];
      if (mediaChecksum(bytes) !== checksum) throw new Error("MEDIA_CHECKSUM_MISMATCH");
      return { bytes: new Uint8Array(bytes), mime, checksum };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const target = safeFilePath(this.root, key);
    try {
      await stat(target);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const target = safeFilePath(this.root, key);
    await Promise.all([
      unlink(target).catch(error => { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }),
      unlink(`${target}.mime`).catch(error => { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }),
      unlink(`${target}.sha256`).catch(error => { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }),
    ]);
  }
}

export function createObjectMediaStore(env: NodeJS.ProcessEnv = process.env): ObjectMediaStore | null {
  const root = env.OBJECT_MEDIA_ROOT;
  return root ? new FilesystemObjectMediaStore(path.resolve(root)) : null;
}
