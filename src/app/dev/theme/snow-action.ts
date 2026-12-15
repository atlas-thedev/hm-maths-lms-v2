"use server";

import { revalidatePath } from "next/cache";
import { requireDeveloper } from "@/lib/auth";
import { setSnowEnabled } from "@/lib/snow";
import type { ActionState } from "@/lib/types";

export async function saveSnowAction(_prev: ActionState, data: FormData): Promise<ActionState> {
  await requireDeveloper();
  const value = data.get("enabled");
  if (value !== "on" && value !== "off") return { error: "Choose a snowfall setting." };
  try {
    await setSnowEnabled(value === "on");
  } catch {
    return { error: "Could not save the snowfall setting. Check the storage directory." };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: value === "on" ? "Snowfall enabled." : "Snowfall disabled." };
}
