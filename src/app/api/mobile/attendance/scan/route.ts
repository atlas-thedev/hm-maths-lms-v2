import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { verifyQrToken } from "@/lib/qr";
import { createAdminClient } from "@/lib/db/admin";
import { normalizeMobile, toStudentId } from "@/lib/utils";
import { mobileJson, mobileOptions, requireMobileStaff } from "../../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "confirm");

    if (action === "undo") {
      const attendanceId = String(body?.attendanceId ?? "");
      if (!UUID_RE.test(attendanceId)) return mobileJson({ ok: false, error: "Invalid attendance ID" }, 400);
      await asService(async (c) => {
        await c.query("DELETE FROM public.attendance WHERE id = $1", [attendanceId]);
      });
      return mobileJson({ ok: true });
    }

    const raw = String(body?.code ?? "").trim().slice(0, 200);
    const method: "qr" | "manual" = body?.method === "manual" ? "manual" : "qr";
    const classId = body?.classId && UUID_RE.test(String(body.classId)) ? String(body.classId) : null;
    const isPreview = action === "preview";

    if (!raw) return mobileJson({ ok: false, error: "Enter a student ID, mobile, or scan QR" }, 400);
    if (!classId) return mobileJson({ ok: false, error: "Please select a class first" }, 400);

    let studentId: string | null = verifyQrToken(raw);
    if (!studentId && method === "manual") {
      const sid = toStudentId(raw);
      const mobile = /^\d{8}$/.test(sid) ? null : normalizeMobile(raw);
      if (/^\d{8}$/.test(sid) || mobile) {
        const rows = await asService(async (c) =>
          (await c.query(
            "SELECT id FROM public.profiles WHERE role = 'student' AND (student_id = $1 OR mobile = $2) LIMIT 1",
            [sid, mobile]
          )).rows
        );
        studentId = rows[0]?.id ?? null;
      }
    }

    if (!studentId || !UUID_RE.test(studentId)) {
      return mobileJson({ ok: false, error: method === "qr" ? "Invalid student QR code" : "Student not found" }, 404);
    }

    const result = await asService(async (c) => {
      const p = (await c.query(
        `SELECT id, full_name, student_id, avatar_path, mobile, whatsapp, guardian_mobile,
                al_year, attempt, town, school, district, city, role
         FROM public.profiles WHERE id = $1`,
        [studentId]
      )).rows[0];
      if (!p || p.role !== "student") return null;

      const existing = (await c.query(
        `SELECT id, scanned_at FROM public.attendance
         WHERE student_id = $1 AND day = (now() at time zone 'Asia/Colombo')::date
           AND (coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid)) = $2::uuid
         LIMIT 1`,
        [studentId, classId]
      )).rows[0];

      let attendanceId: string | null = existing?.id ?? null;
      let at: string | null = existing?.scanned_at ?? null;
      let already = Boolean(existing);

      if (!isPreview && !existing) {
        const ins = (await c.query(
          `INSERT INTO public.attendance (student_id, scanned_by, method, class_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (student_id, day, (coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid))) DO NOTHING
           RETURNING id, scanned_at`,
          [studentId, staff.user.id, method, classId]
        )).rows[0];
        if (ins) {
          attendanceId = ins.id;
          at = ins.scanned_at;
          already = false;
        } else {
          already = true;
        }
      }

      const papers = (await c.query(
        `SELECT p.id, p.title, p.paper_date AS date, p.total_marks AS total,
                m.marks, m.remark
         FROM public.papers p
         LEFT JOIN public.paper_marks m ON m.paper_id = p.id AND m.student_id = $1
         ORDER BY p.paper_date DESC
         LIMIT 5`,
        [studentId]
      )).rows;

      return { p, already, at, attendanceId, papers };
    });

    if (!result) return mobileJson({ ok: false, error: "Student not found" }, 404);

    let photoUrl: string | null = null;
    if (result.p.avatar_path) {
      const signed = await createAdminClient().storage.from("avatars").createSignedUrl(result.p.avatar_path, 3600);
      if (signed.data?.signedUrl) {
        photoUrl = signed.data.signedUrl.startsWith("http")
          ? signed.data.signedUrl
          : `https://hasithamathx.lk${signed.data.signedUrl}`;
      }
    }

    return mobileJson({
      ok: true,
      preview: isPreview,
      already: result.already,
      at: result.at,
      attendanceId: result.attendanceId,
      student: {
        id: result.p.id,
        name: result.p.full_name,
        studentId: result.p.student_id,
        photo: photoUrl,
        mobile: result.p.mobile,
        whatsapp: result.p.whatsapp,
        alYear: result.p.al_year,
        town: result.p.town,
        school: result.p.school,
      },
      papers: result.papers,
    });
  } catch (e: any) {
    return mobileJson({ ok: false, error: e?.message || "Scan failed" }, 500);
  }
}
