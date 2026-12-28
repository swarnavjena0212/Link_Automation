-- Posting approved posts at their set time. Off until the owner turns the Poster on.

alter table public.settings alter column poster_on set default false;
update public.settings set poster_on = false; -- this switch did nothing before, so nobody has agreed to it yet

-- Why LinkedIn didn't take a post. Cleared when the owner changes or approves it again.
alter table public.queue_items add column problem text check (problem in ('refused', 'limit', 'login'));

-- Never reachable through the API: no role is given access to this schema.
create schema private;
revoke all on schema private from public;

-- Proves a request comes from this database's own clock. Made here, so nobody has to copy it.
create table private.scheduler (
  one    boolean primary key default true check (one),
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.scheduler default values;
alter table private.scheduler enable row level security; -- a second lock: only the owner, postgres, can read it

-- Approved, on time, switched on and connected. A post more than 15 minutes late waits for its owner.
create view private.due_posts as
  select q.id, q.user_id, q.publish_at
  from public.queue_items q
  join public.settings s on s.user_id = q.user_id and s.poster_on
  join public.linkedin_accounts a on a.user_id = q.user_id and a.expires_at > now()
  where q.status = 'ready' and q.sending_at is null
    and q.publish_at <= now() and q.publish_at > now() - interval '15 minutes';

create function private.check_secret(given text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.scheduler where sha256(convert_to(secret, 'UTF8')) = sha256(convert_to(coalesce(given, ''), 'UTF8'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

-- Marks due posts as being sent and hands them over. Each can be claimed only once.
create function public.scheduler_claim(secret text)
returns table (id uuid, user_id uuid, body text, person_id text, token_sealed text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.check_secret(secret);
  return query
    with picked as (
      select q.id from public.queue_items q
      where q.id in (select d.id from private.due_posts d)
      order by q.publish_at limit 5
      for update of q skip locked
    ), claimed as (
      update public.queue_items q set sending_at = now(), problem = null
      from picked p where q.id = p.id and q.sending_at is null and q.status = 'ready'
      returning q.id, q.user_id, q.body
    )
    select c.id, c.user_id, c.body, a.person_id, a.token_sealed
    from claimed c join public.linkedin_accounts a on a.user_id = c.user_id;
end $$;

-- Records what LinkedIn said. No answer from LinkedIn means this isn't called, and the post stays marked.
create function public.scheduler_finish(secret text, item uuid, outcome text, post_url text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  if outcome = 'posted' then
    if post_url is not null then
      insert into public.posts (user_id, url, body, posted_at)
        select q.user_id, post_url, q.body, now() from public.queue_items q where q.id = item and q.sending_at is not null
        on conflict (user_id, url) do nothing;
    end if;
    delete from public.queue_items q where q.id = item and q.sending_at is not null;
  else
    update public.queue_items q set sending_at = null, status = 'review', problem = outcome where q.id = item and q.sending_at is not null;
  end if;
end $$;

revoke execute on function private.check_secret(text) from public;
revoke execute on function public.scheduler_claim(text), public.scheduler_finish(text, uuid, text, text) from public, authenticated;
grant execute on function public.scheduler_claim(text), public.scheduler_finish(text, uuid, text, text) to anon; -- useless without the secret
