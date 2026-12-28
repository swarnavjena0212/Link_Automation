-- Posts from the owner's Google Sheet. Remembers what each row said last time, so changes can be told
-- apart from edits made in the dashboard, and a posted or deleted row doesn't come back.

create table public.sheet_rows (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key        text not null check (length(key) between 1 and 500), -- topic and expert, because row numbers move
  sheet      text not null check (length(sheet) <= 200),
  row_number integer not null check (row_number > 0),
  item_id    uuid not null, -- no foreign key on purpose: the row must outlive its post, and undoing a delete reuses the id
  topic      text not null check (length(topic) <= 300),
  expert     text not null check (length(expert) <= 100),
  body       text not null check (length(body) <= 3000),
  wall       text check (length(wall) <= 20), -- the date and time as written, so travelling doesn't look like a change
  publish_at timestamptz,
  primary key (user_id, key)
);
alter table public.sheet_rows enable row level security;
create policy "owner only" on public.sheet_rows for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.sheet_rows from anon, authenticated;
grant select, insert, update, delete on public.sheet_rows to authenticated;

-- Brings the plan up to date with the sheet, all or nothing. Runs as the signed-in person, so the privacy
-- rules apply. Never approves anything: new or changed posts wait for the owner's OK.
create function public.sync_sheet(sheet_id text, items jsonb)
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
      wall text, "at" timestamptz, past boolean, keep_body boolean, keep_at boolean) order by x."row"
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
      insert into public.queue_items (sheet_row, topic, expert, body, publish_at, status)
        values (r."row", r.topic, r.expert, r.body, r."at",
          case when r."at" is not null and btrim(r.body) <> '' then 'review' else 'draft' end::public.post_status)
        returning * into q;
      insert into public.sheet_rows (key, sheet, row_number, item_id, topic, expert, body, wall, publish_at)
        values (r.key, sheet_id, r."row", q.id, r.topic, r.expert, r.body, r.wall, r."at");
      n_added := n_added + 1;
      continue;
    end if;

    if r.keep_body then r.body := s.body; end if;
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
      if q.body <> was.body or q.publish_at is distinct from was.publish_at then
        q.problem := null;
        q.status := case when q.publish_at is not null and btrim(q.body) <> '' then 'review' else 'draft' end;
      end if;
      if (q.topic, q.expert, q.body, q.publish_at) is distinct from (was.topic, was.expert, was.body, was.publish_at) then n_changed := n_changed + 1; end if;
      if q is distinct from was or q.sheet_row is distinct from r."row" then
        update public.queue_items i set topic = q.topic, expert = q.expert, body = q.body, publish_at = q.publish_at,
          status = q.status, problem = q.problem, sheet_row = r."row" where i.id = q.id;
      end if;
    end if;
    update public.sheet_rows t set key = r.key, sheet = sheet_id, row_number = r."row", topic = r.topic, expert = r.expert,
      body = r.body, wall = r.wall, publish_at = r."at" where t.user_id = me and t.key = s.key;
  end loop;
  return query select n_added, n_changed, n_past;
end $$;
revoke execute on function public.sync_sheet(text, jsonb) from public, anon;
grant execute on function public.sync_sheet(text, jsonb) to authenticated;
