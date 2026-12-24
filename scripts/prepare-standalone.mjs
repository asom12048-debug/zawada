import { access, cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function prepareStandalone(root = process.cwd()) {
  const standalone = path.join(root, ".next", "standalone");
  await access(path.join(standalone, "server.js"));

  const staticSource = path.join(root, ".next", "static");
  const staticTarget = path.join(standalone, ".next", "static");
  await access(staticSource);
  await mkdir(path.dirname(staticTarget), { recursive: true });
  await cp(staticSource, staticTarget, { recursive: true, force: true });

  const publicSource = path.join(root, "public");
  const publicTarget = path.join(standalone, "public");
  try {
    await access(publicSource);
    await cp(publicSource, publicTarget, { recursive: true, force: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code !== "ENOENT") throw error;
  }

  return { standalone, staticTarget, publicTarget };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await prepareStandalone();
  console.log("Standalone release prepared with Next.js static and public assets.");
}
