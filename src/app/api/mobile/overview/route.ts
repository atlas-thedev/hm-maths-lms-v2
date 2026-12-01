import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const DAY_PATTERNS: [RegExp, number][] = [
  [/ඉරිදා|sun/i, 0],
  [/සඳුදා|mon/i, 1],
  [/අඟහරුවාදා|අඟහ|tue/i, 2],
  [/බදාදා|wed/i, 3],
  [/බ්‍රහස්පතින්දා|බ්‍රහස්|thu/i, 4],
  [/සිකුරාදා|සිකු|fri/i, 5],
  [/සෙනසුරාදා|සෙන|sat/i, 6],
];

function parseDayOfWeek(label: string): number[] {
  const days: number[] = [];
  for (const [re, dow] of DAY_PATTERNS) {
    if (re.test(label)) days.push(dow);
  }
  return days;
}

/** Parses a Sinhala/English time range like "ප.ව. 2.30 – 5.00" or "පෙ.ව. 8.00 – 1.30" into [startMins, endMins]. */
function parseTimeRange(rangeStr: string): [number, number] | null {
  const s = rangeStr.trim();
  const m = s.match(
    /(?:(පෙ\.ව\.?|ප\.ව\.?|am|pm)\s*)?(\d{1,2})[:.](\d{2})\s*[–—-]\s*(?:(පෙ\.ව\.?|ප\.ව\.?|am|pm)\s*)?(\d{1,2})[:.](\d{2})/i
  );
  if (!m) return null;

  const p1 = (m[1] ?? "").toLowerCase();
  let h1 = Number(m[2]);
  const m1 = Number(m[3]);
  const p2 = (m[4] ?? "").toLowerCase();
  let h2 = Number(m[5]);
  const m2 = Number(m[6]);

  const isPm1 = p1.includes("ප.ව") || p1 === "pm";
  const isAm1 = p1.includes("පෙ.ව") || p1 === "am";
  const isPm2 = p2.includes("ප.ව") || p2 === "pm";
  const isAm2 = p2.includes("පෙ.ව") || p2 === "am";

  if (isPm1 && h1 < 12) h1 += 12;
  if (isAm1 && h1 === 12) h1 = 0;

  if (isPm2 && h2 < 12) h2 += 12;
  else if (isAm2 && h2 === 12) h2 = 0;
  else if (!p2) {
    if (isPm1 && h2 < 12) h2 += 12;
    else if (isAm1 && h2 < h1) h2 += 12; // e.g., පෙ.ව. 8.00 – 1.30 -> 08:00 to 13:30
    else if (!isPm1 && !isAm1) {
      // Heuristic when AM/PM omitted (e.g., "2.30 – 5.00" vs "8.30 – 10.30" vs "12.00 – 2.00")
      if (h1 >= 1 && h1 <= 6) h1 += 12;
      if (h2 < h1 && h2 < 12) h2 += 12;
    }
  }

  return [h1 * 60 + m1, h2 * 60 + m2];
}

type TimetableRow = {
  class_id: string | null;
  title: string;
  day_label: string;
  time_label: string;
  center_key: string;
  slots: { day_label?: string; time_label?: string; center_key?: string; hall_name?: string }[] | null;
};

function matchTimetableNow(
  entries: TimetableRow[],
  slDow: number,
  slMinutes: number
): { id: string; title: string; diff: number } | null {
  const GRACE_BEFORE = 45;
  const GRACE_AFTER = 45;

  let best: { id: string; title: string; diff: number } | null = null;

  for (const entry of entries) {
    if (!entry.class_id) continue;
    const slots =
      Array.isArray(entry.slots) && entry.slots.length > 0
        ? entry.slots
        : [{ day_label: entry.day_label, time_label: entry.time_label, center_key: entry.center_key }];

    for (const slot of slots) {
      const dayParts = String(slot.day_label ?? "").split("/").map((x) => x.trim()).filter(Boolean);
      const timeParts = String(slot.time_label ?? "").split("/").map((x) => x.trim()).filter(Boolean);

      for (let i = 0; i < dayParts.length; i++) {
        const dows = parseDayOfWeek(dayParts[i]);
        if (!dows.includes(slDow)) continue;

        const timeStr = timeParts[i] ?? timeParts[0] ?? "";
        const range = parseTimeRange(timeStr);
        if (!range) continue;

        const [start, end] = range;
        if (slMinutes >= start - GRACE_BEFORE && slMinutes <= end + GRACE_AFTER) {
          // Prefer a class actively in progress (diff=0) over one in grace window; break ties by closest midpoint
          const inWindow = slMinutes >= start && slMinutes <= end;
          const mid = (start + end) / 2;
          const diff = (inWindow ? 0 : 1000) + Math.abs(slMinutes - mid);
          const centerTag = slot.center_key ? ` · ${slot.center_key}` : "";
          if (!best || diff < best.diff) {
            best = { id: entry.class_id, title: `${entry.title}${centerTag}`, diff };
          }
        }
      }
    }
  }

  return best;
}

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const data = await asService(async (c) => {
      const [slips, deliveries, chats, attendance, classes, activeLesson, activeScheduled, timetableRes, slNowRes, papersRes] =
        await Promise.all([
          c.query(`
            SELECT count(*)::int AS count,
                   max(created_at) AS latest_at
            FROM public.enrollments WHERE status = 'pending'
          `),
          c.query("SELECT count(*)::int AS count FROM public.deliveries WHERE status IN ('to_pack', 'packed')"),
          c.query(`
            SELECT count(*)::int AS count,
                   max(last_visitor_at) AS latest_at
            FROM public.support_conversations
            WHERE status = 'open' AND last_visitor_at IS NOT NULL
              AND (staff_read_at IS NULL OR last_visitor_at > staff_read_at)
          `),
          c.query("SELECT count(*)::int AS count FROM public.attendance WHERE day = (now() at time zone 'Asia/Colombo')::date"),
          c.query(`
            SELECT cl.id, cl.title, cl.class_type AS "classType", cl.target_year AS "targetYear", cl.town,
                   cl.schedule_days AS "scheduleDays", cl.start_time::text AS "startTime", cl.duration_minutes AS "durationMinutes",
                   (SELECT count(*)::int FROM public.enrollments e WHERE e.class_id = cl.id AND e.status = 'approved') AS "enrollCount",
                   (SELECT count(*)::int FROM public.lessons l WHERE l.class_id = cl.id) AS "lessonCount"
            FROM public.classes cl
            WHERE cl.is_active = true
            ORDER BY cl.target_year DESC NULLS LAST, "lessonCount" DESC, "enrollCount" DESC, cl.title ASC
          `),
          // 1. Specific scheduled lesson currently running
          c.query(`
            SELECT l.class_id AS id, cl.title
            FROM public.lessons l
            JOIN public.classes cl ON cl.id = l.class_id
            WHERE l.is_cancelled = false
              AND l.live_start_time IS NOT NULL
              AND now() >= l.live_start_time - interval '45 minutes'
              AND now() <= l.live_start_time + make_interval(mins => COALESCE(l.duration_minutes, cl.duration_minutes, 180) + 45)
            ORDER BY abs(extract(epoch from (now() - l.live_start_time))) ASC
            LIMIT 1
          `),
          // 2. Recurring classes.schedule_days
          c.query(`
            WITH colombo AS (
              SELECT (now() at time zone 'Asia/Colombo') AS ts
            )
            SELECT cl.id, cl.title
            FROM public.classes cl, colombo
            WHERE cl.is_active = true
              AND cl.class_type <> 'Combo'
              AND cl.start_time IS NOT NULL
              AND extract(dow from colombo.ts)::int = ANY(cl.schedule_days)
              AND colombo.ts::time >= (cl.start_time - interval '45 minutes')
              AND colombo.ts::time <= (cl.start_time + make_interval(mins => COALESCE(cl.duration_minutes, 180) + 45))
            ORDER BY abs(extract(epoch from (colombo.ts::time - cl.start_time))) ASC
            LIMIT 1
          `),
          // 3. Physical + Online timetable_entries slots
          c.query(`
            SELECT class_id, title, day_label, time_label, center_key, slots
            FROM public.timetable_entries
            WHERE is_active = true AND class_id IS NOT NULL
          `),
          c.query(`
            SELECT extract(dow from (now() at time zone 'Asia/Colombo'))::int AS dow,
                   extract(hour from (now() at time zone 'Asia/Colombo'))::int * 60
                     + extract(minute from (now() at time zone 'Asia/Colombo'))::int AS mins
          `),
          c.query(`
            SELECT count(*)::int AS count,
                   max(submitted_at) AS latest_at
            FROM public.paper_submissions
            WHERE status = 'submitted'
          `),
        ]);

      const { dow, mins } = slNowRes.rows[0] as { dow: number; mins: number };
      const ttMatch = matchTimetableNow(timetableRes.rows as TimetableRow[], dow, mins);
      const detected = activeLesson.rows[0] ?? ttMatch ?? activeScheduled.rows[0] ?? null;

      return {
        counts: {
          pendingSlips: slips.rows[0]?.count ?? 0,
          toPackDeliveries: deliveries.rows[0]?.count ?? 0,
          unreadChats: chats.rows[0]?.count ?? 0,
          todayAttendance: attendance.rows[0]?.count ?? 0,
          pendingPapers: papersRes.rows[0]?.count ?? 0,
        },
        latestSlipAt: slips.rows[0]?.latest_at ?? null,
        latestChatAt: chats.rows[0]?.latest_at ?? null,
        latestPaperAt: papersRes.rows[0]?.latest_at ?? null,
        activeClass: detected ? { id: detected.id as string, title: detected.title as string } : null,
        classes: classes.rows,
      };
    });

    return mobileJson(data);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load overview" }, 500);
  }
}
