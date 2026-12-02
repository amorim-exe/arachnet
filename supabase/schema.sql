-- Arachnet: saved / shared projects.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create table if not exists public.projects (
  id          text primary key check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  name        text not null check (char_length(name) between 1 and 200),
  graph_data  jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Row Level Security on, with no policies: the public (publishable/anon) key
-- cannot read or write this table at all. Only the Arachnet server, using the
-- secret key, can. Nobody can list other people's projects from the browser.
alter table public.projects enable row level security;
