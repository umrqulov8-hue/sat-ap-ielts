-- UFQ Features v4 - Wave 4 migration (F36-F46, F48, F50, F54, F61, F69)
-- Idempotent. Run manually in the Supabase SQL Editor.

-- ============================================================================
-- F36, F37, F40. Reading progress, highlights, and reading stats
-- ============================================================================
create table if not exists public.reading_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_key text not null,
  pos jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, book_key)
);
alter table public.reading_progress enable row level security;

drop policy if exists "Users manage own reading progress" on public.reading_progress;
create policy "Users manage own reading progress" on public.reading_progress
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.book_highlights (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  book_key text not null,
  chunk_off int not null default 0,
  start_off int not null default 0,
  end_off int not null default 0,
  quote text not null,
  note text not null default '',
  color text not null default '#F6DDB0',
  created_at timestamptz not null default now()
);
create index if not exists book_highlights_user_book_idx on public.book_highlights (user_id, book_key);
alter table public.book_highlights enable row level security;

drop policy if exists "Users manage own book highlights" on public.book_highlights;
create policy "Users manage own book highlights" on public.book_highlights
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.reading_stats (
  user_id uuid primary key references auth.users(id) on delete cascade,
  minutes_read int not null default 0,
  books_finished int not null default 0,
  words_looked_up int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.reading_stats enable row level security;

drop policy if exists "Users manage own reading stats" on public.reading_stats;
create policy "Users manage own reading stats" on public.reading_stats
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F43. Video checkpoints
-- ============================================================================
create table if not exists public.video_checkpoints (
  id bigint generated always as identity primary key,
  video_id uuid not null,
  at_seconds int not null check (at_seconds >= 0),
  question_id uuid references public.questions(id) on delete set null,
  custom_q jsonb,
  created_at timestamptz not null default now()
);
alter table public.video_checkpoints enable row level security;

drop policy if exists "Signed-in read video checkpoints" on public.video_checkpoints;
create policy "Signed-in read video checkpoints" on public.video_checkpoints
  for select to authenticated
  using (true);

drop policy if exists "Staff write video checkpoints" on public.video_checkpoints;
create policy "Staff write video checkpoints" on public.video_checkpoints
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

-- ============================================================================
-- F44, F45, F48. Universities, deadlines, and guides
-- ============================================================================
create table if not exists public.universities_extra (
  id text primary key,
  name text not null,
  city text not null default '',
  country text not null default '',
  admission_rate numeric,
  sat_rw_25 int,
  sat_rw_75 int,
  sat_math_25 int,
  sat_math_75 int,
  cost int,
  size int,
  website text not null default '',
  created_at timestamptz not null default now()
);
alter table public.universities_extra enable row level security;

drop policy if exists "Public read universities extra" on public.universities_extra;
create policy "Public read universities extra" on public.universities_extra
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins write universities extra" on public.universities_extra;
create policy "Admins write universities extra" on public.universities_extra
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

create table if not exists public.saved_universities (
  user_id uuid not null references auth.users(id) on delete cascade,
  uni_id text not null,
  name text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, uni_id)
);
alter table public.saved_universities enable row level security;

drop policy if exists "Users manage own saved universities" on public.saved_universities;
create policy "Users manage own saved universities" on public.saved_universities
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.university_deadlines (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  uni_id text not null default '',
  uni_name text not null,
  kind text not null check (kind in ('ED', 'EA', 'RD', 'Scholarship')),
  due_date date not null,
  source_url text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.university_deadlines enable row level security;

drop policy if exists "Users manage own university deadlines" on public.university_deadlines;
create policy "Users manage own university deadlines" on public.university_deadlines
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.guides (
  slug text primary key,
  title text not null,
  body text not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.guides enable row level security;

drop policy if exists "Public read guides" on public.guides;
create policy "Public read guides" on public.guides
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins write guides" on public.guides;
create policy "Admins write guides" on public.guides
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

insert into public.guides (slug, title, body) values (
  'financial-aid',
  'Financial Aid Guide (FAFSA & CSS Profile)',
  E'## Overview\nApplying for US financial aid as a domestic or international student centers on two forms and two institutional policies.\n\n## Key Forms\n- **FAFSA** (studentaid.gov): Required for US citizens and eligible non-citizens for federal grants, loans, and work-study.\n- **CSS Profile** (cssprofile.collegeboard.org): Used by ~250 private and selective universities for institutional need-based grants, including for international applicants.\n\n## Need-Blind vs. Need-Aware\n- **Need-blind**: Admissions decisions do not consider your ability to pay.\n- **Need-aware**: Financial need can be a factor in admissions, especially for international students.\n\n## Typical Documents\n- Family tax returns or employer income statements\n- Bank/asset statements\n- Official translated documents if not in English'
) on conflict (slug) do nothing;

-- ============================================================================
-- F50. Web Push subscriptions
-- ============================================================================
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F54. Onboarding tour flag
-- ============================================================================
alter table public.profiles add column if not exists tour_done boolean not null default false;

-- ============================================================================
-- F61. Spam flags
-- ============================================================================
create table if not exists public.spam_flags (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  reason text not null,
  evidence jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'dismissed', 'suspended')),
  created_at timestamptz not null default now()
);
alter table public.spam_flags enable row level security;

drop policy if exists "Admins manage spam flags" on public.spam_flags;
create policy "Admins manage spam flags" on public.spam_flags
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- ============================================================================
-- F69. SEO public sample questions & blog posts
-- ============================================================================
alter table public.questions add column if not exists public_sample boolean not null default false;

create table if not exists public.posts (
  slug text primary key,
  title text not null,
  summary text not null default '',
  body text not null,
  published boolean not null default false,
  author_name text not null default 'Ufq Team',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.posts enable row level security;

drop policy if exists "Public read published posts" on public.posts;
create policy "Public read published posts" on public.posts
  for select to anon, authenticated
  using (
    published = true
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Admins write posts" on public.posts;
create policy "Admins write posts" on public.posts
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));
