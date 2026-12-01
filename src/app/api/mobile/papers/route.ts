import { type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";
import { colomboLocalToISO, safeFileName } from "@/lib/utils";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_TYPES = new Set(["weekly", "monthly", "model", "term"]);

function toAbsUrl(signedUrl: string) {
  return signedUrl.startsWith("http") ? signedUrl : `https://hasithamathx.lk${signedUrl}`;
}

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const paperId = req.nextUrl.searchParams.get("paperId");
  const admin = createAdminClient();

  try {
    if (paperId) {
      if (!UUID_RE.test(paperId)) return mobileJson({ error: "Invalid paper ID" }, 400);

      const data = await asService(async (c) => {
        const paper = (await c.query("SELECT * FROM public.papers WHERE id = $1", [paperId])).rows[0];
        if (!paper) return null;

        const [subsRes, marksRes] = await Promise.all([
          c.query(
            `SELECT s.*, p.full_name AS student_name, p.student_id AS student_code, p.town, p.mobile
             FROM public.paper_submissions s
             JOIN public.profiles p ON p.id = s.student_id
             WHERE s.paper_id = $1
             ORDER BY CASE s.status WHEN 'submitted' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
                      s.submitted_at ASC NULLS LAST, s.downloaded_at DESC`,
            [paperId]
          ),
          c.query(
            `SELECT m.student_id, m.marks, m.remark, m.mode, m.marked_pdf_path, m.entered_at,
                    p.full_name AS student_name, p.student_id AS student_code, p.town
             FROM public.paper_marks m
             JOIN public.profiles p ON p.id = m.student_id
             WHERE m.paper_id = $1
             ORDER BY m.marks DESC`,
            [paperId]
          ),
        ]);
        return { paper, subs: subsRes.rows, marks: marksRes.rows };
      });

      if (!data) return mobileJson({ error: "Paper not found" }, 404);

      // Sign paper & marksheet files
      const paperFiles = [data.paper.paper_path, data.paper.answers_path].filter(Boolean) as string[];
      const paperSigned = paperFiles.length
        ? (await admin.storage.from("papers").createSignedUrls(paperFiles, 3600)).data ?? []
        : [];
      const paperUrlMap = new Map(paperSigned.map((x) => [x.path, toAbsUrl(x.signedUrl)]));

      // Sign all answer-sheet files (pages, merged PDFs, marked PDFs)
      const sheetPaths = new Set<string>();
      for (const s of data.subs) {
        if (Array.isArray(s.page_paths)) {
          for (const p of s.page_paths) if (p) sheetPaths.add(String(p));
        }
        if (s.merged_pdf_path) sheetPaths.add(String(s.merged_pdf_path));
        if (s.marked_pdf_path) sheetPaths.add(String(s.marked_pdf_path));
      }
      const sheetList = Array.from(sheetPaths);
      const sheetSigned = sheetList.length
        ? (await admin.storage.from("answer-sheets").createSignedUrls(sheetList, 3600)).data ?? []
        : [];
      const sheetUrlMap = new Map(sheetSigned.map((x) => [x.path, toAbsUrl(x.signedUrl)]));

      return mobileJson({
        paper: {
          id: data.paper.id,
          title: data.paper.title,
          description: data.paper.description,
          paperType: data.paper.paper_type,
          classId: data.paper.class_id,
          alYear: data.paper.al_year,
          paperDate: data.paper.paper_date,
          totalMarks: Number(data.paper.total_marks),
          paperPath: data.paper.paper_path,
          answersPath: data.paper.answers_path,
          paperUrl: data.paper.paper_path ? paperUrlMap.get(data.paper.paper_path) ?? null : null,
          answersUrl: data.paper.answers_path ? paperUrlMap.get(data.paper.answers_path) ?? null : null,
          isPublished: Boolean(data.paper.is_published),
          onlineEnabled: Boolean(data.paper.online_enabled),
          physicalEndsAt: data.paper.physical_ends_at,
          onlineOpensAt: data.paper.online_opens_at,
          onlineClosesAt: data.paper.online_closes_at,
          durationMinutes: data.paper.duration_minutes ?? 150,
          extensionMinutes: data.paper.extension_minutes ?? 20,
        },
        submissions: data.subs.map((s) => {
          const paths: string[] = Array.isArray(s.page_paths) ? s.page_paths : [];
          return {
            id: s.id,
            paperId: s.paper_id,
            studentId: s.student_id,
            studentName: s.student_name,
            studentCode: s.student_code,
            town: s.town,
            mobile: s.mobile,
            status: s.status as "in_progress" | "submitted" | "graded",
            pagePaths: paths,
            pageUrls: paths.map((p) => ({ path: p, url: sheetUrlMap.get(p) ?? "" })).filter((x) => x.url),
            mergedPdfUrl: s.merged_pdf_path ? sheetUrlMap.get(s.merged_pdf_path) ?? null : null,
            markedPdfUrl: s.marked_pdf_path ? sheetUrlMap.get(s.marked_pdf_path) ?? null : null,
            downloadedAt: s.downloaded_at,
            submittedAt: s.submitted_at,
            extendedAt: s.extended_at,
            extensionReason: s.extension_reason,
            extensionMinutes: Number(s.extension_minutes ?? 0),
            marks: s.marks === null || s.marks === undefined ? null : Number(s.marks),
            feedback: s.feedback,
            gradedAt: s.graded_at,
          };
        }),
        marks: data.marks.map((m) => ({
          studentId: m.student_id,
          studentName: m.student_name,
          studentCode: m.student_code,
          town: m.town,
          marks: Number(m.marks),
          remark: m.remark,
          mode: (m.mode ?? "physical") as "physical" | "online",
        })),
      });
    }

    // List all papers + stats + classes
    const listData = await asService(async (c) => {
      const [papersRes, classesRes] = await Promise.all([
        c.query(`
          SELECT p.*,
                 cl.title AS class_title,
                 COALESCE(sub.pending_count, 0)::int AS pending_submissions,
                 COALESCE(sub.graded_count, 0)::int AS graded_submissions,
                 COALESCE(sub.total_count, 0)::int AS total_submissions,
                 COALESCE(mk.marks_count, 0)::int AS marks_count
          FROM public.papers p
          LEFT JOIN public.classes cl ON cl.id = p.class_id
          LEFT JOIN (
            SELECT paper_id,
                   count(*) FILTER (WHERE status = 'submitted') AS pending_count,
                   count(*) FILTER (WHERE status = 'graded') AS graded_count,
                   count(*) AS total_count
            FROM public.paper_submissions
            GROUP BY paper_id
          ) sub ON sub.paper_id = p.id
          LEFT JOIN (
            SELECT paper_id, count(*) AS marks_count
            FROM public.paper_marks
            GROUP BY paper_id
          ) mk ON mk.paper_id = p.id
          ORDER BY p.paper_date DESC, p.created_at DESC
          LIMIT 60
        `),
        c.query(`
          SELECT cl.id, cl.title, cl.class_type AS "classType", cl.target_year AS "targetYear",
                 (SELECT count(*)::int FROM public.enrollments e WHERE e.class_id = cl.id AND e.status = 'approved') AS "enrollCount"
          FROM public.classes cl
          WHERE cl.is_active = true
            AND cl.class_type <> 'Combo'
            AND cl.title NOT ILIKE '%+%'
            AND cl.title NOT ILIKE '%Full Pack%'
          ORDER BY CASE WHEN cl.class_type = 'Paper Class' THEN 0 ELSE 1 END, cl.target_year DESC NULLS LAST, "enrollCount" DESC, cl.title ASC
        `),
      ]);
      return { papers: papersRes.rows, classes: classesRes.rows };
    });

    return mobileJson({
      papers: listData.papers.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        paperType: p.paper_type,
        classId: p.class_id,
        classTitle: p.class_title,
        alYear: p.al_year,
        paperDate: p.paper_date,
        totalMarks: Number(p.total_marks),
        hasPaper: Boolean(p.paper_path),
        hasMarksheet: Boolean(p.answers_path),
        isPublished: Boolean(p.is_published),
        onlineEnabled: Boolean(p.online_enabled),
        physicalEndsAt: p.physical_ends_at,
        onlineOpensAt: p.online_opens_at,
        onlineClosesAt: p.online_closes_at,
        durationMinutes: p.duration_minutes ?? 150,
        extensionMinutes: p.extension_minutes ?? 20,
        pendingSubmissions: p.pending_submissions,
        gradedSubmissions: p.graded_submissions,
        totalSubmissions: p.total_submissions,
        marksCount: p.marks_count,
      })),
      classes: listData.classes,
    });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load papers" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const fd = await req.formData();
    const rawId = String(fd.get("id") ?? "").trim();
    const isNew = !rawId;
    const id = isNew ? randomUUID() : rawId;
    if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid paper ID" }, 400);

    const title = String(fd.get("title") ?? "").trim();
    if (title.length < 2) return mobileJson({ error: "Enter a paper title (at least 2 characters)." }, 400);

    const paperTypeRaw = String(fd.get("paperType") ?? "weekly").trim();
    const paperType = VALID_TYPES.has(paperTypeRaw) ? paperTypeRaw : "weekly";
    const paperDate = String(fd.get("paperDate") ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paperDate)) return mobileJson({ error: "Valid paper date is required." }, 400);

    const totalMarks = Number(fd.get("totalMarks") ?? 100);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > 1000) {
      return mobileJson({ error: "Total marks must be between 1 and 1000." }, 400);
    }

    const alYearRaw = String(fd.get("alYear") ?? "").trim();
    const alYear = /^\d{4}$/.test(alYearRaw) ? Number(alYearRaw) : null;
    const classIdRaw = String(fd.get("classId") ?? "").trim();
    const classId = UUID_RE.test(classIdRaw) ? classIdRaw : null;
    const description = String(fd.get("description") ?? "").trim().slice(0, 2000) || null;
    const isPublished = String(fd.get("isPublished") ?? "true") !== "false";

    const onlineEnabled = String(fd.get("onlineEnabled") ?? "false") === "true";
    const physicalEndsAt = colomboLocalToISO(String(fd.get("physicalEndsAt") ?? "").trim() || null);
    const onlineOpensAt = colomboLocalToISO(String(fd.get("onlineOpensAt") ?? "").trim() || null) ?? physicalEndsAt;
    const onlineClosesAt = colomboLocalToISO(String(fd.get("onlineClosesAt") ?? "").trim() || null);
    const durationMinutesRaw = Number(fd.get("durationMinutes") ?? 150);
    const extensionMinutesRaw = Number(fd.get("extensionMinutes") ?? 20);
    const durationMinutes =
      Number.isFinite(durationMinutesRaw) && durationMinutesRaw >= 15 && durationMinutesRaw <= 600
        ? Math.round(durationMinutesRaw)
        : 150;
    const extensionMinutes =
      Number.isFinite(extensionMinutesRaw) && extensionMinutesRaw >= 0 && extensionMinutesRaw <= 60
        ? Math.round(extensionMinutesRaw)
        : 20;

    if (onlineEnabled && onlineOpensAt && onlineClosesAt && new Date(onlineClosesAt) <= new Date(onlineOpensAt)) {
      return mobileJson({ error: "Online closing time must be after the opening / physical end time." }, 400);
    }

    // Load existing paths if editing
    let existingPaperPath: string | null = null;
    let existingAnswersPath: string | null = null;
    if (!isNew) {
      const ex = await asService(async (c) =>
        (await c.query("SELECT paper_path, answers_path FROM public.papers WHERE id = $1", [id])).rows[0]
      );
      if (!ex) return mobileJson({ error: "Paper not found" }, 404);
      existingPaperPath = ex.paper_path ?? null;
      existingAnswersPath = ex.answers_path ?? null;
    }

    const paperFile = fd.get("paperFile") as File | null;
    const answersFile = fd.get("answersFile") as File | null;
    const admin = createAdminClient();

    let paperPath = existingPaperPath;
    if (paperFile && paperFile.size > 0) {
      const target = `${id}/${safeFileName(paperFile.name, paperFile.type)}`;
      const bytes = new Uint8Array(await paperFile.arrayBuffer());
      const { error } = await admin.storage.from("papers").upload(target, bytes, { contentType: paperFile.type || "application/pdf", upsert: true });
      if (error) return mobileJson({ error: `Paper upload failed: ${error.message}` }, 500);
      paperPath = target;
    }

    let answersPath = existingAnswersPath;
    if (answersFile && answersFile.size > 0) {
      const target = `${id}/${safeFileName(answersFile.name, answersFile.type)}`;
      const bytes = new Uint8Array(await answersFile.arrayBuffer());
      const { error } = await admin.storage.from("papers").upload(target, bytes, { contentType: answersFile.type || "application/pdf", upsert: true });
      if (error) return mobileJson({ error: `Marksheet upload failed: ${error.message}` }, 500);
      answersPath = target;
    }

    // Enforce admin rule: Online paper MUST have both Question Paper & Marksheet uploaded
    if (onlineEnabled && !paperPath) {
      return mobileJson({ error: "Upload the Question Paper before enabling Online Paper mode." }, 400);
    }
    if (onlineEnabled && !answersPath) {
      return mobileJson({ error: "Upload the Marksheet / Answers before enabling Online Paper mode." }, 400);
    }

    await asService(async (c) => {
      if (isNew) {
        await c.query(
          `INSERT INTO public.papers (
             id, title, description, paper_type, class_id, al_year, paper_date, total_marks,
             paper_path, answers_path, is_published, online_enabled,
             physical_ends_at, online_opens_at, online_closes_at, duration_minutes, extension_minutes
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
          [
            id, title, description, paperType, classId, alYear, paperDate, totalMarks,
            paperPath, answersPath, isPublished, onlineEnabled,
            onlineEnabled ? physicalEndsAt : null,
            onlineEnabled ? onlineOpensAt : null,
            onlineEnabled ? onlineClosesAt : null,
            durationMinutes, extensionMinutes,
          ]
        );
      } else {
        await c.query(
          `UPDATE public.papers
              SET title = $1, description = $2, paper_type = $3, class_id = $4, al_year = $5,
                  paper_date = $6, total_marks = $7, paper_path = $8, answers_path = $9,
                  is_published = $10, online_enabled = $11,
                  physical_ends_at = $12, online_opens_at = $13, online_closes_at = $14,
                  duration_minutes = $15, extension_minutes = $16
            WHERE id = $17`,
          [
            title, description, paperType, classId, alYear,
            paperDate, totalMarks, paperPath, answersPath,
            isPublished, onlineEnabled,
            onlineEnabled ? physicalEndsAt : null,
            onlineEnabled ? onlineOpensAt : null,
            onlineEnabled ? onlineClosesAt : null,
            durationMinutes, extensionMinutes, id,
          ]
        );
      }
    });

    return mobileJson({ ok: true, id, message: isNew ? "Paper created!" : "Paper updated!" });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to save paper" }, 500);
  }
}
