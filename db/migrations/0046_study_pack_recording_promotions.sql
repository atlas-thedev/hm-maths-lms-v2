begin;

create table if not exists public.study_pack_recording_promotions (
  pack_id uuid not null references public.study_packs(id) on delete cascade,
  paid_year integer not null check (paid_year between 2020 and 2040),
  expires_at timestamptz not null,
  primary key (pack_id, paid_year)
);

alter table public.study_pack_recording_promotions enable row level security;
grant all on public.study_pack_recording_promotions to service_role;

-- Eligibility follows the student's approved payments, including newly approved receipts and reversals.
create or replace function public.my_study_pack_recordings()
returns table (pack_id uuid, class_id uuid, title text, month text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, i.class_id, p.title, p.start_month, max(r.expires_at)
  from public.study_pack_recording_promotions r
  join public.study_packs p on p.id = r.pack_id
  join public.study_pack_items i on i.pack_id = p.id
  join public.profiles student on student.id = auth.uid() and student.role = 'student' and student.al_year = r.paid_year
  where r.expires_at > now()
    and exists (
      select 1
      from public.enrollments e
      join public.classes paid_class on paid_class.id = e.class_id
      where e.student_id = student.id and e.status = 'approved' and e.amount > 0
        and paid_class.target_year = r.paid_year
    )
  group by p.id, i.class_id;
$$;

revoke all on function public.my_study_pack_recordings() from public, anon;
grant execute on function public.my_study_pack_recordings() to authenticated, service_role;

drop policy if exists "lessons read study pack promotion" on public.lessons;
create policy "lessons read study pack promotion" on public.lessons for select to authenticated
  using (youtube_url is not null and not is_cancelled and (class_id, month) in (
    select r.class_id, r.month from public.my_study_pack_recordings() r
  ));

-- Inactive classes attached to packs are listed within the pack catalogue, not as individual classes.
drop policy if exists "classes study pack catalogue" on public.classes;
create policy "classes study pack catalogue" on public.classes for select to anon, authenticated
  using (id in (
    select i.class_id from public.study_pack_items i join public.study_packs p on p.id = i.pack_id
    where p.is_active
  ));

drop policy if exists "classes study pack viewers" on public.classes;
create policy "classes study pack viewers" on public.classes for select to authenticated
  using (id in (select r.class_id from public.my_study_pack_recordings() r)
    or (id in (select i.class_id from public.study_pack_items i) and public.has_class_access(id)));

-- Complimentary access has its own expiry and does not create an order or modify a paid enrollment.
drop policy if exists "pack orders require payment outside promotion" on public.pack_orders;
create policy "pack orders require payment outside promotion" on public.pack_orders as restrictive
  for insert to authenticated
  with check (public.is_admin() or pack_id not in (select r.pack_id from public.my_study_pack_recordings() r));

commit;
