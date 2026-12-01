import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";
import { mobileJson, mobileOptions, requireMobileStaff } from "../../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const fd = await req.formData();
    const paperId = String(fd.get("paperId") ?? "").trim();
    const submissionId = String(fd.get("submissionId") ?? "").trim();
    const marksRaw = Number(fd.get("marks"));
    const feedback = String(fd.get("feedback") ?? "").trim().slice(0, 500) || null;
    const markedPdfFile = fd.get("markedPdf") as File | null;

    if (!UUID_RE.test(paperId) || !UUID_RE.test(submissionId)) {
      return mobileJson({ error: "Invalid paper or submission ID" }, 400);
    }

    const ctx = await asService(async (c) => {
      const paper = (await c.query("SELECT id, title, total_marks FROM public.papers WHERE id = $1", [paperId])).rows[0];
      const sub = (await c.query("SELECT * FROM public.paper_submissions WHERE id = $1 AND paper_id = $2", [submissionId, paperId])).rows[0];
      return { paper, sub };
    });

    if (!ctx.paper || !ctx.sub) return mobileJson({ error: "Submission not found" }, 404);
    const total = Number(ctx.paper.total_marks);
    if (!Number.isFinite(marksRaw) || marksRaw < 0 || marksRaw > total) {
      return mobileJson({ error: `Marks must be between 0 and ${total}.` }, 400);
    }
    const marks = Math.round(marksRaw * 100) / 100;

    let markedPdfPath: string | null = ctx.sub.marked_pdf_path ?? null;
    if (markedPdfFile && markedPdfFile.size > 0) {
      const bytes = new Uint8Array(await markedPdfFile.arrayBuffer());
      const targetPath = `${ctx.sub.student_id}/${paperId}/marked-${Date.now()}.pdf`;
      const { error: upErr } = await createAdminClient()
        .storage.from("answer-sheets")
        .upload(targetPath, bytes, { contentType: "application/pdf", upsert: true });
      if (upErr) return mobileJson({ error: `Upload failed: ${upErr.message}` }, 500);
      markedPdfPath = targetPath;
    }

    await asService(async (c) => {
      await c.query(
        `UPDATE public.paper_submissions
            SET status = 'graded',
                marks = $1,
                feedback = $2,
                marked_pdf_path = $3,
                graded_by = $4,
                graded_at = now(),
                updated_at = now()
          WHERE id = $5`,
        [marks, feedback, markedPdfPath, staff.user.id, submissionId]
      );

      await c.query(
        `INSERT INTO public.paper_marks (paper_id, student_id, marks, remark, mode, marked_pdf_path, updated_at)
         VALUES ($1, $2, $3, $4, 'online', $5, now())
         ON CONFLICT (paper_id, student_id) DO UPDATE
           SET marks = EXCLUDED.marks,
               remark = EXCLUDED.remark,
               mode = 'online',
               marked_pdf_path = EXCLUDED.marked_pdf_path,
               updated_at = now()`,
        [paperId, ctx.sub.student_id, marks, feedback ? feedback.slice(0, 200) : null, markedPdfPath]
      );

      await c.query(
        `INSERT INTO public.notifications (user_id, kind, title, body, link)
         VALUES ($1, 'update', $2, $3, $4)`,
        [
          ctx.sub.student_id,
          `Paper Marked: ${ctx.paper.title}`,
          `You scored ${marks}/${total}.${markedPdfPath ? " Your marked PDF is ready to download." : ""}`,
          `/dashboard/papers/${paperId}`,
        ]
      ).catch(() => {});
    });

    return mobileJson({ ok: true, marks, message: `Saved ${marks}/${total} & sent to student!` });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to grade submission" }, 500);
  }
}
