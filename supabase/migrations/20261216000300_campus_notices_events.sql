-- Campus home screen: notices and upcoming events posted by admins. Additive only.
create table if not exists public.campus_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  body text check (body is null or char_length(body) <= 2000),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists campus_notices_created_idx on public.campus_notices (created_at desc);

create table if not exists public.campus_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  starts_on date not null,
  location text check (location is null or char_length(location) <= 120),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists campus_events_starts_idx on public.campus_events (starts_on);

-- Signed-in users may read; only the API (as admin) writes.
alter table public.campus_notices enable row level security;
alter table public.campus_events enable row level security;
grant select on public.campus_notices, public.campus_events to authenticated;
drop policy if exists "signed-in users read notices" on public.campus_notices;
create policy "signed-in users read notices" on public.campus_notices for select to authenticated using (true);
drop policy if exists "signed-in users read events" on public.campus_events;
create policy "signed-in users read events" on public.campus_events for select to authenticated using (true);
