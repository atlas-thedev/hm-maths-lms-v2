import "server-only";
import { cache } from "react";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { STORAGE_DIR } from "@/lib/db/storage";

// Shared across the web workers and releases, outside every public storage bucket.
const disabled = path.join(STORAGE_DIR, ".snow-disabled");

export const snowEnabled = cache(async () => {
  try {
    await access(disabled);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
});

export async function setSnowEnabled(enabled: boolean) {
  if (enabled) return rm(disabled, { force: true });
  await mkdir(STORAGE_DIR, { recursive: true });
  await writeFile(disabled, "", { mode: 0o600 });
}
