-- Enforce:
-- 1. Online papers lock the Marksheet (answers_path) until the student submits their paper (or already has a mark).
-- 2. Question paper (paper_path) remains locked until coalesce(online_opens_at, physical_ends_at).

CREATE OR REPLACE FUNCTION public.can_read_paper_file(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_paper uuid;
  v_pub boolean;
  v_online boolean;
  v_unlock timestamptz;
  v_class uuid;
  v_answers_path text;
  v_has_mark boolean;
  v_has_submitted boolean;
begin
  if public.is_admin() then return true; end if;
  if auth.uid() is null then return false; end if;
  begin
    v_paper := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;

  select is_published, online_enabled, coalesce(online_opens_at, physical_ends_at), class_id, answers_path
    into v_pub, v_online, v_unlock, v_class, v_answers_path
    from public.papers where id = v_paper;

  if not coalesce(v_pub, false) then return false; end if;

  if not coalesce(v_online, false) then
    return true;
  end if;

  select exists(select 1 from public.paper_marks where paper_id = v_paper and student_id = auth.uid())
    into v_has_mark;

  -- Must be enrolled in the paper class (or already have a mark)
  if v_class is not null and not v_has_mark then
    if not public.has_class_access(v_class, null) then
      return false;
    end if;
  end if;

  -- Marksheet / Answers file: ONLY unlocked after student uploads their paper (or already sat & got marked)
  if v_answers_path is not null and p_name = v_answers_path then
    if v_has_mark then return true; end if;
    select exists(
      select 1 from public.paper_submissions
      where paper_id = v_paper and student_id = auth.uid() and status in ('submitted', 'graded')
    ) into v_has_submitted;
    return v_has_submitted;
  end if;

  -- Question paper file: locked until physical class ends / online_opens_at passes (unless already marked)
  if not v_has_mark and v_unlock is not null and now() < v_unlock then
    return false;
  end if;

  return true;
end;
$function$;

NOTIFY pgrst, 'reload schema';
