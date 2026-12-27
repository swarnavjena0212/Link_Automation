-- The owner's LinkedIn connection, and a guard so a post is never sent twice.

create table public.linkedin_accounts (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  person_id    text not null check (person_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name         text not null check (length(name) <= 200),
  token_sealed text not null check (token_sealed like 'v1.%' and length(token_sealed) <= 8000), -- encrypted by the app, never the raw token
  expires_at   timestamptz not null,
  connected_at timestamptz not null default now()
);
alter table public.linkedin_accounts enable row level security;
create policy "owner only" on public.linkedin_accounts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.linkedin_accounts from anon, authenticated;
grant select, insert, update, delete on public.linkedin_accounts to authenticated;

-- Set just before a post is sent, by whoever gets there first. Still set afterwards means
-- LinkedIn never answered, so a person has to check before it is sent again.
alter table public.queue_items add column sending_at timestamptz;
alter table public.queue_items add constraint only_ready_is_sent check (sending_at is null or status = 'ready');
