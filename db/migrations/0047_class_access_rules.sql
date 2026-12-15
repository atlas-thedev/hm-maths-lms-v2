-- Monthly class benefits are evaluated when access is requested. Never write a
-- payment, create a delivery or replace a student's separate enrollment.
begin;
set local lock_timeout = '3s';

create table if not exists public.class_access_rules (
  id uuid primary key default gen_random_uuid(),
  source uuid not null references public.classes(id) on delete cascade,
  target uuid not null references public.classes(id) on delete cascade,
  year integer not null check (year between 2020 and 2100),
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  check (source <> target),
  unique (month, source, target)
);
alter table public.class_access_rules enable row level security;
revoke all on public.class_access_rules from public, anon, authenticated;
grant select, insert, update, delete on public.class_access_rules to service_role;

-- Match the paid parent of a combo rather than its zero-value child rows.
-- A bonus cannot itself qualify for another bonus. Reversals take effect immediately.
create or replace function public.my_class_bonuses()
returns table (class_id uuid, month text, access_until timestamptz)
language sql stable security definer set search_path = pg_catalog, public as $$
  select r.target, r.month,
    max(least(e.access_until, (date_trunc('month', now() at time zone 'Asia/Colombo')
                              + interval '1 month') at time zone 'Asia/Colombo'))
  from public.class_access_rules r
  join public.profiles p on p.id = auth.uid() and p.role = 'student' and p.al_year = r.year
  join public.classes src on src.id = r.source and src.target_year = r.year and src.is_active and not src.is_free
  join public.classes dst on dst.id = r.target and dst.target_year = r.year and dst.is_active
    and not dst.is_free and dst.class_type <> 'Combo'
  join public.enrollments e on e.student_id = p.id and e.month = r.month and e.status = 'approved'
    and (e.access_until is null or e.access_until > now())
    and (e.amount > 0 or exists (
      select 1 from public.pack_orders po where po.id = e.pack_order_id and po.student_id = p.id and po.status = 'approved' and po.amount > 0
    ))
    and (e.class_id = r.source or exists (
      select 1 from public.combo_items ci where ci.combo_id = e.class_id and ci.class_id = r.source
    ))
  where r.enabled and r.month = to_char(now() at time zone 'Asia/Colombo', 'YYYY-MM')
  group by r.target, r.month;
$$;
revoke all on function public.my_class_bonuses() from public, anon;
grant execute on function public.my_class_bonuses() to authenticated, service_role;

-- Keep all existing direct, combo, recording and pack checks from 0044.
create or replace function public.has_class_access(p_class uuid, p_month text default null)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_admin()
    or exists (
      select 1 from public.classes c
      where c.id = p_class and c.is_free and c.is_active
        and (cardinality(c.free_batch_years) = 0 or public.my_al_year() = any(c.free_batch_years))
    )
    or exists (
      select 1 from public.enrollments e
      where e.student_id = auth.uid() and e.class_id = p_class and e.status = 'approved'
        and (p_month is null or e.month = p_month)
        and (e.access_until is null or e.access_until > now())
    )
    or exists (
      select 1 from public.enrollments e
      join public.combo_items ci on ci.combo_id = e.class_id
      where e.student_id = auth.uid() and ci.class_id = p_class and e.status = 'approved'
        and (p_month is null or e.month = p_month)
        and (e.access_until is null or e.access_until > now())
    )
    or (
      p_month is not null and exists (
        select 1
        from public.recording_unlocks ru
        join public.enrollments e
          on e.student_id = auth.uid()
         and e.status = 'approved'
         and (e.access_until is null or e.access_until > now())
         and e.month = any(ru.paid_months)
         and p_month < e.month
         and (
           e.class_id = p_class
           or exists (
             select 1 from public.combo_items ci
             where ci.combo_id = e.class_id and ci.class_id = p_class
           )
         )
        where ru.is_active
          and (ru.expires_at is null or ru.expires_at > now())
          and (ru.class_id is null or ru.class_id = p_class or ru.class_id = e.class_id)
          and (ru.from_month is null or p_month >= ru.from_month)
      )
    )
    or (
      p_month is not null and exists (
        select 1
        from public.pack_orders po
        join public.study_packs sp on sp.id = po.pack_id
        join public.enrollments e on e.pack_order_id = po.id
        where po.student_id = auth.uid()
          and po.status = 'approved' and po.amount > 0
          and sp.include_past_recordings
          and e.status = 'approved'
          and (e.access_until is null or e.access_until > now())
          and p_month < sp.start_month
          and (
            e.class_id = p_class
            or exists (
              select 1 from public.combo_items ci
              where ci.combo_id = e.class_id and ci.class_id = p_class
            )
          )
      )
    )
    or exists (
      select 1 from public.my_class_bonuses() b
      where b.class_id = p_class and (p_month is null or b.month = p_month)
    )
  );
$$;

-- A separate, active, class-specific past-recordings rule can also cover
-- complimentary students. This does not open old live links or class files.
drop policy if exists "lessons bonus past recordings" on public.lessons;
create policy "lessons bonus past recordings" on public.lessons for select to authenticated
  using (youtube_url is not null and not is_cancelled and exists (
    select 1 from public.my_class_bonuses() b
    join public.recording_unlocks ru on ru.class_id = b.class_id and b.month = any(ru.paid_months)
    where b.class_id = lessons.class_id and lessons.month < b.month
      and ru.is_active and (ru.expires_at is null or ru.expires_at > now())
      and (ru.from_month is null or lessons.month >= ru.from_month)
  ));

notify pgrst, 'reload schema';
commit;
