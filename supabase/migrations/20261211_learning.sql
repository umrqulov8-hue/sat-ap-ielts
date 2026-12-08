-- Learning Hub: reading articles, each student's vocabulary, and what they have watched or read.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- English lessons file videos under an English domain and skill.
alter table public.videos add column if not exists track text;
alter table public.videos add column if not exists topic_tag text;
alter table public.videos drop constraint if exists videos_track_check;

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  source_name text not null default '',
  source_url text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.articles enable row level security;

drop policy if exists "articles read" on public.articles;
create policy "articles read" on public.articles for select to authenticated
  using (published or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'owner')));

drop policy if exists "articles admin write" on public.articles;
create policy "articles admin write" on public.articles for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'owner')));

create table if not exists public.vocab_words (
  user_id uuid not null references auth.users (id) on delete cascade,
  word text not null check (char_length(word) between 1 and 80),
  translation text not null default '' check (char_length(translation) <= 300),
  definition text not null default '' check (char_length(definition) <= 500),
  example text not null default '' check (char_length(example) <= 600),
  source text not null default '' check (char_length(source) <= 200),
  saved boolean not null default false,
  box smallint not null default 0,
  due_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, word)
);
alter table public.vocab_words enable row level security;

drop policy if exists "vocab own rows" on public.vocab_words;
create policy "vocab own rows" on public.vocab_words for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.learning_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('video', 'article')),
  ref text not null check (char_length(ref) <= 80),
  done_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.learning_progress enable row level security;

drop policy if exists "progress own rows" on public.learning_progress;
create policy "progress own rows" on public.learning_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.articles, public.vocab_words, public.learning_progress to authenticated;
