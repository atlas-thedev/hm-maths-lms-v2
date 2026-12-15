import "server-only";
import { cache } from "react";
import { requireOwner, requireUser } from "@/lib/auth";
import { asRole, asService } from "@/lib/db/pg";
import type { ClassRow } from "@/lib/types";

export type AccessRule = { id: string; source: string; target: string; year: number; month: string; enabled: boolean };

export async function listAccessRules() {
  await requireOwner();
  return asService(async c => (await c.query<AccessRule>(
    "select id, source, target, year, month, enabled from public.class_access_rules order by month desc, created_at desc"
  )).rows);
}

type Bonus = { class_id: string; month: string; access_until: string | null; kind: "combo" | "free"; classes: ClassRow };

// The same check as the lesson, video and live-link policies. Cache only within this request.
export const myClassBonuses = cache(async () => {
  const { user, profile } = await requireUser();
  if (profile.role !== "student") return [];
  return asRole({ role: "authenticated", sub: user.id }, async c => (await c.query<Bonus>(`
    with benefits as (
      select ci.class_id, e.month, e.access_until, 'combo' as kind
      from public.enrollments e join public.combo_items ci on ci.combo_id = e.class_id
      where e.student_id = auth.uid() and e.status = 'approved'
        and (e.access_until is null or e.access_until > now())
      union all
      select class_id, month, access_until, 'free' from public.my_class_bonuses()
    ), best as (
      select distinct on (class_id, month) * from benefits
      order by class_id, month, access_until desc nulls first, kind
    )
    select b.class_id, b.month, b.kind,
      to_char(b.access_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as access_until, to_jsonb(cl) as classes
    from best b join public.classes cl on cl.id=b.class_id
    where not exists (
      select 1 from public.enrollments e where e.student_id=auth.uid() and e.class_id=b.class_id
        and e.status='approved' and e.month=b.month
        and (e.access_until is null or e.access_until >= b.access_until)
    ) order by b.month desc`)).rows);
});
