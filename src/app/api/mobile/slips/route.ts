import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const rows = await asService(async (c) =>
      (await c.query(`
        SELECT e.id, e.student_id AS "studentId", e.month, e.status, e.slip_url AS "slipPath",
               e.amount, e.bank_ref AS "bankRef", e.admin_note AS "adminNote", e.created_at AS "createdAt",
               p.full_name AS "studentName", p.student_id AS "studentCode", p.mobile, p.town,
               cl.title AS "classTitle", cl.fee AS "classFee"
        FROM public.enrollments e
        JOIN public.profiles p ON p.id = e.student_id
        JOIN public.classes cl ON cl.id = e.class_id
        WHERE e.status = 'pending'
        ORDER BY e.created_at ASC
        LIMIT 50
      `)).rows
    );

    const paths = rows.map((r) => r.slipPath).filter(Boolean) as string[];
    const signed = paths.length
      ? (await createAdminClient().storage.from("bank-slips").createSignedUrls(paths, 1800)).data ?? []
      : [];
    const urlMap = new Map(
      signed.map((x) => [
        x.path,
        x.signedUrl.startsWith("http") ? x.signedUrl : `https://hasithamathx.lk${x.signedUrl}`,
      ])
    );

    const slips = rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.studentName,
      studentCode: r.studentCode,
      mobile: r.mobile,
      town: r.town,
      classTitle: r.classTitle,
      classFee: Number(r.classFee ?? 0),
      month: r.month,
      bankRef: r.bankRef,
      adminNote: r.adminNote,
      slipUrl: r.slipPath ? urlMap.get(r.slipPath) ?? null : null,
      createdAt: r.createdAt,
    }));

    return mobileJson({ slips });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to fetch slips" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    const decision = String(body?.decision ?? "");
    const note = body?.note ? String(body.note).trim().slice(0, 300) : null;

    if (!UUID_RE.test(id) || (decision !== "approved" && decision !== "rejected")) {
      return mobileJson({ error: "Invalid request" }, 400);
    }

    await asService(async (c) => {
      const adminNote =
        note ?? (decision === "rejected" ? "Slip unclear or amount incorrect. Please re-upload." : undefined);

      if (adminNote !== undefined) {
        await c.query(
          "UPDATE public.enrollments SET status = $1, admin_note = $2, reviewed_by = $3, reviewed_at = now() WHERE id = $4",
          [decision, adminNote, staff.user.id, id]
        );
      } else {
        await c.query(
          "UPDATE public.enrollments SET status = $1, reviewed_by = $2, reviewed_at = now() WHERE id = $3",
          [decision, staff.user.id, id]
        );
      }

      if (decision === "approved") {
        const enr = (await c.query(
          "SELECT student_id, class_id, month, slip_url, bank_ref, access_until, admin_note FROM public.enrollments WHERE id = $1",
          [id]
        )).rows[0];

        if (enr) {
          const items = (await c.query("SELECT class_id FROM public.combo_items WHERE combo_id = $1", [enr.class_id])).rows;
          const modeTag = String(enr.admin_note ?? "").match(/\[(භෞතිකව:[^\]]+|Online)\]/i)?.[0] ?? "";
          const childNote = [modeTag, `Combo Pack (${enr.class_id})`].filter(Boolean).join(" ");

          for (const item of items) {
            const existing = (await c.query(
              "SELECT id, status, amount FROM public.enrollments WHERE student_id = $1 AND class_id = $2 AND month = $3",
              [enr.student_id, item.class_id, enr.month]
            )).rows[0];

            if (existing && existing.status === "approved" && Number(existing.amount ?? 0) > 0) {
              await c.query("UPDATE public.enrollments SET access_until = $1 WHERE id = $2", [enr.access_until, existing.id]);
            } else {
              await c.query(
                `INSERT INTO public.enrollments (student_id, class_id, month, status, amount, slip_url, bank_ref, access_until, admin_note, reviewed_by, reviewed_at)
                 VALUES ($1, $2, $3, 'approved', 0, $4, $5, $6, $7, $8, now())
                 ON CONFLICT (student_id, class_id, month) DO UPDATE
                 SET status = 'approved', access_until = EXCLUDED.access_until, admin_note = EXCLUDED.admin_note, reviewed_by = $8, reviewed_at = now()`,
                [enr.student_id, item.class_id, enr.month, enr.slip_url, enr.bank_ref, enr.access_until, childNote, staff.user.id]
              );
            }
          }
        }
      }
    });

    return mobileJson({ ok: true, message: decision === "approved" ? "Slip approved!" : "Slip rejected." });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to review slip" }, 500);
  }
}
