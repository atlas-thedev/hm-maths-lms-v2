import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { mobileJson, mobileOptions, requireMobileStaff } from "../../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const classId = req.nextUrl.searchParams.get("classId") ?? "";
  try {
    const rows = await asService(async (c) =>
      (await c.query(
        `SELECT a.id, a.student_id AS "studentId", a.class_id AS "classId", a.method, a.scanned_at AS "scannedAt",
                p.full_name AS "studentName", p.student_id AS "studentCode", p.mobile, p.town,
                cl.title AS "classTitle"
         FROM public.attendance a
         JOIN public.profiles p ON p.id = a.student_id
         LEFT JOIN public.classes cl ON cl.id = a.class_id
         WHERE a.day = (now() AT TIME ZONE 'Asia/Colombo')::date
           AND ($1 = '' OR a.class_id::text = $1)
         ORDER BY a.scanned_at DESC
         LIMIT 200`,
        [UUID_RE.test(classId) ? classId : ""]
      )).rows
    );
    return mobileJson({ attendance: rows });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load attendance" }, 500);
  }
}

export async function DELETE(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid attendance ID" }, 400);

  try {
    await asService(async (c) => {
      await c.query("DELETE FROM public.attendance WHERE id = $1", [id]);
    });
    return mobileJson({ ok: true, message: "Attendance entry removed." });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to delete attendance" }, 500);
  }
}
