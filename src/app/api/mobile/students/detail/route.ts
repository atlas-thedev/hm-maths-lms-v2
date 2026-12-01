import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { currentMonth } from "@/lib/utils";
import { mobileJson, mobileOptions, requireMobileStaff } from "../../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid student ID" }, 400);

  try {
    const data = await asService(async (c) => {
      const [enrRes, attRes, marksRes, classesRes] = await Promise.all([
        c.query(
          `SELECT e.id, e.class_id AS "classId", cl.title AS "classTitle", e.month, e.status,
                  e.amount, e.access_until AS "accessUntil", e.admin_note AS "adminNote", e.created_at AS "createdAt"
           FROM public.enrollments e
           JOIN public.classes cl ON cl.id = e.class_id
           WHERE e.student_id = $1
           ORDER BY e.month DESC, e.created_at DESC
           LIMIT 30`,
          [id]
        ),
        c.query(
          `SELECT a.id, a.day::text, a.scanned_at AS "scannedAt", a.method, cl.title AS "classTitle"
           FROM public.attendance a
           LEFT JOIN public.classes cl ON cl.id = a.class_id
           WHERE a.student_id = $1
           ORDER BY a.scanned_at DESC
           LIMIT 15`,
          [id]
        ),
        c.query(
          `SELECT m.paper_id AS "paperId", p.title, p.paper_date AS "paperDate", p.total_marks AS "totalMarks",
                  m.marks, m.mode, m.remark
           FROM public.paper_marks m
           JOIN public.papers p ON p.id = m.paper_id
           WHERE m.student_id = $1
           ORDER BY p.paper_date DESC
           LIMIT 15`,
          [id]
        ),
        c.query(
          `SELECT id, title, class_type AS "classType", target_year AS "targetYear", fee
           FROM public.classes
           WHERE is_active = true
           ORDER BY target_year DESC NULLS LAST, title ASC`
        ),
      ]);

      return {
        enrollments: enrRes.rows.map((r) => ({ ...r, amount: r.amount === null ? null : Number(r.amount) })),
        attendance: attRes.rows,
        paperMarks: marksRes.rows.map((r) => ({ ...r, marks: Number(r.marks), totalMarks: Number(r.totalMarks) })),
        classes: classesRes.rows.map((r) => ({ ...r, fee: Number(r.fee ?? 0) })),
      };
    });

    return mobileJson(data);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load student details" }, 500);
  }
}

/** Record Cash / Hall payment or Grant Manual Access for a student (also unlocks Combo children). */
export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const studentId = String(body?.studentId ?? "");
    const classId = String(body?.classId ?? "");
    const month = MONTH_RE.test(String(body?.month ?? "")) ? String(body.month) : currentMonth();
    const days = Math.min(365, Math.max(1, Number(body?.days) || 40));
    const amountRaw = body?.amount === "" || body?.amount === null || body?.amount === undefined ? null : Number(body.amount);
    const amount = amountRaw !== null && Number.isFinite(amountRaw) && amountRaw >= 0 ? amountRaw : null;
    const note = String(body?.note ?? "").trim().slice(0, 200) || (amount && amount > 0 ? "Cash payment at hall" : "Admin granted access");

    if (!UUID_RE.test(studentId) || !UUID_RE.test(classId)) {
      return mobileJson({ error: "Select a valid student and class." }, 400);
    }

    const accessUntil = new Date(Date.now() + days * 86_400_000).toISOString();

    await asService(async (c) => {
      await c.query(
        `INSERT INTO public.enrollments (student_id, class_id, month, status, amount, admin_note, access_until, reviewed_by, reviewed_at)
         VALUES ($1, $2, $3, 'approved', $4, $5, $6, $7, now())
         ON CONFLICT (student_id, class_id, month) DO UPDATE
           SET status = 'approved',
               amount = COALESCE(EXCLUDED.amount, enrollments.amount),
               admin_note = EXCLUDED.admin_note,
               access_until = EXCLUDED.access_until,
               reviewed_by = EXCLUDED.reviewed_by,
               reviewed_at = now()`,
        [studentId, classId, month, amount, note, accessUntil, staff.user.id]
      );

      // Unlock child classes if this is a Combo pack
      const items = (await c.query("SELECT class_id FROM public.combo_items WHERE combo_id = $1", [classId])).rows;
      for (const item of items) {
        await c.query(
          `INSERT INTO public.enrollments (student_id, class_id, month, status, amount, admin_note, access_until, reviewed_by, reviewed_at)
           VALUES ($1, $2, $3, 'approved', 0, $4, $5, $6, now())
           ON CONFLICT (student_id, class_id, month) DO UPDATE
             SET status = 'approved', access_until = EXCLUDED.access_until, reviewed_by = EXCLUDED.reviewed_by, reviewed_at = now()`,
          [studentId, item.class_id, month, `Combo Pack (${classId})`, accessUntil, staff.user.id]
        );
      }
    });

    return mobileJson({ ok: true, message: "Class access approved & unlocked!" });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to grant access" }, 500);
  }
}
