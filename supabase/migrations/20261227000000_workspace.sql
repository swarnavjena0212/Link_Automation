-- Sundial: the owner's queue, research websites and settings.
-- Every row belongs to one signed-in person, and Postgres itself refuses everyone else.

create type public.post_status as enum ('draft', 'review', 'ready');

create table public.queue_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sheet_row   integer check (sheet_row > 0),              -- null: not from the Google Sheet
  topic       text not null check (length(btrim(topic)) between 1 and 300),
  body        text not null default '' check (length(body) <= 3000), -- LinkedIn's own limit
  expert      text not null default '' check (length(expert) <= 100),
  publish_at  timestamptz,                                -- null: no time chosen yet
  status      public.post_status not null default 'draft',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- The poster only ever publishes "ready" posts, so those must be complete.
  constraint ready_is_complete check (status <> 'ready' or (publish_at is not null and btrim(body) <> ''))
);
create index queue_items_owner_time on public.queue_items (user_id, publish_at);

create table public.sources (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  host            text not null check (host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' and length(host) <= 253),
  enabled         boolean not null default true,
  last_checked_at timestamptz,                            -- null: never read yet
  created_at      timestamptz not null default now(),
  unique (user_id, host)
);

create table public.settings (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sheet_url  text check (sheet_url like 'https://docs.google.com/spreadsheets/d/%' and length(sheet_url) <= 500),
  poster_on  boolean not null default true,
  timer_on   boolean not null default true,
  scout_on   boolean not null default true,
  matcher_on boolean not null default true,
  updated_at timestamptz not null default now()
);

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger touch before update on public.queue_items for each row execute function public.touch_updated_at();
create trigger touch before update on public.settings    for each row execute function public.touch_updated_at();

-- Closed by default, then opened only for the owner of each row.
alter table public.queue_items enable row level security;
alter table public.sources     enable row level security;
alter table public.settings    enable row level security;

create policy "owner only" on public.queue_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner only" on public.sources for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner only" on public.settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.queue_items, public.sources, public.settings from anon, authenticated;
grant select, insert, update, delete on public.queue_items, public.sources, public.settings to authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
