import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function validateStagingUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("INVALID_STAGING_URL");
  }
  if (
    url.protocol !== "https:" ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("STAGING_URL_MUST_BE_HTTPS_ORIGIN");
  }
  return url.origin;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    process.stdout.write(`${validateStagingUrl(process.argv[2] ?? "")}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "INVALID_STAGING_URL"}\n`);
    process.exitCode = 2;
  }
}
