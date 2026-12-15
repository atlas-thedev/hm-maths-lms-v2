import "server-only";
import type { PoolClient } from "pg";
import { asRole } from "@/lib/db/pg";

type Enrollment = {
  id: string;
  class_id: string;
  student_id: string;
  month: string;
  status: string;
  admin_note: string | null;
};

// A class/month can have only one enrollment. Only refresh copies we created
// for this exact combo. Direct payments, pending slips, other combos and study
// packs keep their own terms. has_class_access also checks the parent directly.
async function syncCombo(c: PoolClient, parent: Enrollment) {
  const marker = `Combo Pack (${parent.class_id})`;
  if (parent.status === "rejected") {
    // Match historical copies even if the owner subsequently edited the combo.
    await c.query(`
      update public.enrollments set access_until = now()
      where student_id = $1 and month = $2 and class_id <> $3
        and status = 'approved' and amount = 0 and pack_order_id is null
        and right(admin_note, length($4::text)) = $4
        and (access_until is null or access_until > now())`,
      [parent.student_id, parent.month, parent.class_id, marker]);
    return;
  }
  const note = parent.admin_note ?? "";
  const prefix = note === "Paid at class (cash)" ? note + " ·" : note.match(/\[(භෞතිකව:[^\]]+|Online)\]/i)?.[0];
  await c.query(`
    insert into public.enrollments as child
      (student_id, class_id, month, status, amount, admin_note, slip_url, bank_ref, access_until, reviewed_by, reviewed_at)
    select e.student_id, ci.class_id, e.month, 'approved', 0, $2, e.slip_url, e.bank_ref, e.access_until, e.reviewed_by, now()
    from public.enrollments e
    join public.classes cl on cl.id = e.class_id and cl.class_type = 'Combo'
    join public.combo_items ci on ci.combo_id = e.class_id
    where e.id = $1 and ci.class_id <> e.class_id
    order by ci.class_id
    on conflict (student_id, class_id, month) do update set
      access_until = excluded.access_until, admin_note = excluded.admin_note,
      slip_url = excluded.slip_url, bank_ref = excluded.bank_ref,
      reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at
    where child.status = 'approved' and child.amount = 0 and child.pack_order_id is null
      and right(child.admin_note, length($3::text)) = $3`,
    [parent.id, [prefix, marker].filter(Boolean).join(" "), marker]);
}

export function reviewEnrollment(staffId: string, id: string, decision: "approved" | "rejected", note: string | null) {
  return asRole({ role: "authenticated", sub: staffId }, async c => {
    const reason = note || (decision === "rejected" ? "Slip unclear or amount incorrect. Please re-upload." : null);
    const { rows } = await c.query<Enrollment>(`
      update public.enrollments set status = $2, admin_note = coalesce($3, admin_note),
        reviewed_by = auth.uid(), reviewed_at = now()
      where id = $1 and public.is_admin()
      returning id, student_id, class_id, month, status, admin_note`, [id, decision, reason]);
    if (!rows[0]) throw new Error("Enrollment unavailable");
    await syncCombo(c, rows[0]);
  });
}

type Grant = { studentId: string; classId: string; month: string; amount: number | null; note: string; accessUntil: string };

export function grantEnrollment(staffId: string, grant: Grant) {
  return asRole({ role: "authenticated", sub: staffId }, async c => {
    const { studentId, classId, month, amount, note, accessUntil } = grant;
    const { rows } = await c.query<Enrollment>(`
      insert into public.enrollments as e
        (student_id, class_id, month, status, amount, admin_note, access_until, reviewed_by, reviewed_at)
      select $1, $2, $3, 'approved', $4, $5, $6, auth.uid(), now() where public.is_admin()
      on conflict (student_id, class_id, month) do update set
        status = 'approved', amount = coalesce(excluded.amount, e.amount),
        admin_note = excluded.admin_note, access_until = excluded.access_until,
        reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at
      returning id, student_id, class_id, month, status, admin_note`,
      [studentId, classId, month, amount, note, accessUntil]);
    if (!rows[0]) throw new Error("Enrollment unavailable");
    await syncCombo(c, rows[0]);
  });
}
