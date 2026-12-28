-- Photos with a post: a PDF in the owner's Google Drive, kept as its id. Run this before deploying the code.
begin;
alter table public.queue_items add column file text not null default '' check (file ~ '^([A-Za-z0-9_-]{20,100})?$');
alter table public.sheet_rows add column file text not null default '' check (file ~ '^([A-Za-z0-9_-]{20,100})?$');

-- 'file': the photos couldn't be sent, so nothing was published.
alter table public.queue_items drop constraint queue_items_problem_check;
alter table public.queue_items add constraint queue_items_problem_check check (problem in ('refused', 'limit', 'login', 'file'));

-- The clock now hands over the photos and the title shown on them. A new answer shape means making it again.
drop function public.scheduler_claim(text);
create function public.scheduler_claim(secret text)
returns table (id uuid, user_id uuid, topic text, body text, file text, person_id text, token_sealed text)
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
      returning q.id, q.user_id, q.topic, q.body, q.file
    )
    select c.id, c.user_id, c.topic, c.body, c.file, a.person_id, a.token_sealed
    from claimed c join public.linkedin_accounts a on a.user_id = c.user_id;
end $$;
revoke execute on function public.scheduler_claim(text) from public, authenticated;
grant execute on function public.scheduler_claim(text) to anon; -- useless without the secret

-- The same as before, plus the photos. Changing them needs approval again, like changing the text.
create or replace function public.sync_sheet(sheet_id text, items jsonb)
returns table (added integer, changed integer, past integer)
language plpgsql security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  n_added integer := 0; n_changed integer := 0; n_past integer := 0;
  r record; s public.sheet_rows; q public.queue_items; was public.queue_items;
begin
  if me is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then raise exception 'too many rows' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sheet:' || me::text, 0)); -- two open tabs take turns

  for r in
    select * from jsonb_to_recordset(items) as x(key text, "row" integer, topic text, expert text, body text,
      wall text, "at" timestamptz, file text, past boolean, keep_body boolean, keep_at boolean, keep_file boolean) order by x."row"
  loop
    select t.* into s from public.sheet_rows t where t.user_id = me and t.key = r.key;
    if not found then
      -- The same line with a reworded topic or expert is the same post, if its text agrees and it's still in the plan.
      select t.* into s from public.sheet_rows t join public.queue_items i on i.id = t.item_id and i.user_id = me
        where t.user_id = me and t.sheet = sheet_id and t.row_number = r."row"
          and (lower(t.topic) = lower(r.topic) or (t.body = r.body and i.body = t.body))
          and not exists (select 1 from jsonb_to_recordset(items) as k(key text) where k.key = t.key);
    end if;

    if not found then
      if r.past then n_past := n_past + 1; continue; end if;
      insert into public.queue_items (sheet_row, topic, expert, body, publish_at, file, status)
        values (r."row", r.topic, r.expert, r.body, r."at", coalesce(r.file, ''),
          case when r."at" is not null and btrim(r.body) <> '' then 'review' else 'draft' end::public.post_status)
        returning * into q;
      insert into public.sheet_rows (key, sheet, row_number, item_id, topic, expert, body, wall, publish_at, file)
        values (r.key, sheet_id, r."row", q.id, r.topic, r.expert, r.body, r.wall, r."at", coalesce(r.file, ''));
      n_added := n_added + 1;
      continue;
    end if;

    if r.keep_body then r.body := s.body; end if;
    if r.keep_file or r.file is null then r.file := s.file; end if;
    if r.keep_at or r.wall is not distinct from s.wall then r.wall := s.wall; r."at" := s.publish_at; end if;

    select i.* into q from public.queue_items i where i.id = s.item_id and i.user_id = me for update;
    if found then
      if q.sending_at is not null then continue; end if; -- on its way to LinkedIn: look again next time
      was := q;
      -- Take a cell only when the sheet changed it and the owner hasn't changed it here.
      if r.topic <> s.topic and q.topic = s.topic then q.topic := r.topic; end if;
      if r.expert <> s.expert and q.expert = s.expert then q.expert := r.expert; end if;
      if r.body <> s.body and q.body = s.body then q.body := r.body; end if;
      if r."at" is distinct from s.publish_at and q.publish_at is not distinct from s.publish_at then q.publish_at := r."at"; end if;
      if r.file <> s.file and q.file = s.file then q.file := r.file; end if;
      if q.body <> was.body or q.file <> was.file or q.publish_at is distinct from was.publish_at then
        q.problem := null;
        q.status := case when q.publish_at is not null and btrim(q.body) <> '' then 'review' else 'draft' end;
      end if;
      if (q.topic, q.expert, q.body, q.publish_at, q.file) is distinct from (was.topic, was.expert, was.body, was.publish_at, was.file) then n_changed := n_changed + 1; end if;
      if q is distinct from was or q.sheet_row is distinct from r."row" then
        update public.queue_items i set topic = q.topic, expert = q.expert, body = q.body, publish_at = q.publish_at, file = q.file,
          status = q.status, problem = q.problem, sheet_row = r."row" where i.id = q.id;
      end if;
    end if;
    update public.sheet_rows t set key = r.key, sheet = sheet_id, row_number = r."row", topic = r.topic, expert = r.expert,
      body = r.body, wall = r.wall, publish_at = r."at", file = r.file where t.user_id = me and t.key = s.key;
  end loop;
  return query select n_added, n_changed, n_past;
end $$;
commit;
