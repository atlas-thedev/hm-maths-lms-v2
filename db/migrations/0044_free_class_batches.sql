-- An empty list keeps a free class open to all signed-in students.
begin;

alter table public.classes
  add column if not exists free_batch_years integer[] not null default '{}'
    constraint classes_free_batch_years_valid check (
      coalesce(array_ndims(free_batch_years), 1) = 1
      and array_position(free_batch_years, null) is null
      and 2020 <= all(free_batch_years)
      and 2040 >= all(free_batch_years)
    );

-- Lessons, live links and class files already use this function.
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
          and po.status = 'approved'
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
  );
$$;

-- Keep restricted free classes out of the public catalogue and unrelated accounts.
-- Existing approved enrollments still let students find the classes they paid for.
drop policy if exists "classes free batch catalogue" on public.classes;
create policy "classes free batch catalogue" on public.classes as restrictive
  for select to anon
  using (not is_free or cardinality(free_batch_years) = 0);

drop policy if exists "classes free batch portal" on public.classes;
create policy "classes free batch portal" on public.classes as restrictive
  for select to authenticated
  using (not is_free or cardinality(free_batch_years) = 0 or public.has_class_access(id));

commit;
