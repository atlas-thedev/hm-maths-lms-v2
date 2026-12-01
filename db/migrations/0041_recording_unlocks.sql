-- Migration 0041: Past-recordings unlock rules.
-- Safe to re-run (idempotent).
--
-- Lets staff (admin, owner, developer, superadmin) grant students who have an active approved
-- enrollment for specified month(s) (e.g. 2026-11, 2026-12) access to earlier months' lessons
-- (recordings + tute PDFs) of that class — either for one specific class or for all classes.
-- Access automatically follows the paid enrollment's access_until expiry and works for Combo
-- enrollments too.

create or replace function public.valid_month_array(p_months text[])
returns boolean language sql immutable as $$
  select p_months is not null
     and cardinality(p_months) between 1 and 24
     and not exists (
       select 1 from unnest(p_months) as m
       where m is null or m !~ '^\d{4}-(0[1-9]|1[0-2])$'
     );
$$;

create table if not exists public.recording_unlocks (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid references public.classes (id) on delete cascade, -- NULL = all classes
  paid_months text[] not null check (public.valid_month_array(paid_months)),
  from_month  text check (from_month is null or from_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  expires_at  timestamptz,
  note        text check (char_length(coalesce(note, '')) <= 120),
  is_active   boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists recording_unlocks_active_idx
  on public.recording_unlocks (class_id)
  where is_active;

alter table public.recording_unlocks enable row level security;

drop policy if exists "recording_unlocks read" on public.recording_unlocks;
create policy "recording_unlocks read" on public.recording_unlocks for select to authenticated
  using (public.is_admin() or (is_active and (expires_at is null or expires_at > now())));

drop policy if exists "recording_unlocks admin write" on public.recording_unlocks;
create policy "recording_unlocks admin write" on public.recording_unlocks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.recording_unlocks to authenticated;
grant all on public.recording_unlocks to service_role;
grant execute on function public.valid_month_array(text[]) to anon, authenticated, service_role;

-- Extend has_class_access so an active recording_unlocks rule opens earlier months (p_month < e.month)
-- for students with an active approved enrollment (direct or via a parent Combo) in ru.paid_months.
create or replace function public.has_class_access(p_class uuid, p_month text default null)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_admin()
    or exists (select 1 from public.classes c where c.id = p_class and c.is_free and c.is_active)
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
  );
$$;
