-- Migration 0042: Multi-month Study Packs in the shop.
-- Safe to re-run (idempotent).
--
-- A Study Pack bundles one or more classes (online or hall, including Combos) across 1–12 calendar
-- months at a single pack price. Students upload one bank slip (pack_orders); approving the order
-- automatically creates approved enrollments for every class × month via DB trigger, without
-- double-counting revenue or notifications. Optional include_past_recordings unlocks earlier
-- recordings of the included classes while the pack is active.

create table if not exists public.study_packs (
  id                      uuid primary key default gen_random_uuid(),
  title                   text not null check (char_length(btrim(title)) between 2 and 160),
  description             text check (char_length(coalesce(description, '')) <= 2000),
  target_year             int check (target_year is null or (target_year between 2020 and 2040)),
  banner_url              text,
  price                   numeric(10,2) not null default 0 check (price >= 0),
  start_month             text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  months                  int not null default 1 check (months between 1 and 12),
  include_past_recordings boolean not null default false,
  sale_ends_at            timestamptz,
  is_active               boolean not null default true,
  created_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists study_packs_active_idx
  on public.study_packs (is_active, target_year, created_at desc);

create table if not exists public.study_pack_items (
  pack_id    uuid not null references public.study_packs (id) on delete cascade,
  class_id   uuid not null references public.classes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (pack_id, class_id)
);

create table if not exists public.pack_orders (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles (id) on delete cascade,
  pack_id     uuid not null references public.study_packs (id) on delete restrict,
  amount      numeric(10,2) check (amount is null or amount >= 0),
  slip_url    text,
  bank_ref    text check (char_length(coalesce(bank_ref, '')) <= 80),
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note  text check (char_length(coalesce(admin_note, '')) <= 300),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now()
);

create unique index if not exists pack_orders_one_pending_uniq
  on public.pack_orders (student_id, pack_id) where status = 'pending';
create index if not exists pack_orders_status_idx
  on public.pack_orders (status, created_at desc);
create index if not exists pack_orders_student_idx
  on public.pack_orders (student_id, created_at desc);

alter table public.enrollments
  add column if not exists pack_order_id uuid references public.pack_orders (id) on delete cascade;
create index if not exists enrollments_pack_order_idx
  on public.enrollments (pack_order_id) where pack_order_id is not null;

drop trigger if exists study_packs_updated_at on public.study_packs;
create trigger study_packs_updated_at before update on public.study_packs
  for each row execute function public.set_updated_at();

-- ─── RLS & grants ─────────────────────────────────────────────────────────────
alter table public.study_packs enable row level security;
alter table public.study_pack_items enable row level security;
alter table public.pack_orders enable row level security;

drop policy if exists "study_packs public read" on public.study_packs;
create policy "study_packs public read" on public.study_packs for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists "study_packs admin write" on public.study_packs;
create policy "study_packs admin write" on public.study_packs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "study_pack_items public read" on public.study_pack_items;
create policy "study_pack_items public read" on public.study_pack_items for select to anon, authenticated
  using (true);

drop policy if exists "study_pack_items admin write" on public.study_pack_items;
create policy "study_pack_items admin write" on public.study_pack_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "pack_orders read own or admin" on public.pack_orders;
create policy "pack_orders read own or admin" on public.pack_orders for select to authenticated
  using (student_id = auth.uid() or public.is_admin());

drop policy if exists "pack_orders student insert" on public.pack_orders;
create policy "pack_orders student insert" on public.pack_orders for insert to authenticated
  with check (
    public.is_admin()
    or (
      student_id = auth.uid()
      and slip_url like (auth.uid()::text || '/%')
      and exists (
        select 1 from public.study_packs sp
        where sp.id = pack_orders.pack_id
          and sp.is_active
          and (sp.sale_ends_at is null or sp.sale_ends_at > now())
      )
    )
  );

drop policy if exists "pack_orders student withdraw" on public.pack_orders;
create policy "pack_orders student withdraw" on public.pack_orders for delete to authenticated
  using (public.is_admin() or (student_id = auth.uid() and status = 'pending'));

drop policy if exists "pack_orders admin update" on public.pack_orders;
create policy "pack_orders admin update" on public.pack_orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Allow any staff admin (not only owner) to upload pack cover images under class-banners/packs/
drop policy if exists "pack banners admin insert" on storage.objects;
create policy "pack banners admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'class-banners' and name like 'packs/%' and public.is_admin());

grant select on public.study_packs, public.study_pack_items to anon;
grant select, insert, update, delete on public.study_packs, public.study_pack_items, public.pack_orders to authenticated;
grant all on public.study_packs, public.study_pack_items, public.pack_orders to service_role;

-- ─── Guard trigger on pack_orders ─────────────────────────────────────────────
create or replace function public.guard_pack_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'UPDATE' then
      raise exception 'Pack orders can only be changed by an admin';
    end if;
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.admin_note := nullif(left(btrim(regexp_replace(coalesce(new.admin_note, ''), 'Paid at class \(cash\)|Study Pack:', '', 'gi')), 300), '');
    select price into new.amount from public.study_packs where id = new.pack_id;
  else
    if tg_op = 'INSERT' and new.amount is null then
      select price into new.amount from public.study_packs where id = new.pack_id;
    end if;
    if new.status in ('approved', 'rejected') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
      new.reviewed_at := coalesce(new.reviewed_at, now());
      new.reviewed_by := coalesce(auth.uid(), new.reviewed_by, case when tg_op = 'UPDATE' then old.reviewed_by else null end);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists pack_orders_guard on public.pack_orders;
create trigger pack_orders_guard before insert or update on public.pack_orders
  for each row execute function public.guard_pack_order();

-- ─── Apply trigger: approve → unlock all classes × months; reject → revoke pack rows ───
create or replace function public.pack_order_apply()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_pack         record;
  v_start_date   date;
  v_access_until timestamptz;
  v_class_id     uuid;
  v_month        text;
  v_note         text;
  i              int;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select id, title, start_month, months into v_pack
      from public.study_packs where id = new.pack_id;
    if v_pack.id is null then return null; end if;

    v_start_date := to_date(v_pack.start_month || '-01', 'YYYY-MM-DD');
    -- Valid until end of the pack's final month + 15 days, or at least 40 days from approval (for late buyers).
    v_access_until := greatest(
      ((v_start_date + (v_pack.months || ' months')::interval)::timestamp at time zone 'Asia/Colombo') + interval '15 days',
      now() + interval '40 days'
    );
    v_note := left('Study Pack: ' || v_pack.title, 300);

    for v_class_id in
      select distinct cid from (
        select spi.class_id as cid
          from public.study_pack_items spi
         where spi.pack_id = new.pack_id
        union
        select ci.class_id as cid
          from public.study_pack_items spi
          join public.combo_items ci on ci.combo_id = spi.class_id
         where spi.pack_id = new.pack_id
      ) expanded
    loop
      for i in 0 .. (v_pack.months - 1) loop
        v_month := to_char((v_start_date + (i || ' months')::interval)::date, 'YYYY-MM');
        insert into public.enrollments (
          student_id, class_id, month, status, amount, admin_note, access_until, reviewed_by, reviewed_at, pack_order_id
        ) values (
          new.student_id, v_class_id, v_month, 'approved', 0, v_note, v_access_until,
          new.reviewed_by, coalesce(new.reviewed_at, now()), new.id
        )
        on conflict (student_id, class_id, month) do update set
          status = 'approved',
          access_until = greatest(coalesce(public.enrollments.access_until, '-infinity'::timestamptz), excluded.access_until),
          reviewed_by = coalesce(excluded.reviewed_by, public.enrollments.reviewed_by),
          reviewed_at = coalesce(excluded.reviewed_at, public.enrollments.reviewed_at),
          -- Preserve independently paid enrollments so rejecting this pack never deletes a separately paid month.
          pack_order_id = case
            when public.enrollments.status = 'approved' and public.enrollments.pack_order_id is null
              then null
            else excluded.pack_order_id
          end,
          admin_note = case
            when public.enrollments.status = 'approved' and public.enrollments.pack_order_id is null
              then public.enrollments.admin_note
            else excluded.admin_note
          end;
      end loop;
    end loop;
  elsif tg_op = 'UPDATE' and old.status = 'approved' and new.status <> 'approved' then
    delete from public.enrollments where pack_order_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists pack_orders_apply on public.pack_orders;
create trigger pack_orders_apply after insert or update of status on public.pack_orders
  for each row execute function public.pack_order_apply();

-- ─── Audit log & notification for pack_orders (one entry per pack purchase) ───
create or replace function public.audit_pack_order_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor_id     uuid := coalesce(new.reviewed_by, auth.uid());
  v_actor_name   text;
  v_actor_role   text;
  v_student_name text;
  v_student_code text;
  v_student_mob  text;
  v_pack_title   text;
  v_pack_price   numeric(10,2);
  v_start_month  text;
  v_months       int;
  v_action       text;
begin
  if new.status in ('approved', 'rejected')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    if v_actor_id is not null then
      select full_name, role into v_actor_name, v_actor_role from public.profiles where id = v_actor_id;
    end if;
    select full_name, student_id, mobile into v_student_name, v_student_code, v_student_mob
      from public.profiles where id = new.student_id;
    select title, price, start_month, months into v_pack_title, v_pack_price, v_start_month, v_months
      from public.study_packs where id = new.pack_id;

    if tg_op = 'INSERT' and new.status = 'approved' and new.slip_url is null then
      v_action := 'pack_grant';
    elsif new.status = 'approved' then
      v_action := 'pack_approved';
    else
      v_action := 'pack_rejected';
    end if;

    insert into public.admin_audit_logs (
      actor_id, actor_name, actor_role, category, action, target_id,
      student_id, student_name, student_code, summary, details
    ) values (
      v_actor_id,
      coalesce(v_actor_name, 'System / Admin'),
      coalesce(v_actor_role, 'admin'),
      'receipt',
      v_action,
      new.id::text,
      new.student_id,
      v_student_name,
      v_student_code,
      coalesce(v_pack_title, 'Study Pack') || ' · ' || coalesce(v_start_month, '') || ' (' || coalesce(v_months, 1) || 'm)',
      jsonb_build_object(
        'pack_order_id', new.id,
        'pack_id', new.pack_id,
        'pack_title', v_pack_title,
        'start_month', v_start_month,
        'months', v_months,
        'amount', coalesce(new.amount, v_pack_price),
        'bank_ref', new.bank_ref,
        'slip_url', new.slip_url,
        'admin_note', new.admin_note,
        'prev_status', case when tg_op = 'UPDATE' then old.status else null end,
        'new_status', new.status,
        'student_mobile', v_student_mob
      )
    );
  end if;
  return null;
end;
$$;

drop trigger if exists pack_orders_audit on public.pack_orders;
create trigger pack_orders_audit after insert or update of status on public.pack_orders
  for each row execute function public.audit_pack_order_review();

create or replace function public.notify_pack_order_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('approved','rejected')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    insert into public.notifications (user_id, kind, link, data)
    select new.student_id,
           'payment_' || new.status,
           case when new.status = 'approved' then '/dashboard/classes' else '/dashboard/payments' end,
           jsonb_build_object(
             'pack_order_id', new.id,
             'pack_id', new.pack_id,
             'class', sp.title,
             'month', sp.start_month,
             'note', new.admin_note
           )
      from public.study_packs sp where sp.id = new.pack_id;
  end if;
  return null;
end;
$$;

drop trigger if exists pack_orders_notify on public.pack_orders;
create trigger pack_orders_notify after insert or update of status on public.pack_orders
  for each row execute function public.notify_pack_order_review();

-- ─── Keep enrollment triggers clean for pack child rows & prevent student spoofing ───
create or replace function public.guard_enrollment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_clean_note text;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      v_clean_note := nullif(left(btrim(regexp_replace(coalesce(new.admin_note, ''), 'Paid at class \(cash\)|Combo Pack \([^)]*\)|Study Pack:', '', 'gi')), 300), '');
      new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
      new.admin_note := v_clean_note;
      new.access_until := null;
      new.pack_order_id := null;
      select fee into new.amount from public.classes where id = new.class_id;
    elsif new.status in ('approved', 'rejected') then
      new.reviewed_at := coalesce(new.reviewed_at, now());
      new.reviewed_by := coalesce(auth.uid(), new.reviewed_by);
      if new.status = 'approved' then
        new.access_until := coalesce(new.access_until, now() + interval '40 days');
      end if;
    end if;
    return new;
  end if;
  -- UPDATE
  if auth.uid() is not null and not public.is_admin() then
    v_clean_note := nullif(left(btrim(regexp_replace(coalesce(new.admin_note, ''), 'Paid at class \(cash\)|Combo Pack \([^)]*\)|Study Pack:', '', 'gi')), 300), '');
    new.student_id := old.student_id; new.class_id := old.class_id; new.month := old.month;
    new.amount := old.amount; new.status := 'pending';
    new.reviewed_by := null; new.reviewed_at := null;
    new.admin_note := v_clean_note;
    new.access_until := null;
    new.pack_order_id := null;
    new.created_at := now();
  elsif new.status is distinct from old.status then
    new.reviewed_at := now();
    new.reviewed_by := coalesce(auth.uid(), new.reviewed_by, old.reviewed_by);
    if new.status = 'approved' and new.access_until is not distinct from old.access_until then
      new.access_until := now() + interval '40 days';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.audit_enrollment_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_actor_id     uuid := coalesce(new.reviewed_by, auth.uid());
  v_actor_name   text;
  v_actor_role   text;
  v_student_name text;
  v_student_code text;
  v_student_mob  text;
  v_class_title  text;
  v_class_fee    numeric(10,2);
  v_action       text;
begin
  if new.status in ('approved', 'rejected')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    -- Auto-created Combo / Study Pack child rows are covered by their parent receipt; don't double-log.
    if new.pack_order_id is not null then
      return null;
    end if;
    if coalesce(new.admin_note, '') ilike '%Combo Pack (%' and coalesce(new.amount, 0) = 0 then
      return null;
    end if;

    if v_actor_id is not null then
      select full_name, role into v_actor_name, v_actor_role from public.profiles where id = v_actor_id;
    end if;
    select full_name, student_id, mobile into v_student_name, v_student_code, v_student_mob
      from public.profiles where id = new.student_id;
    select title, fee into v_class_title, v_class_fee
      from public.classes where id = new.class_id;

    if tg_op = 'INSERT' and new.status = 'approved' and new.slip_url is null then
      v_action := 'cash_grant';
    elsif new.status = 'approved' then
      v_action := 'receipt_approved';
    else
      v_action := 'receipt_rejected';
    end if;

    insert into public.admin_audit_logs (
      actor_id, actor_name, actor_role, category, action, target_id,
      student_id, student_name, student_code, summary, details
    ) values (
      v_actor_id,
      coalesce(v_actor_name, 'System / Admin'),
      coalesce(v_actor_role, 'admin'),
      'receipt',
      v_action,
      new.id::text,
      new.student_id,
      v_student_name,
      v_student_code,
      coalesce(v_class_title, 'Class') || ' · ' || new.month,
      jsonb_build_object(
        'enrollment_id', new.id,
        'class_id', new.class_id,
        'class_title', v_class_title,
        'month', new.month,
        'amount', coalesce(new.amount, v_class_fee),
        'bank_ref', new.bank_ref,
        'slip_url', new.slip_url,
        'admin_note', new.admin_note,
        'prev_status', case when tg_op = 'UPDATE' then old.status else null end,
        'new_status', new.status,
        'student_mobile', v_student_mob
      )
    );
  end if;
  return null;
end;
$$;

create or replace function public.notify_enrollment_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('approved','rejected')
     and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    if new.pack_order_id is not null then
      return null;
    end if;
    if coalesce(new.admin_note, '') ilike '%Combo Pack (%' and coalesce(new.amount, 0) = 0 then
      return null;
    end if;
    insert into public.notifications (user_id, kind, link, data)
    select new.student_id, 'payment_' || new.status, '/dashboard/payments',
           jsonb_build_object('enrollment_id', new.id, 'class_id', new.class_id, 'class', c.title,
                              'month', new.month, 'note', new.admin_note)
      from public.classes c where c.id = new.class_id;
  end if;
  return null;
end;
$$;

-- ─── Extend has_class_access for Study Packs with include_past_recordings ─────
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
