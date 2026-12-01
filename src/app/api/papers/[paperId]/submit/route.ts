import { NextResponse, type NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { getSession } from "@/lib/auth";
import { asService } from "@/lib/db/pg";
import { safeObjectPath } from "@/lib/db/storage";
import { createAdminClient } from "@/lib/db/admin";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function mergePagesToPdf(pagePaths: string[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const rel of pagePaths) {
    const full = safeObjectPath("answer-sheets", rel);
    if (!full) continue;
    const bytes = await readFile(full);
    const lower = rel.toLowerCase();
    if (lower.endsWith(".pdf")) {
      const src = await PDFDocument.load(bytes);
      const copied = await pdf.copyPages(src, src.getPageIndices());
      copied.forEach((p) => pdf.addPage(p));
    } else if (lower.endsWith(".png")) {
      const img = await pdf.embedPng(bytes);
      const page = pdf.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      // jpg / jpeg (client compresses photos to JPEG before upload)
      const img = await pdf.embedJpg(bytes);
      const page = pdf.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
  }
  return pdf.save();
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  if (!UUID_RE.test(paperId)) return json({ error: "Invalid paper ID" }, 400);

  const { user, profile } = await getSession();
  if (!user || !profile) return json({ error: "Please sign in first." }, 401);

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "");
  if (!["start", "extend", "submit"].includes(action)) return json({ error: "Invalid action" }, 400);

  try {
    const ctx = await asService(async (c) => {
      const paper = (await c.query("SELECT * FROM public.papers WHERE id = $1", [paperId])).rows[0];
      if (!paper || !paper.is_published || !paper.online_enabled) {
        return { error: "Online submission is not enabled for this paper.", status: 404 as const };
      }

      if (paper.class_id) {
        const hasAccess = (await c.query(
          "SELECT EXISTS(SELECT 1 FROM public.enrollments WHERE student_id = $1 AND class_id = $2 AND status = 'approved' AND (access_until IS NULL OR access_until > now())) AS ok",
          [user.id, paper.class_id]
        )).rows[0]?.ok;
        if (!hasAccess && profile.role === "student") {
          return { error: "You must be enrolled in this Paper Class to submit online.", status: 403 as const };
        }
      }

      const existingMark = (await c.query(
        "SELECT mode FROM public.paper_marks WHERE paper_id = $1 AND student_id = $2",
        [paperId, user.id]
      )).rows[0];
      if (existingMark?.mode === "physical") {
        return { error: "You already have a Physical Hall mark for this paper.", status: 409 as const };
      }

      const now = Date.now();
      const unlockAt = paper.online_opens_at ?? paper.physical_ends_at;
      if (unlockAt && now < new Date(unlockAt).getTime()) {
        return { error: "Online paper opens after the physical class finishes.", status: 403 as const };
      }

      const sub = (await c.query(
        "SELECT * FROM public.paper_submissions WHERE paper_id = $1 AND student_id = $2",
        [paperId, user.id]
      )).rows[0] ?? null;

      return { paper, sub, status: 200 as const };
    });

    if ("error" in ctx) return json({ error: ctx.error }, ctx.status);
    const { paper, sub } = ctx;

    const baseCloseMs = paper.online_closes_at ? new Date(paper.online_closes_at).getTime() : null;
    const extMins = sub?.extension_minutes ?? 0;
    const effectiveCloseMs = baseCloseMs ? baseCloseMs + extMins * 60_000 : null;

    if (action === "start") {
      if (sub) return json({ ok: true, submission: sub });
      if (baseCloseMs && Date.now() > baseCloseMs) {
        return json({ error: "This paper submission window has closed." }, 403);
      }
      const created = await asService(async (c) =>
        (await c.query(
          `INSERT INTO public.paper_submissions (paper_id, student_id, status, downloaded_at)
           VALUES ($1, $2, 'in_progress', now())
           ON CONFLICT (paper_id, student_id) DO UPDATE SET updated_at = now()
           RETURNING *`,
          [paperId, user.id]
        )).rows[0]
      );
      return json({ ok: true, submission: created });
    }

    if (action === "extend") {
      if (sub?.status === "graded") return json({ error: "Already graded." }, 409);
      if (sub?.extended_at) return json({ error: "You already used your +20 min extension for this paper." }, 409);
      const grant = Number(paper.extension_minutes ?? 20);
      if (grant <= 0) return json({ error: "Extensions are disabled for this paper." }, 403);
      // Allow requesting the +20 min extension up to 20 mins after normal close (so late uploaders aren't locked out)
      if (baseCloseMs && Date.now() > baseCloseMs + grant * 60_000) {
        return json({ error: "The late extension window has already passed." }, 403);
      }
      const reason = String(body?.reason ?? "").trim().slice(0, 200) || "Extra time needed to upload answer sheets";
      const updated = await asService(async (c) =>
        (await c.query(
          `INSERT INTO public.paper_submissions (paper_id, student_id, status, downloaded_at, extended_at, extension_reason, extension_minutes)
           VALUES ($1, $2, 'in_progress', now(), now(), $3, $4)
           ON CONFLICT (paper_id, student_id) DO UPDATE
             SET extended_at = now(), extension_reason = $3, extension_minutes = $4, updated_at = now()
           RETURNING *`,
          [paperId, user.id, reason, grant]
        )).rows[0]
      );
      return json({ ok: true, submission: updated });
    }

    // action === "submit"
    if (sub?.status === "graded") return json({ error: "This paper has already been marked." }, 409);
    // 2 minute upload network grace buffer
    if (effectiveCloseMs && Date.now() > effectiveCloseMs + 120_000) {
      return json({ error: "Time is up. Request the +20 min extension if you haven't used it yet." }, 403);
    }

    const rawPaths = Array.isArray(body?.pagePaths) ? (body.pagePaths as unknown[]) : [];
    const pagePaths = rawPaths
      .map((p) => String(p ?? "").trim())
      .filter((p) => p.startsWith(`${user.id}/`) && /\.(jpe?g|png|pdf)$/i.test(p))
      .slice(0, 35);

    if (!pagePaths.length) {
      return json({ error: "Upload at least one answer sheet page first." }, 400);
    }

    // Auto-merge ordered images into a single clean PDF in answer-sheets bucket
    let mergedPdfPath: string | null = null;
    try {
      const pdfBytes = await mergePagesToPdf(pagePaths);
      const targetPath = `${user.id}/${paperId}/submitted-${Date.now()}.pdf`;
      const { error: upErr } = await createAdminClient()
        .storage.from("answer-sheets")
        .upload(targetPath, pdfBytes, { contentType: "application/pdf", upsert: true });
      if (!upErr) mergedPdfPath = targetPath;
    } catch (mergeErr) {
      console.error("[paper-submit] PDF merge failed, keeping raw pages:", mergeErr);
    }

    const saved = await asService(async (c) =>
      (await c.query(
        `INSERT INTO public.paper_submissions (paper_id, student_id, status, page_paths, merged_pdf_path, submitted_at, updated_at)
         VALUES ($1, $2, 'submitted', $3, $4, now(), now())
         ON CONFLICT (paper_id, student_id) DO UPDATE
           SET status = 'submitted',
               page_paths = EXCLUDED.page_paths,
               merged_pdf_path = COALESCE(EXCLUDED.merged_pdf_path, paper_submissions.merged_pdf_path),
               submitted_at = now(),
               updated_at = now()
         RETURNING *`,
        [paperId, user.id, pagePaths, mergedPdfPath]
      )).rows[0]
    );

    return json({ ok: true, submission: saved });
  } catch (e: any) {
    console.error("[paper-submit]", e);
    return json({ error: e?.message || "Submission failed." }, 500);
  }
}
