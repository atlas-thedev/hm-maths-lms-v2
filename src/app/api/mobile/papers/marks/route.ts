import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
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
    const action = String(body?.action ?? "save");
    const paperId = String(body?.paperId ?? "").trim();
    if (!UUID_RE.test(paperId)) return mobileJson({ error: "Invalid paper ID" }, 400);

    if (action === "delete") {
      const studentId = String(body?.studentId ?? "").trim();
      if (!UUID_RE.test(studentId)) return mobileJson({ error: "Invalid student ID" }, 400);
      await asService(async (c) => {
        await c.query("DELETE FROM public.paper_marks WHERE paper_id = $1 AND student_id = $2", [paperId, studentId]);
      });
      return mobileJson({ ok: true, message: "Mark removed." });
    }

    // Resolve student by studentId UUID OR by QR/code/mobile/ID string
    let studentId = String(body?.studentId ?? "").trim();
    const codeRaw = String(body?.code ?? "").trim();

    const result = await asService(async (c) => {
      const paper = (await c.query("SELECT id, title, total_marks FROM public.papers WHERE id = $1", [paperId])).rows[0];
      if (!paper) return { error: "Paper not found", status: 404 as const };

      let student: any = null;
      if (UUID_RE.test(studentId)) {
        student = (await c.query("SELECT id, full_name, student_id, town FROM public.profiles WHERE id = $1", [studentId])).rows[0];
      } else if (codeRaw) {
        let cleaned = codeRaw;
        const qrMatch = cleaned.match(/student[=/:]([A-Za-z0-9-]+)/i);
        if (qrMatch) cleaned = qrMatch[1]!;
        const sid = toStudentId(cleaned);
        const mob = normalizeMobile(cleaned);
        if (UUID_RE.test(cleaned)) {
          student = (await c.query("SELECT id, full_name, student_id, town FROM public.profiles WHERE id = $1", [cleaned])).rows[0];
        } else {
          student = (
            await c.query(
              `SELECT id, full_name, student_id, town FROM public.profiles
               WHERE role = 'student' AND (student_id = $1 OR ($2::text IS NOT NULL AND mobile = $2))
               LIMIT 1`,
              [sid, mob]
            )
          ).rows[0];
        }
      }

      if (!student) return { error: "Student not found.", status: 404 as const };

      if (action === "lookup") {
        const existing = (
          await c.query("SELECT marks, remark, mode FROM public.paper_marks WHERE paper_id = $1 AND student_id = $2", [
            paperId,
            student.id,
          ])
        ).rows[0];
        return {
          status: 200 as const,
          data: {
            ok: true,
            student: { id: student.id, name: student.full_name, studentCode: student.student_id, town: student.town },
            existing: existing ? { marks: Number(existing.marks), remark: existing.remark, mode: existing.mode } : null,
          },
        };
      }

      const total = Number(paper.total_marks);
      const marksRaw = Number(body?.marks);
      if (!Number.isFinite(marksRaw) || marksRaw < 0 || marksRaw > total) {
        return { error: `Marks must be between 0 and ${total}.`, status: 400 as const };
      }
      const marks = Math.round(marksRaw * 100) / 100;
      const remark = String(body?.remark ?? "").trim().slice(0, 200) || null;

      await c.query(
        `INSERT INTO public.paper_marks (paper_id, student_id, marks, remark, mode, updated_at)
         VALUES ($1, $2, $3, $4, 'physical', now())
         ON CONFLICT (paper_id, student_id) DO UPDATE
           SET marks = EXCLUDED.marks,
               remark = EXCLUDED.remark,
               mode = 'physical',
               updated_at = now()`,
        [paperId, student.id, marks, remark]
      );

      return {
        status: 200 as const,
        data: {
          ok: true,
          message: `Saved ${marks}/${total} for ${student.full_name}`,
          student: { id: student.id, name: student.full_name, studentCode: student.student_id },
          marks,
        },
      };
    });

    if ("error" in result) return mobileJson({ error: result.error }, result.status);
    return mobileJson(result.data, result.status);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to save mark" }, 500);
  }
}
