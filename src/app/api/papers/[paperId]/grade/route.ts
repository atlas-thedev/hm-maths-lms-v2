import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/i18n/server";
import { getSession, isStaffRole } from "@/lib/auth";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  const [t, paperText] = await Promise.all([getT("admin.papers.marking"), getT("portal.weeklyPaper")]);
  if (!UUID_RE.test(paperId)) return json({ error: paperText("invalid") }, 400);

  const { user, profile } = await getSession();
  if (!user || !profile || !isStaffRole(profile.role)) return json({ error: paperText("signIn") }, 403);

  try {
    const fd = await req.formData();
    const submissionId = String(fd.get("submissionId") ?? "");
    const marksRaw = Number(fd.get("marks"));
    const feedback = String(fd.get("feedback") ?? "").trim().slice(0, 500) || null;
    const markedPdfFile = fd.get("markedPdf") as File | null;

    if (!UUID_RE.test(submissionId)) return json({ error: paperText("invalid") }, 400);

    const ctx = await asService(async (c) => {
      const paper = (await c.query("SELECT id, title, total_marks FROM public.papers WHERE id = $1", [paperId])).rows[0];
      const sub = (await c.query("SELECT * FROM public.paper_submissions WHERE id = $1 AND paper_id = $2", [submissionId, paperId])).rows[0];
      return { paper, sub };
    });

    if (!ctx.paper || !ctx.sub || ctx.sub.status === "in_progress") return json({ error: t("notFound") }, 404);
    const total = Number(ctx.paper.total_marks);
    if (!Number.isFinite(marksRaw) || marksRaw < 0 || marksRaw > total) {
      return json({ error: t("marksRange", { total }) }, 400);
    }
    const marks = Math.round(marksRaw * 100) / 100;

    let markedPdfPath: string | null = ctx.sub.marked_pdf_path ?? null;
    if (markedPdfFile && markedPdfFile.size > 0) {
      const bytes = new Uint8Array(await markedPdfFile.arrayBuffer());
      const targetPath = `${ctx.sub.student_id}/${paperId}/marked-${Date.now()}.pdf`;
      const { error: upErr } = await createAdminClient()
        .storage.from("answer-sheets")
        .upload(targetPath, bytes, { contentType: "application/pdf", upsert: true });
      if (upErr) return json({ error: paperText("failed") }, 500);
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
        [marks, feedback, markedPdfPath, user.id, submissionId]
      );

      // Save into paper_marks under mode = 'online' (separate Online leaderboard category!)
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

      // Notify student that their marked paper PDF & marks are ready
      await c.query(
        `INSERT INTO public.notifications (user_id, kind, title, body, link)
         VALUES ($1, 'update', $2, $3, $4)`,
        [
          ctx.sub.student_id,
          paperText("graded") + " · " + ctx.paper.title,
          t("saved", { n: marks, total }) + (markedPdfPath ? " " + paperText("markedPdf") : ""),
          `/dashboard/papers/${paperId}`,
        ]
      ).catch(() => {});
    });

    return json({ ok: true, marks, markedPdfPath });
  } catch (e: any) {
    console.error("[paper-grade]", e);
    return json({ error: t("saveError") }, 500);
  }
}
