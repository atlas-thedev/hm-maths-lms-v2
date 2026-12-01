import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";
import { colomboLocalToISO, currentMonth, safeFileName } from "@/lib/utils";
import { youtubeId } from "@/lib/youtube";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const isHttps = (u: string) => /^https:\/\/\S+$/.test(u);

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const classId = req.nextUrl.searchParams.get("classId") ?? "";
  const month = req.nextUrl.searchParams.get("month") ?? "";

  try {
    const data = await asService(async (c) => {
      const classes = (await c.query(`
        SELECT cl.id, cl.title, cl.class_type AS "classType", cl.target_year AS "targetYear", cl.town,
               cl.schedule_days AS "scheduleDays", cl.start_time::text AS "startTime", cl.duration_minutes AS "durationMinutes",
               (SELECT count(*)::int FROM public.lessons l WHERE l.class_id = cl.id) AS "lessonCount"
        FROM public.classes cl
        WHERE cl.is_active = true
          AND cl.class_type <> 'Combo'
          AND cl.title NOT ILIKE '%+%'
          AND cl.title NOT ILIKE '%Full Pack%'
        ORDER BY cl.target_year DESC NULLS LAST, "lessonCount" DESC, cl.title ASC
      `)).rows;

      const selectedId = UUID_RE.test(classId) ? classId : classes[0]?.id ?? null;
      if (!selectedId) return { classes: [], lessons: [], defaultLiveUrl: null, selectedClassId: null };

      const [lessonsRes, defRes] = await Promise.all([
        c.query(
          `SELECT l.id, l.class_id AS "classId", l.month, l.week_number AS "weekNumber", l.title,
                  l.youtube_url AS "youtubeUrl", l.tute_pdf_url AS "tutePdfUrl", l.live_start_time AS "liveStartTime",
                  l.duration_minutes AS "durationMinutes", l.is_cancelled AS "isCancelled",
                  lk.live_url AS "liveUrl"
           FROM public.lessons l
           LEFT JOIN public.lesson_live_links lk ON lk.lesson_id = l.id
           WHERE l.class_id = $1
             AND ($2 = '' OR l.month = $2)
           ORDER BY l.month DESC, l.live_start_time DESC NULLS LAST, l.week_number DESC, l.created_at DESC
           LIMIT 40`,
          [selectedId, MONTH_RE.test(month) ? month : ""]
        ),
        c.query("SELECT live_url FROM public.class_live_defaults WHERE class_id = $1", [selectedId]),
      ]);

      return {
        classes,
        selectedClassId: selectedId,
        defaultLiveUrl: defRes.rows[0]?.live_url ?? null,
        lessons: lessonsRes.rows,
      };
    });

    return mobileJson(data);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load lessons" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const id = String(fd.get("id") ?? "").trim();
      const file = fd.get("file") as File | null;
      if (!UUID_RE.test(id) || !file || file.size <= 0) {
        return mobileJson({ error: "Select a valid lesson and PDF file." }, 400);
      }
      const lesson = await asService(async (c) =>
        (await c.query("SELECT id, class_id, month FROM public.lessons WHERE id = $1", [id])).rows[0]
      );
      if (!lesson) return mobileJson({ error: "Lesson not found" }, 404);
      const target = `${lesson.class_id}/${lesson.month}/${safeFileName(file.name, file.type || "application/pdf")}`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { error } = await createAdminClient()
        .storage.from("tute-pdfs")
        .upload(target, bytes, { contentType: file.type || "application/pdf", upsert: true });
      if (error) return mobileJson({ error: `Tute upload failed: ${error.message}` }, 500);

      await asService(async (c) => {
        await c.query("UPDATE public.lessons SET tute_pdf_url = $1 WHERE id = $2", [target, id]);
      });
      return mobileJson({ ok: true, path: target, message: "Tute PDF uploaded!" });
    }

    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "");

    if (action === "quick_links") {
      const id = String(body?.id ?? "");
      if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid lesson ID" }, 400);

      const liveUrl = String(body?.liveUrl ?? "").trim() || null;
      const youtubeUrl = String(body?.youtubeUrl ?? "").trim() || null;

      if (liveUrl && !isHttps(liveUrl)) return mobileJson({ error: "Live link must start with https://" }, 400);
      if (youtubeUrl && !youtubeId(youtubeUrl)) return mobileJson({ error: "Enter a valid YouTube recording URL" }, 400);

      await asService(async (c) => {
        await c.query("UPDATE public.lessons SET youtube_url = $1 WHERE id = $2", [youtubeUrl, id]);
        if (liveUrl) {
          await c.query(
            `INSERT INTO public.lesson_live_links (lesson_id, live_url, updated_at)
             VALUES ($1, $2, now())
             ON CONFLICT (lesson_id) DO UPDATE SET live_url = EXCLUDED.live_url, updated_at = now()`,
            [id, liveUrl]
          );
        } else {
          await c.query("DELETE FROM public.lesson_live_links WHERE lesson_id = $1", [id]);
        }
      });

      return mobileJson({ ok: true, message: "Links saved!" });
    }

    if (action === "create") {
      const classId = String(body?.classId ?? "");
      const title = String(body?.title ?? "").trim().slice(0, 140);
      const month = MONTH_RE.test(String(body?.month ?? "")) ? String(body.month) : currentMonth();
      const weekNumber = Math.min(6, Math.max(1, Number(body?.weekNumber) || 1));
      const dateStr = String(body?.date ?? "").trim(); // YYYY-MM-DD
      const timeStr = String(body?.time ?? "").trim(); // HH:MM
      const durationMinutes = body?.durationMinutes ? Math.min(600, Math.max(15, Number(body.durationMinutes))) : 150;
      const liveUrl = String(body?.liveUrl ?? "").trim() || null;
      const youtubeUrl = String(body?.youtubeUrl ?? "").trim() || null;

      if (!UUID_RE.test(classId)) return mobileJson({ error: "Select a class" }, 400);
      if (!title) return mobileJson({ error: "Enter lesson title" }, 400);
      if (liveUrl && !isHttps(liveUrl)) return mobileJson({ error: "Live link must start with https://" }, 400);
      if (youtubeUrl && !youtubeId(youtubeUrl)) return mobileJson({ error: "Enter a valid YouTube recording URL" }, 400);

      let liveStartTime: string | null = null;
      if (dateStr && timeStr) {
        liveStartTime = colomboLocalToISO(`${dateStr}T${timeStr}`);
      }
      if (liveUrl && !liveStartTime) {
        return mobileJson({ error: "Live link requires date and start time" }, 400);
      }

      const lessonId = await asService(async (c) => {
        const ins = (await c.query(
          `INSERT INTO public.lessons (class_id, month, week_number, title, youtube_url, live_start_time, duration_minutes)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [classId, month, weekNumber, title, youtubeUrl, liveStartTime, durationMinutes]
        )).rows[0];

        if (liveUrl) {
          await c.query(
            `INSERT INTO public.lesson_live_links (lesson_id, live_url, updated_at)
             VALUES ($1, $2, now())
             ON CONFLICT (lesson_id) DO UPDATE SET live_url = EXCLUDED.live_url, updated_at = now()`,
            [ins.id, liveUrl]
          );
        }
        return ins.id as string;
      });

      return mobileJson({ ok: true, id: lessonId, message: "Lesson added!" });
    }

    if (action === "default_live") {
      const classId = String(body?.classId ?? "");
      const liveUrl = String(body?.liveUrl ?? "").trim() || null;
      if (!UUID_RE.test(classId)) return mobileJson({ error: "Invalid class" }, 400);
      if (liveUrl && !isHttps(liveUrl)) return mobileJson({ error: "Link must start with https://" }, 400);

      await asService(async (c) => {
        if (liveUrl) {
          await c.query(
            `INSERT INTO public.class_live_defaults (class_id, live_url, updated_at)
             VALUES ($1, $2, now())
             ON CONFLICT (class_id) DO UPDATE SET live_url = EXCLUDED.live_url, updated_at = now()`,
            [classId, liveUrl]
          );
        } else {
          await c.query("DELETE FROM public.class_live_defaults WHERE class_id = $1", [classId]);
        }
      });

      return mobileJson({ ok: true, message: "Default live link updated!" });
    }

    return mobileJson({ error: "Unknown action" }, 400);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to save lesson" }, 500);
  }
}
