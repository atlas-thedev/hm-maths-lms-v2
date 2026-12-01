-- Paper Class Online Workflow:
-- 1. Timed online window per paper (locked until physical session ends) + 20-min self-extension
-- 2. paper_submissions table (ordered page images, auto-merged PDF, admin marked PDF, timestamps)
-- 3. Physical vs Online mode on paper_marks & leaderboards (separate categories so online can't skew physical ranks)

ALTER TABLE public.papers
  ADD COLUMN IF NOT EXISTS online_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS physical_ends_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS online_opens_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS online_closes_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS duration_minutes integer DEFAULT 150,
  ADD COLUMN IF NOT EXISTS extension_minutes integer NOT NULL DEFAULT 20;

ALTER TABLE public.paper_marks
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'physical',
  ADD COLUMN IF NOT EXISTS marked_pdf_path text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'paper_marks_mode_check'
  ) THEN
    ALTER TABLE public.paper_marks
      ADD CONSTRAINT paper_marks_mode_check CHECK (mode IN ('physical', 'online'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.paper_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id uuid NOT NULL REFERENCES public.papers(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'graded')),
  page_paths text[] NOT NULL DEFAULT '{}'::text[],
  merged_pdf_path text,
  marked_pdf_path text,
  downloaded_at timestamp with time zone NOT NULL DEFAULT now(),
  submitted_at timestamp with time zone,
  extended_at timestamp with time zone,
  extension_reason text,
  extension_minutes integer NOT NULL DEFAULT 0,
  marks numeric(6,2),
  feedback text,
  graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (paper_id, student_id)
);

CREATE INDEX IF NOT EXISTS paper_submissions_paper_status_idx
  ON public.paper_submissions (paper_id, status, submitted_at DESC);

ALTER TABLE public.paper_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paper_submissions own read" ON public.paper_submissions;
CREATE POLICY "paper_submissions own read" ON public.paper_submissions
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "paper_submissions own insert" ON public.paper_submissions;
CREATE POLICY "paper_submissions own insert" ON public.paper_submissions
  FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "paper_submissions own update" ON public.paper_submissions;
CREATE POLICY "paper_submissions own update" ON public.paper_submissions
  FOR UPDATE TO authenticated
  USING ((student_id = auth.uid() AND status <> 'graded') OR public.is_admin())
  WITH CHECK ((student_id = auth.uid() AND status <> 'graded') OR public.is_admin());

DROP POLICY IF EXISTS "paper_submissions admin delete" ON public.paper_submissions;
CREATE POLICY "paper_submissions admin delete" ON public.paper_submissions
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Allow admins to upload marked PDFs into answer-sheets bucket & raise limit to 30 MB
UPDATE storage.buckets
   SET file_size_limit = 31457280
 WHERE id = 'answer-sheets';

DROP POLICY IF EXISTS "answer sheets admin insert" ON storage.objects;
CREATE POLICY "answer sheets admin insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'answer-sheets' AND public.is_admin());

DROP POLICY IF EXISTS "answer sheets admin update" ON storage.objects;
CREATE POLICY "answer sheets admin update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'answer-sheets' AND public.is_admin())
  WITH CHECK (bucket_id = 'answer-sheets' AND public.is_admin());

-- Lock paper PDF download for students until physical_ends_at / online_opens_at passes (when online_enabled = true)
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
begin
  if public.is_admin() then return true; end if;
  if auth.uid() is null then return false; end if;
  begin
    v_paper := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  select is_published, online_enabled, coalesce(online_opens_at, physical_ends_at), class_id
    into v_pub, v_online, v_unlock, v_class
    from public.papers where id = v_paper;
  if not coalesce(v_pub, false) then return false; end if;
  if v_online and v_unlock is not null and now() < v_unlock then
    return false;
  end if;
  if v_online and v_class is not null then
    -- Must have access to the Paper Class (or already have a mark in this paper)
    if not public.has_class_access(v_class, null)
       and not exists (select 1 from public.paper_marks where paper_id = v_paper and student_id = auth.uid()) then
      return false;
    end if;
  end if;
  return true;
end;
$function$;

-- Update paper_board with optional p_mode ('physical' | 'online' | 'all'), defaulting to 'physical'
DROP FUNCTION IF EXISTS public.paper_board(uuid, text, integer);
CREATE OR REPLACE FUNCTION public.paper_board(
  p_paper uuid,
  p_town text DEFAULT NULL::text,
  p_limit integer DEFAULT 100,
  p_mode text DEFAULT 'physical'::text
)
 RETURNS TABLE(
   rank bigint,
   student_code text,
   full_name text,
   town text,
   school text,
   marks numeric,
   total_marks numeric,
   pct numeric,
   is_me boolean,
   entrants bigint,
   attempt integer,
   al_year integer,
   premium boolean
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with p as (
    select id, total_marks from public.papers
    where id = p_paper and (is_published or public.is_admin()) and auth.uid() is not null
  ), r as (
    select m.student_id as uid, pr.student_id as code, pr.full_name, pr.town, pr.school, m.marks, p.total_marks,
           round(m.marks / (p.total_marks / 100.0), 1) as pct,
           rank() over (order by m.marks desc) as rk,
           count(1) over () as n, pr.attempt, pr.al_year
    from public.paper_marks m
    join p on p.id = m.paper_id
    join public.profiles pr on pr.id = m.student_id
    where (p_town is null or pr.town = p_town)
      and (p_mode is null or p_mode = 'all' or m.mode = p_mode)
  )
  select rk, case when uid = auth.uid() or public.is_admin() then code end, full_name, town,
         case when uid = auth.uid() or public.is_admin() then school end,
         marks, total_marks, pct, uid = auth.uid(), n, attempt::int, al_year, public.is_premium(uid)
  from r
  where rk <= greatest(1, least(coalesce(p_limit, 100), 500)) or uid = auth.uid()
  order by rk, full_name;
$function$;

-- Update season_board with optional p_mode ('physical' | 'online' | 'all'), defaulting to 'physical'
DROP FUNCTION IF EXISTS public.season_board(text, integer, text, date, date, integer);
CREATE OR REPLACE FUNCTION public.season_board(
  p_town text DEFAULT NULL::text,
  p_year integer DEFAULT NULL::integer,
  p_type text DEFAULT NULL::text,
  p_from date DEFAULT NULL::date,
  p_to date DEFAULT NULL::date,
  p_limit integer DEFAULT 100,
  p_mode text DEFAULT 'physical'::text
)
 RETURNS TABLE(
   rank bigint,
   student_code text,
   full_name text,
   town text,
   school text,
   points numeric,
   papers bigint,
   avg_pct numeric,
   best_pct numeric,
   is_me boolean,
   entrants bigint,
   attempt integer,
   al_year integer,
   premium boolean
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with s as (
    select m.student_id as uid,
           sum(m.marks / (p.total_marks / 100.0)) as pts,
           count(1) as n_papers,
           avg(m.marks / (p.total_marks / 100.0)) as avgp,
           max(m.marks / (p.total_marks / 100.0)) as bestp
    from public.paper_marks m
    join public.papers p on p.id = m.paper_id
    join public.profiles pr on pr.id = m.student_id
    where auth.uid() is not null
      and (p.is_published or public.is_admin())
      and (p_town is null or pr.town = p_town)
      and (p_year is null or pr.al_year = p_year)
      and (p_type is null or p.paper_type = p_type)
      and (p_from is null or p.paper_date >= p_from)
      and (p_to   is null or p.paper_date <= p_to)
      and (p_mode is null or p_mode = 'all' or m.mode = p_mode)
    group by m.student_id
  ), r as (
    select s.uid, s.pts, s.n_papers, s.avgp, s.bestp, rank() over (order by s.pts desc, s.avgp desc) as rk, count(1) over () as n from s
  )
  select r.rk, case when r.uid = auth.uid() or public.is_admin() then pr.student_id end, pr.full_name, pr.town,
         case when r.uid = auth.uid() or public.is_admin() then pr.school end,
         round(r.pts, 1), r.n_papers, round(r.avgp, 1), round(r.bestp, 1), r.uid = auth.uid(), r.n,
         pr.attempt::int, pr.al_year, public.is_premium(r.uid)
  from r join public.profiles pr on pr.id = r.uid
  where r.rk <= greatest(1, least(coalesce(p_limit, 100), 500)) or r.uid = auth.uid()
  order by r.rk, pr.full_name;
$function$;

GRANT EXECUTE ON FUNCTION public.paper_board(uuid, text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.season_board(text, integer, text, date, date, integer, text) TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.paper_submissions TO authenticated;
NOTIFY pgrst, 'reload schema';
