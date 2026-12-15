import "server-only";
import { myClassBonuses } from "@/lib/access-rules";
import { recordingCounts, withRecordingCount } from "./recording-packs";
import type { DbClient } from "@/lib/db/types";
import type { ClassRow, Enrollment, Lesson, Notice, StudyPack, StudyPackClassItem, StudyPackWithItems } from "@/lib/types";
import { LIVE_DURATION_MINUTES, LIVE_GRACE_MINUTES, LIVE_UNLOCK_MINUTES } from "@/lib/constants";

export type EnrollmentWithClass = Enrollment & { classes: ClassRow | null };

export type StudyPackRecordingAccess = { pack_id: string; class_id: string; title: string; month: string; expires_at: string };

export async function getMyStudyPackRecordings(db: DbClient): Promise<StudyPackRecordingAccess[]> {
  const { data } = await db.rpc("my_study_pack_recordings");
  return (data ?? []) as StudyPackRecordingAccess[];
}

export async function getMyEnrollments(db: DbClient, uid: string) {
  const { data } = await db.from("enrollments").select("*, classes(*)").eq("student_id", uid).order("month", { ascending: false });
  return (data ?? []) as EnrollmentWithClass[];
}

/** Fetch Study Packs along with their included classes and calculated regular total. */
export async function getStudyPacks(db: DbClient, opts?: { activeOnly?: boolean }): Promise<StudyPackWithItems[]> {
  let q = db.from("study_packs").select("*").order("is_active", { ascending: false }).order("created_at", { ascending: false });
  if (opts?.activeOnly) q = q.eq("is_active", true);
  const { data: packRows } = await q;
  const packs = (packRows ?? []) as StudyPack[];
  if (!packs.length) return [];
  const counts = await recordingCounts();
  const ids = packs.map((p) => p.id);
  const { data: itemRows } = await db
    .from("study_pack_items")
    .select("pack_id, classes(id, title, class_type, target_year, fee, town)")
    .in("pack_id", ids);
  const byPack = new Map<string, StudyPackClassItem[]>();
  for (const row of (itemRows ?? []) as unknown as { pack_id: string; classes: StudyPackClassItem | null }[]) {
    if (!row.classes) continue;
    const list = byPack.get(row.pack_id) ?? [];
    list.push({ ...row.classes, fee: Number(row.classes.fee ?? 0) });
    byPack.set(row.pack_id, list);
  }
  return packs.map((p) => {
    const items = (byPack.get(p.id) ?? []).sort((a, b) => a.title.localeCompare(b.title));
    const regularTotal = items.reduce((acc, c) => acc + Number(c.fee ?? 0), 0) * Number(p.months ?? 1);
    return { ...withRecordingCount(p, counts), price: Number(p.price ?? 0), items, regularTotal };
  });
}

/** Class + the months this user may open (all lesson months for free classes / admins, plus unlocked past months). */
export async function getClassAccess(db: DbClient, uid: string, classId: string, isAdmin: boolean, alYear: number | null) {
  const { data: cls } = await db.from("classes").select("*").eq("id", classId).maybeSingle();
  if (!cls) return null;
  const c = cls as ClassRow;
  let targetClassIds = [classId];
  if (c.class_type === "Combo") {
    const { data: comboChildren } = await db.from("combo_items").select("class_id").eq("combo_id", classId);
    if (comboChildren && comboChildren.length > 0) {
      targetClassIds = [classId, ...comboChildren.map((x) => x.class_id as string)];
    }
  }
  let months: string[];
  let paidMonths: string[] = [];
  let unlockedMonths: string[] = [];
  let unlockNote: string | null = null;
  const hasFreeAccess = c.is_active && c.is_free
    && (!c.free_batch_years.length || (alYear !== null && c.free_batch_years.includes(alYear)));
  if (hasFreeAccess || isAdmin) {
    const { data } = await db.from("lessons").select("month").in("class_id", targetClassIds);
    months = [...new Set((data ?? []).map((r) => r.month as string))];
    paidMonths = [...months];
  } else {
    // Only months whose access hasn't run out (same rule as has_class_access in the database).
    const stillOpen = `access_until.is.null,access_until.gt."${new Date().toISOString()}"`;
    const [{ data }, { data: comboLinks }, { data: lessonRows }, { data: unlockRules }, packRecordings, bonuses] = await Promise.all([
      db.from("enrollments").select("month").eq("student_id", uid).in("class_id", targetClassIds).eq("status", "approved").or(stillOpen),
      db.from("combo_items").select("combo_id").eq("class_id", classId),
      // RLS on lessons uses has_class_access(), so this returns paid months + any past months unlocked via recording_unlocks.
      db.from("lessons").select("month").in("class_id", targetClassIds),
      db.from("recording_unlocks").select("class_id, paid_months, from_month, note").order("created_at", { ascending: false }),
      !c.is_active ? getMyStudyPackRecordings(db) : Promise.resolve([]),
      myClassBonuses(),
    ]);
    let paidSet = new Set((data ?? []).map((r) => r.month as string));
    for (const bonus of bonuses) if (bonus.class_id === classId) paidSet.add(bonus.month);
    const comboIds = (comboLinks ?? []).map((x) => x.combo_id as string);
    if (comboIds.length > 0) {
      const { data: comboEnrollments } = await db.from("enrollments").select("month").eq("student_id", uid).in("class_id", comboIds).eq("status", "approved").or(stillOpen);
      for (const r of comboEnrollments ?? []) paidSet.add(r.month as string);
    }
    const accessibleLessonMonths = [...new Set((lessonRows ?? []).map((r) => r.month as string))];
    const includedMonths = new Set(packRecordings.filter((pack) => targetClassIds.includes(pack.class_id)).map((pack) => pack.month));
    paidMonths = [...paidSet].sort().reverse();
    unlockedMonths = accessibleLessonMonths.filter((m) => !paidSet.has(m) && !includedMonths.has(m)).sort().reverse();
    months = [...new Set([...paidMonths, ...accessibleLessonMonths])];
    if (unlockedMonths.length > 0 && unlockRules && unlockRules.length > 0) {
      const relevantClassIds = new Set([...targetClassIds, ...comboIds]);
      const match = (unlockRules as { class_id: string | null; paid_months: string[]; note: string | null }[]).find(
        (r) =>
          (r.class_id === null || relevantClassIds.has(r.class_id)) &&
          r.paid_months.some((pm) => paidSet.has(pm)),
      );
      unlockNote = match?.note ?? null;
    }
  }
  months.sort().reverse();
  return { cls: c, months, paidMonths, unlockedMonths, unlockNote, targetClassIds };
}

export async function getNotices(db: DbClient, limit = 50, tag?: string) {
  let q = db.from("notices").select("*").order("is_pinned", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  if (tag) q = q.eq("tag", tag);
  const { data } = await q;
  return (data ?? []) as Notice[];
}

/** Lessons with a live session that has not ended yet (RLS limits to accessible classes/months). */
export async function getUpcomingLive(db: DbClient, limit = 10, classIds?: string[]) {
  // Longest possible session (10 h) + grace, then trim precisely with liveWindow().
  const since = new Date(Date.now() - (600 + LIVE_GRACE_MINUTES) * 60 * 1000).toISOString();
  let query = db.from("lessons").select("*, classes(title, duration_minutes)").not("live_start_time", "is", null)
    .eq("is_cancelled", false).gte("live_start_time", since).order("live_start_time").limit(limit + 10);
  if (classIds) query = query.in("class_id", classIds);
  const { data } = await query;
  type Row = Lesson & { classes: { title: string; duration_minutes: number } | null };
  return ((data ?? []) as Row[]).filter((l) => !liveWindow(l, l.classes?.duration_minutes)?.ended).slice(0, limit);
}

/**
 * Live links the current user may open right now. RLS on lesson_live_links only returns rows whose
 * join window is open (20 min before start → end + grace) for classes/months the student paid for.
 */
export async function getLiveLinks(db: DbClient, lessonIds: string[]) {
  if (!lessonIds.length) return new Map<string, string>();
  const { data } = await db.from("lesson_live_links").select("lesson_id, live_url").in("lesson_id", lessonIds);
  return new Map((data ?? []).map((r) => [r.lesson_id as string, r.live_url as string]));
}

/** Session length: lesson override → class default → global default. */
export const sessionMinutes = (lesson: Pick<Lesson, "duration_minutes">, classMinutes?: number | null) =>
  lesson.duration_minutes ?? classMinutes ?? LIVE_DURATION_MINUTES;

/** Join window of a session. The link itself only arrives (via RLS) while `open` is true. */
export function liveWindow(lesson: Pick<Lesson, "live_start_time" | "duration_minutes" | "is_cancelled">, classMinutes?: number | null, now = Date.now()) {
  if (!lesson.live_start_time) return null;
  const minutes = sessionMinutes(lesson, classMinutes);
  const start = new Date(lesson.live_start_time).getTime();
  const unlock = start - LIVE_UNLOCK_MINUTES * 60 * 1000;
  const end = start + minutes * 60 * 1000;
  const close = end + LIVE_GRACE_MINUTES * 60 * 1000;
  const open = !lesson.is_cancelled && now >= unlock && now < close;
  return { startISO: new Date(start).toISOString(), endISO: new Date(end).toISOString(), closeISO: new Date(close).toISOString(), minutes, open, ended: now >= close, cancelled: lesson.is_cancelled };
}
