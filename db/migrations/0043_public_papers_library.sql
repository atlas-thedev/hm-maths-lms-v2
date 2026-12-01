-- Migration 0043: Public Past Papers, Model Papers & School Term Tests Library (/past-papers).
-- Safe to re-run (idempotent).
--
-- Anyone (no login required) can browse, preview and download published papers & marking schemes.
-- All staff (admin, owner, developer, superadmin) can upload, edit, publish/hide, and delete papers.

create table if not exists public.public_papers (
  id                     uuid primary key default gen_random_uuid(),
  slug                   text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 3 and 140),
  title                  text not null check (char_length(btrim(title)) between 3 and 200),
  description            text check (char_length(coalesce(description, '')) <= 2000),
  category               text not null default 'past_paper' check (category in ('past_paper', 'model_paper', 'school_term', 'provincial_term')),
  subject                text not null default 'Combined Mathematics' check (char_length(btrim(subject)) between 2 and 80),
  year                   int not null check (year between 2000 and 2040),
  grade                  text check (grade is null or grade in ('12', '13', 'al')),
  term                   smallint check (term is null or term between 1 and 3),
  paper_part             text not null default 'full' check (paper_part in ('paper_1', 'paper_2', 'full', 'other')),
  medium                 text not null default 'si' check (medium in ('si', 'en', 'ta')),
  source_name            text check (char_length(coalesce(source_name, '')) <= 120),
  paper_pdf_url          text not null check (char_length(btrim(paper_pdf_url)) between 5 and 500),
  marking_pdf_url        text check (marking_pdf_url is null or char_length(btrim(marking_pdf_url)) between 5 and 500),
  discussion_youtube_url text check (discussion_youtube_url is null or char_length(btrim(discussion_youtube_url)) <= 300),
  file_size_bytes        bigint check (file_size_bytes is null or file_size_bytes >= 0),
  download_count         int not null default 0 check (download_count >= 0),
  is_published           boolean not null default true,
  created_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists public_papers_browse_idx
  on public.public_papers (is_published, category, year desc, created_at desc);
create index if not exists public_papers_medium_idx
  on public.public_papers (medium, year desc)
  where is_published;

drop trigger if exists public_papers_updated_at on public.public_papers;
create trigger public_papers_updated_at before update on public.public_papers
  for each row execute function public.set_updated_at();

alter table public.public_papers enable row level security;

drop policy if exists "public_papers public read" on public.public_papers;
create policy "public_papers public read" on public.public_papers for select to anon, authenticated
  using (is_published or public.is_admin());

drop policy if exists "public_papers admin write" on public.public_papers;
create policy "public_papers admin write" on public.public_papers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.public_papers to anon;
grant select, insert, update, delete on public.public_papers to authenticated;
grant all on public.public_papers to service_role;

-- Public storage bucket for past papers, model papers, term test papers & marking schemes (PDF only, 25 MB max).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-papers', 'public-papers', true, 26214400, array['application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public papers read" on storage.objects;
create policy "public papers read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'public-papers');

drop policy if exists "public papers admin insert" on storage.objects;
create policy "public papers admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-papers' and public.is_admin());

drop policy if exists "public papers admin update" on storage.objects;
create policy "public papers admin update" on storage.objects for update to authenticated
  using (bucket_id = 'public-papers' and public.is_admin())
  with check (bucket_id = 'public-papers' and public.is_admin());

drop policy if exists "public papers admin delete" on storage.objects;
create policy "public papers admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-papers' and public.is_admin());

-- Atomic download counter for published papers (callable without login).
create or replace function public.increment_public_paper_download(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.public_papers
     set download_count = download_count + 1
   where id = p_id and is_published;
$$;

grant execute on function public.increment_public_paper_download(uuid) to anon, authenticated, service_role;
