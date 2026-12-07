-- SAT Reading & Writing and prediction tests (2026-12-09). Idempotent: safe to run more than once.
-- Run in Supabase -> SQL Editor. The site works without it, but English and prediction stay empty.

-- 1. New question fields --------------------------------------------------------
alter table public.questions add column if not exists passage text;
alter table public.questions add column if not exists skill text;
alter table public.questions add column if not exists is_prediction boolean not null default false;
create index if not exists questions_prediction_idx on public.questions (subject_id) where is_prediction;

-- 2. The four Reading & Writing domains ----------------------------------------
insert into public.subjects (slug, title, description, icon, color, order_index, is_active)
select v.slug, v.title, v.description, v.icon, v.color, v.order_index, true
from (values
  ('information-ideas', 'Information and Ideas', 'Central ideas, evidence and inferences.', 'book', '#003049', 7),
  ('craft-structure', 'Craft and Structure', 'Words in context, text structure and cross-text connections.', 'book', '#669BBC', 8),
  ('expression-ideas', 'Expression of Ideas', 'Rhetorical synthesis and transitions.', 'book', '#C1121F', 9),
  ('english-conventions', 'Standard English Conventions', 'Boundaries, form, structure and sense.', 'book', '#780000', 10)
) as v(slug, title, description, icon, color, order_index)
where not exists (select 1 from public.subjects s where s.slug = v.slug);
