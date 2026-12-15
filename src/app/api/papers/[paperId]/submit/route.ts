import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getT } from "@/i18n/server";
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
  const t = await getT("portal.weeklyPaper");
  if (!UUID_RE.test(paperId)) return json({ error: t("invalid") }, 400);

  const { user, profile, db } = await getSession();
  if (!user || !profile) return json({ error: t("signIn") }, 401);

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "");
  if (!["start", "extend", "submit"].includes(action)) return json({ error: t("invalid") }, 400);

  try {
    const ctx = await asService(async (c) => {
      const paper = (await c.query("SELECT * FROM public.papers WHERE id = $1", [paperId])).rows[0];
      if (!paper || !paper.is_published || !paper.online_enabled) {
        return { error: t("unavailable"), status: 404 as const };
      }

      if (paper.class_id && profile.role === "student") {
        const { data: hasAccess } = await db.rpc("has_class_access", { p_class: paper.class_id });
        if (hasAccess !== true) return { error: t("enrollmentRequired"), status: 403 as const };
      }

      const existingMark = (await c.query(
        "SELECT mode FROM public.paper_marks WHERE paper_id = $1 AND student_id = $2",
        [paperId, user.id]
      )).rows[0];
      if (existingMark?.mode === "physical") {
        return { error: t("physicalDone"), status: 409 as const };
      }

      const now = Date.now();
      const unlockAt = paper.online_opens_at ?? paper.physical_ends_at;
      if (unlockAt && now < new Date(unlockAt).getTime()) {
        return { error: t("locked"), status: 403 as const };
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
        return json({ error: t("closed") }, 403);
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
      if (sub && sub.status !== "in_progress") return json({ error: t("alreadySubmitted") }, 409);
      if (sub?.extended_at) return json({ error: t("alreadyExtended") }, 409);
      const grant = Number(paper.extension_minutes ?? 20);
      if (grant <= 0) return json({ error: t("noExtension") }, 403);
      // Allow requesting the +20 min extension up to 20 mins after normal close (so late uploaders aren't locked out)
      if (baseCloseMs && Date.now() > baseCloseMs + grant * 60_000) {
        return json({ error: t("closed") }, 403);
      }
      const reason = String(body?.reason ?? "").trim().slice(0, 200) || "Extra time needed to upload answer sheets";
      const updated = await asService(async (c) =>
        (await c.query(
          `INSERT INTO public.paper_submissions (paper_id, student_id, status, downloaded_at, extended_at, extension_reason, extension_minutes)
           VALUES ($1, $2, 'in_progress', now(), now(), $3, $4)
           ON CONFLICT (paper_id, student_id) DO UPDATE
             SET extended_at = now(), extension_reason = $3, extension_minutes = $4, updated_at = now()
           WHERE paper_submissions.status = 'in_progress' AND paper_submissions.extended_at IS NULL
           RETURNING *`,
          [paperId, user.id, reason, grant]
        )).rows[0]
      );
      return updated ? json({ ok: true, submission: updated }) : json({ error: t("alreadyExtended") }, 409);
    }

    if (body?.confirmed !== true) return json({ error: t("confirm"), status: 400 }, 400);
    if (sub && sub.status !== "in_progress") return json({ error: t("alreadySubmitted") }, 409);
    if (effectiveCloseMs && Date.now() > effectiveCloseMs + 120_000) {
      return json({ error: t("closed") }, 403);
    }

    const pagePaths = Array.isArray(body?.pagePaths) ? body.pagePaths.map((path: unknown) => String(path).trim()) : [];
    const prefix = user.id + "/" + paperId + "/";
    if (!pagePaths.length || pagePaths.length > 35 || new Set(pagePaths).size !== pagePaths.length ||
        pagePaths.some((path: string) => !path.startsWith(prefix) || !/^[A-Za-z0-9_-]+\.(?:jpe?g|png|pdf)$/i.test(path.slice(prefix.length)))) {
      return json({ error: t("addFirst") }, 400);
    }

    // Only the request that atomically finalizes the submission creates a merged PDF.
    const saved = await asService(async (c) => {
      const owned = await c.query(
        "select count(*)::int as n from storage.objects where bucket_id = 'answer-sheets' and owner = $1 and name = any($2::text[])",
        [user.id, pagePaths],
      );
      if (owned.rows[0].n !== pagePaths.length) return false;
      return (await c.query(
        "insert into public.paper_submissions (paper_id, student_id, status, page_paths, submitted_at) " +
        "values ($1, $2, 'submitted', $3, now()) on conflict (paper_id,student_id) do update " +
        "set status='submitted', page_paths=excluded.page_paths, submitted_at=now(), updated_at=now() " +
        "where paper_submissions.status='in_progress' returning *",
        [paperId, user.id, pagePaths],
      )).rows[0] ?? null;
    });
    if (saved === false) return json({ error: t("addFirst") }, 400);
    if (!saved) return json({ error: t("alreadySubmitted") }, 409);

    try {
      const path = prefix + "submitted-" + randomUUID() + ".pdf";
      const { error } = await createAdminClient().storage.from("answer-sheets")
        .upload(path, await mergePagesToPdf(pagePaths), { contentType: "application/pdf" });
      if (!error) {
        await asService(async (c) => c.query("update public.paper_submissions set merged_pdf_path=$1 where id=$2", [path, saved.id]));
        saved.merged_pdf_path = path;
      }
    } catch (error) {
      console.error("Could not merge paper pages", error);
    }

    return json({ ok: true, submission: saved });
  } catch (e) {
    console.error("[paper-submit]", e);
    return json({ error: t("failed") }, 500);
  }
}
