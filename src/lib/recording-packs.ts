import "server-only";
import { cache } from "react";
import { getSession, isStaffRole } from "@/lib/auth";
import { asService } from "@/lib/db/pg";
import type { StudyPack, StudyPackRecordingPromotion } from "./types";

// Private per-pack settings keep video sources out of public study_packs and the browser.
// Existing class bundles have no recording configuration and keep their original access rules.
export const recordingKey = (id: string) => "recording-pack:" + id.toLowerCase();
export type PackVideo = { id: string; title: string; youtube_id: string };
export type PackConfig = { videos: PackVideo[]; rules: Record<string, StudyPackRecordingPromotion> };

export const recordingCounts = cache(async () => {
  const rows = await asService(async c => (await c.query<{ id: string; count: number }>(
    "select p.id, jsonb_array_length(s.value->'videos') as count from public.study_packs p " +
    "join public.system_settings s on s.key = $1 || p.id::text", [recordingKey("")],
  )).rows);
  return new Map(rows.map(row => [row.id, row.count]));
});

export function withRecordingCount(pack: StudyPack, counts: Map<string, number>): StudyPack {
  return { ...pack, is_recording_pack: counts.has(pack.id), video_count: counts.get(pack.id) ?? 0 };
}

// Re-evaluate approvals and promotions on every request, including direct video requests.
// A reversed payment or expired rule must stop playback even on an already-open page.
export const getMyRecordingPacks = cache(async () => {
  const { user, profile } = await getSession();
  if (!user || !profile) return [];
  return asService(async c => (await c.query<{ pack_id: string; title: string; expires_at: string }>(`
    with grants as (
      select pack_id, reviewed_at + interval '40 days' as expires_at
      from public.pack_orders where student_id = $1 and status = 'approved'
      union all
      select sp.id, (rule->>'expires_at')::timestamptz
      from public.study_packs sp
      join public.system_settings s on s.key = $3 || sp.id::text
      cross join lateral jsonb_each(s.value->'rules') as r(year_key, rule)
      where year_key = $2::text and $4 = 'student' and (
        rule->>'paid_month' is null or exists (
          select 1 from public.enrollments e join public.classes cl on cl.id = e.class_id
          where e.student_id = $1 and e.status = 'approved' and e.amount > 0
            and cl.target_year::text = year_key and e.month = rule->>'paid_month'
        )
      )
    )
    select p.id as pack_id, p.title, max(g.expires_at) as expires_at
    from grants g join public.study_packs p on p.id = g.pack_id
    join public.system_settings s on s.key = $3 || p.id::text
    where g.expires_at > now() group by p.id
  `, [user.id, profile.al_year, recordingKey(""), profile.role])).rows);
});

export const accessibleRecordingPack = cache(async (id: string) => {
  const { profile } = await getSession();
  if (!profile || (!isStaffRole(profile.role) && !(await getMyRecordingPacks()).some(p => p.pack_id === id))) return null;
  const row = await asService(async c => (await c.query<{ pack: StudyPack; config: PackConfig }>(
    "select to_jsonb(p) as pack, s.value as config from public.study_packs p " +
    "join public.system_settings s on s.key = $2 where p.id = $1", [id, recordingKey(id)],
  )).rows[0]);
  return row ?? null;
});
