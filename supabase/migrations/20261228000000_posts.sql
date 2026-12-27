-- Posts already on LinkedIn, brought in from the owner's own data download.

create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url        text not null check (url ~ '^https://([a-z0-9-]+\.)*linkedin\.com/' and length(url) <= 500),
  body       text not null default '' check (length(body) <= 4000), -- empty: a repost with no words added
  posted_at  timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, url)                                             -- importing twice never doubles a post
);
create index posts_owner_time on public.posts (user_id, posted_at desc);

alter table public.posts enable row level security;
create policy "owner only" on public.posts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.posts from anon, authenticated;
grant select, insert, update, delete on public.posts to authenticated;
