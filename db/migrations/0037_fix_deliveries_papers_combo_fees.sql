-- Migration 0037:
-- 1. Preserve student attendance mode / notes in guard_enrollment() (don't wipe admin_note on student submit).
-- 2. Do not queue tute postal deliveries for physical institute students or cash-at-class grants.
-- 3. Allow any logged-in student to download PDFs/files of published papers in the "papers" bucket.
-- 4. Avoid double-counting Combo child enrollments in audit logs, notifications, and fee totals.
-- Safe to re-run.

-- ─── 1. guard_enrollment(): preserve student attendance mode & notes safely ──
create or replace function public.guard_enrollment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_clean_note text;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      v_clean_note := nullif(left(btrim(regexp_replace(coalesce(new.admin_note, ''), 'Paid at class \(cash\)|Combo Pack \([^)]*\)', '', 'gi')), 300), '');
      new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
      new.admin_note := v_clean_note;
      new.access_until := null;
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
    -- A student re-submitting a slip (rejected, or an approved month whose access ran out).
    v_clean_note := nullif(left(btrim(regexp_replace(coalesce(new.admin_note, ''), 'Paid at class \(cash\)|Combo Pack \([^)]*\)', '', 'gi')), 300), '');
    new.student_id := old.student_id; new.class_id := old.class_id; new.month := old.month;
    new.amount := old.amount; new.status := 'pending';
    new.reviewed_by := null; new.reviewed_at := null;
    new.admin_note := v_clean_note;
    new.access_until := null;
    new.created_at := now();
  elsif new.status is distinct from old.status then
    new.reviewed_at := now();
    new.reviewed_by := coalesce(auth.uid(), new.reviewed_by, old.reviewed_by);
    -- (Re-)approved: a fresh 40 days, unless staff set the date in this same update.
    if new.status = 'approved' and new.access_until is not distinct from old.access_until then
      new.access_until := now() + interval '40 days';
    end if;
  end if;
  return new;
end;
$$;

-- ─── 2. queue_class_tute(): only queue postal deliveries for Online students ─
create or replace function public.queue_class_tute(p_student uuid, p_class uuid, p_month text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_town text;
begin
  if not exists (select 1 from public.classes c where c.id = p_class and c.posts_tutes and not c.is_free and c.class_type <> 'Combo') then return; end if;
  if exists (select 1 from public.tute_skips s where s.class_id = p_class and s.month = p_month) then return; end if;

  -- Students attending a physical institute or paying cash at class get their tutes at the institute hall.
  if coalesce(p_note, '') ilike '%[භෞතිකව%' or coalesce(p_note, '') ilike '%Paid at class (cash)%' then
    return;
  end if;

  select town into v_town from public.profiles where id = p_student;
  -- Normal physical institute students do not get queued for tute delivery unless they explicitly chose [Online].
  if coalesce(v_town, 'Online') <> 'Online' and coalesce(p_note, '') not ilike '%[Online]%' then
    return;
  end if;

  insert into public.deliveries (student_id, kind, class_id, month, method, address, phone, note)
  select p_student, 'class_tute', p_class, p_month, 'post', a.address, a.phone, null
    from public.profile_post_address(p_student) a
  on conflict (student_id, class_id, month) where kind = 'class_tute' do nothing;
end;
$$;

-- Remove waiting (unpacked / packed) class tute deliveries for physical institute students.
delete from public.deliveries d
 where d.kind = 'class_tute'
   and d.status in ('to_pack', 'packed')
   and (
     d.method = 'class'
     or exists (
       select 1 from public.profiles p
        where p.id = d.student_id
          and coalesce(p.town, 'Online') <> 'Online'
          and not exists (
            select 1 from public.enrollments e
             where e.student_id = d.student_id
               and e.class_id = d.class_id
               and e.month = d.month
               and coalesce(e.admin_note, '') ilike '%[Online]%'
          )
     )
   );

-- ─── 3. can_read_paper_file(): allow logged-in students to download published paper PDFs ──
create or replace function public.can_read_paper_file(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_paper uuid; v_pub boolean;
begin
  if public.is_admin() then return true; end if;
  if auth.uid() is null then return false; end if;
  begin
    v_paper := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  select is_published into v_pub from public.papers where id = v_paper;
  return coalesce(v_pub, false);
end;
$$;

-- ─── 4. Combo Pack child enrollments: never double-count fees, audit logs, or notices ──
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
    -- Auto-created Combo child rows are covered by the parent Combo Pack receipt; don't log duplicate fees.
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
    -- Skip duplicate "payment approved" notifications for auto-generated Combo child rows.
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

-- Backfill existing Combo child rows so amount is 0 (never NULL, which fell back to child class fee).
update public.enrollments
   set amount = 0
 where amount is null
   and coalesce(admin_note, '') ilike '%Combo Pack (%';

-- Clean up duplicate child receipt audit logs created for Combo Pack children so staff/revenue totals are accurate.
delete from public.admin_audit_logs
 where category = 'receipt'
   and coalesce(details->>'admin_note', '') ilike '%Combo Pack (%';
