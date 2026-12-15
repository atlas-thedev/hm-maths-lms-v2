"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { requireOwner } from "@/lib/auth";
import { asService } from "@/lib/db/pg";
import { currentMonth } from "@/lib/utils";
import type { ActionState } from "@/lib/types";

const command = z.union([
  z.object({ action: z.literal("create"), source: z.string().uuid(), target: z.string().uuid(), month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/) }),
  z.object({ action: z.enum(["pause", "resume", "delete"]), id: z.string().uuid() }),
]);

export async function changeAccessRule(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireOwner();
  const t = await getT("admin.accessRules");
  const parsed = command.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: t("invalid") };
  const input = parsed.data;
  if (input.action === "create" && (input.source === input.target || input.month < currentMonth())) return { error: t("invalid") };
  try {
    const changed = await asService(async c => {
      if (input.action === "create") {
        return c.query(`insert into public.class_access_rules (source, target, year, month)
          select s.id, d.id, s.target_year, $3
          from public.classes s join public.classes d on d.target_year=s.target_year
          where s.id=$1 and d.id=$2 and s.is_active and d.is_active
            and not s.is_free and not d.is_free and d.class_type <> 'Combo'
          on conflict (month, source, target) do nothing`, [input.source, input.target, input.month]);
      }
      if (input.action === "delete") return c.query("delete from public.class_access_rules where id=$1", [input.id]);
      return c.query("update public.class_access_rules set enabled=$2 where id=$1 and month >= $3",
        [input.id, input.action === "resume", currentMonth()]);
    });
    if (!changed.rowCount) return { error: t("invalid") };
  } catch (error) {
    console.error("Class access rule", error);
    return { error: t("failed") };
  }
  revalidatePath("/admin/classes");
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: t("saved") };
}
