import "server-only";
import { requireUser } from "@/lib/auth";
import { asRole } from "@/lib/db/pg";
import type { DbClient } from "@/lib/db/types";
import type { OverallLeaderRow, Paper, PaperLeaderRow, PaperStats, PremiumStatus } from "./papers";

const num = <T extends object>(r: T, keys: (keyof T)[]): T => {
  const o = { ...r } as Record<keyof T, unknown>;
  for (const k of keys) if (o[k] !== null && o[k] !== undefined) o[k] = Number(o[k]);
  return o as T;
};

type UpcomingClassPaper = {
  id: string;
  title: string;
  class_title: string;
  opens_at: string;
  closes_at: string;
};

export async function getUpcomingClassPapers() {
  const { user } = await requireUser();
  return asRole({ role: "authenticated", sub: user.id }, async c => (await c.query<UpcomingClassPaper>(`
    select p.id, p.title, cl.title as class_title,
      coalesce(p.online_opens_at, p.physical_ends_at) as opens_at,
      p.online_closes_at + coalesce(s.extension_minutes, 0) * interval '1 minute' as closes_at
    from public.papers p join public.classes cl on cl.id = p.class_id
    left join public.paper_submissions s on s.paper_id = p.id and s.student_id = auth.uid()
    where p.is_published and p.online_enabled and public.has_class_access(p.class_id)
      and coalesce(p.online_opens_at, p.physical_ends_at) is not null
      and p.online_closes_at + coalesce(s.extension_minutes, 0) * interval '1 minute' > now()
      and (s.status is null or s.status = 'in_progress')
      and not exists (select 1 from public.paper_marks m where m.paper_id=p.id and m.student_id=auth.uid())
    order by opens_at limit 4
  `)).rows);
}

export async function getPaperStats(db: DbClient): Promise<PaperStats | null> {
  const { data, error } = await db.rpc("get_my_paper_stats");
  if (error || !data) return null;
  const s = data as PaperStats;
  if (s.last) s.last = num(s.last, ["marks", "total_marks", "pct", "rank_island", "entrants_island", "rank_town", "entrants_town"]);
  return num(s, ["papers", "avg_pct", "best_pct", "points", "full_marks", "streak", "best_streak"]);
}


export async function getPaperBoard(
  db: DbClient,
  paperId: string,
  town: string | null,
  limit = 100,
  mode: "physical" | "online" | "all" = "physical"
): Promise<PaperLeaderRow[]> {
  const { data } = await db.rpc("paper_board", { p_paper: paperId, p_town: town, p_limit: limit, p_mode: mode });
  return ((data ?? []) as PaperLeaderRow[]).map((r) => num(r, ["rank", "marks", "total_marks", "pct", "entrants", "attempt"]));
}

export async function getOverallBoard(
  db: DbClient,
  f: { town?: string | null; year?: number | null; type?: string | null; from?: string | null; to?: string | null; limit?: number; mode?: "physical" | "online" | "all" }
): Promise<OverallLeaderRow[]> {
  const { data } = await db.rpc("season_board", {
    p_town: f.town ?? null,
    p_year: f.year ?? null,
    p_type: f.type ?? null,
    p_from: f.from ?? null,
    p_to: f.to ?? null,
    p_limit: f.limit ?? 100,
    p_mode: f.mode ?? "physical",
  });
  return ((data ?? []) as OverallLeaderRow[]).map((r) => num(r, ["rank", "points", "papers", "avg_pct", "best_pct", "entrants", "attempt"]));
}

export async function getPremiumStatus(db: DbClient): Promise<PremiumStatus | null> {
  const { data, error } = await db.rpc("my_premium_status");
  if (error || !data) return null;
  return num(data as PremiumStatus, ["papers", "avg", "since_slip", "threshold", "floor", "min_papers", "recover"]);
}

/** Published papers for the student's batch (plus any paper they have marks in), newest first. */
export async function getMyPapers(db: DbClient, userId: string, alYear: number | null) {
  const [{ data: papers }, { data: marks }, { data: subs }] = await Promise.all([
    db.from("papers").select("*").order("paper_date", { ascending: false }).order("created_at", { ascending: false }).limit(120),
    db.from("paper_marks").select("paper_id, marks, remark, mode, marked_pdf_path").eq("student_id", userId),
    db.from("paper_submissions").select("paper_id, status").eq("student_id", userId),
  ]);
  const mine = new Map(
    (marks ?? []).map((m) => [
      m.paper_id as string,
      {
        marks: Number(m.marks),
        remark: (m.remark as string | null) ?? null,
        mode: ((m.mode as string | null) ?? "physical") as "physical" | "online",
        marked_pdf_path: (m.marked_pdf_path as string | null) ?? null,
      },
    ])
  );
  const subStatus = new Map((subs ?? []).map((s) => [s.paper_id as string, String(s.status)]));
  return ((papers ?? []) as Paper[])
    .map((p) => ({ ...p, total_marks: Number(p.total_marks), mine: mine.get(p.id) ?? null, submissionStatus: subStatus.get(p.id) ?? null }))
    .filter((p) => p.mine || !p.al_year || !alYear || p.al_year === alYear);
}
