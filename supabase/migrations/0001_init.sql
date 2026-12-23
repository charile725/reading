-- 深讀：第一階段資料模型
-- 共通欄位：version 每次更新 +1（樂觀鎖），deleted_at 非空代表在回收區。
-- 還原備份時會設定 app.restoring = on，讓觸發器不要改動時間戳與歷史。

-- ---------- 資料表 ----------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (user_id, name)
);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (btrim(title) <> ''),
  author text not null default '',
  category_id uuid references public.categories (id) on delete set null,
  status text not null default 'reading' check (status in ('unread', 'reading', 'finished', 'paused')),
  cover_url text not null default '',
  last_position text not null default '',
  last_activity_at timestamptz not null default now(),
  pre_reason text not null default '',
  pre_understanding text not null default '',
  pre_questions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz
);

create table public.captures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  content text not null check (btrim(content) <> ''),
  elaboration text not null default '',
  type text check (type in ('excerpt', 'core', 'insight', 'question', 'critique', 'application')),
  chapter text not null default '',
  page text not null default '',
  status text not null default 'inbox' check (status in ('inbox', 'kept', 'archived')),
  merged_into_id uuid references public.captures (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz,
  check (merged_into_id is distinct from id)
);

create table public.reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter text not null default '',
  recall_problem text not null default '',
  recall_ideas text not null default '',
  recall_reasons text not null default '',
  submitted_at timestamptz,
  correction text not null default '',
  deep jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz
);

-- 與書一對一，id 就是書的 id，隨書自動建立
create table public.book_syntheses (
  id uuid primary key references public.books (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sections jsonb not null default '{}', -- { 欄位: 自己寫的文字 }
  refs jsonb not null default '{}',     -- { 欄位: [{ kind, id }] }，只存引用不複製內容
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table public.knowledge_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  content text not null default '',
  type text not null default 'concept' check (type in
    ('concept', 'theory', 'model', 'principle', 'evidence', 'case', 'counterexample', 'question')),
  category_id uuid references public.categories (id) on delete set null,
  depth jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz
);

create table public.card_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null references public.knowledge_cards (id) on delete cascade,
  book_id uuid references public.books (id) on delete set null,
  capture_id uuid references public.captures (id) on delete set null,
  locator text not null default '',
  label text not null default '', -- 書或筆記被永久刪除後，仍以文字保留出處
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  deleted_at timestamptz
);

create table public.revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  snapshot jsonb not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index on public.books (user_id);
create index on public.books (category_id);
create index on public.captures (book_id);
create index on public.captures (user_id) where status = 'inbox';
create index on public.captures (merged_into_id) where merged_into_id is not null;
create index on public.reflections (book_id);
create index on public.reflections (user_id);
create index on public.book_syntheses (user_id);
create index on public.knowledge_cards (user_id);
create index on public.knowledge_cards (category_id);
create index on public.card_sources (user_id);
create index on public.card_sources (card_id);
create index on public.card_sources (book_id);
create index on public.card_sources (capture_id);
create unique index card_sources_once on public.card_sources (card_id, capture_id)
  where capture_id is not null and deleted_at is null;
create index on public.revisions (entity_id, created_at desc);
create index on public.revisions (user_id);

-- ---------- 觸發器 ----------

create function public.is_restoring() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.restoring', true), '') = 'on'
$$;

create function public.tg_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_restoring() then return new; end if;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

-- 參數是要追蹤的欄位。連續編輯時最多每 10 分鐘留一個版本；筆記的第一次修改一定保留原文。
create function public.tg_revision() returns trigger
language plpgsql set search_path = '' as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  snap jsonb := '{}';
  changed boolean := false;
  has_content boolean := false;
  col text;
  last_at timestamptz;
begin
  if public.is_restoring() then return null; end if;
  foreach col in array tg_argv loop
    snap := snap || jsonb_build_object(col, o -> col);
    if (o -> col) is distinct from (n -> col) then changed := true; end if;
    if (o -> col) not in ('null'::jsonb, '""'::jsonb, '{}'::jsonb) then has_content := true; end if;
  end loop;
  if not changed or not has_content then return null; end if;

  select max(r.created_at) into last_at from public.revisions r
    where r.entity_id = old.id and r.entity_type = tg_table_name;
  if last_at is null and tg_table_name <> 'captures' then last_at := old.created_at; end if;
  if last_at > now() - interval '10 minutes' then return null; end if;

  insert into public.revisions (user_id, entity_type, entity_id, snapshot)
    values (old.user_id, tg_table_name, old.id, snap);
  return null;
end $$;

create function public.tg_book_created() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.is_restoring() then
    insert into public.book_syntheses (id, user_id) values (new.id, new.user_id) on conflict do nothing;
  end if;
  return null;
end $$;

-- 永久刪除前，把出處寫成文字留在知識卡來源上，並清掉該筆的歷史
create function public.tg_purge() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_restoring() then return old; end if;
  if tg_table_name in ('books', 'captures') then
    update public.card_sources s
      set label = concat_ws(' · ',
        '《' || b.title || '》' || b.author,
        nullif(coalesce(nullif(s.locator, ''), c.chapter), ''),
        'p.' || nullif(c.page, ''))
      from public.books b, public.card_sources s2 left join public.captures c on c.id = s2.capture_id
      where s2.id = s.id and b.id = s.book_id and s.label = ''
        and case tg_table_name when 'books' then s.book_id = old.id else s.capture_id = old.id end;
  end if;
  delete from public.revisions r where r.entity_id = old.id;
  return old;
end $$;

do $$
declare t text;
begin
  foreach t in array array['categories', 'books', 'captures', 'reflections', 'book_syntheses', 'knowledge_cards', 'card_sources'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.tg_touch()', t);
  end loop;
  foreach t in array array['books', 'captures', 'reflections', 'knowledge_cards'] loop
    execute format('create trigger purge before delete on public.%I for each row execute function public.tg_purge()', t);
  end loop;
  foreach t in array array['categories', 'books', 'captures', 'reflections', 'book_syntheses', 'knowledge_cards', 'card_sources', 'revisions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_only on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

create trigger book_created after insert on public.books
  for each row execute function public.tg_book_created();
create trigger revision after update on public.books
  for each row execute function public.tg_revision('title', 'pre_reason', 'pre_understanding', 'pre_questions');
create trigger revision after update on public.captures
  for each row execute function public.tg_revision('content', 'elaboration');
create trigger revision after update on public.reflections
  for each row execute function public.tg_revision('recall_problem', 'recall_ideas', 'recall_reasons', 'correction', 'deep');
create trigger revision after update on public.book_syntheses
  for each row execute function public.tg_revision('sections', 'refs');
create trigger revision after update on public.knowledge_cards
  for each row execute function public.tg_revision('name', 'content', 'type', 'depth');

-- ---------- 搜尋 ----------

-- 以空白分隔多個關鍵字，須全部出現。用子字串比對，因為內建全文檢索不會切中文。
create function public.search_all(
  q text, kinds text[] default null, cat uuid default null, max_rows integer default 60
) returns table (
  kind text, id uuid, book_id uuid, title text, subtype text, snippet text, updated_at timestamptz
)
language sql stable set search_path = '' as $$
  with terms as (
    select array_agg('%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%') as pats,
           (array_agg(lower(t) order by ord))[1] as head
    from regexp_split_to_table(btrim(q), '\s+') with ordinality as x (t, ord)
    where t <> ''
  ),
  live_books as (select * from public.books b where b.deleted_at is null),
  docs as (
    select 'book' as kind, b.id, b.id as book_id, b.title, b.status as subtype, b.category_id,
           concat_ws(E'\n', b.author, nullif(b.pre_reason, ''), nullif(b.pre_understanding, ''), nullif(b.pre_questions, '')) as body,
           b.updated_at, 0 as ord
      from live_books b
    union all
    select 'card', k.id, null, k.name, k.type, k.category_id,
           concat_ws(E'\n', k.content, (select string_agg(value, E'\n') from jsonb_each_text(k.depth))),
           k.updated_at, 1
      from public.knowledge_cards k where k.deleted_at is null
    union all
    select 'synthesis', s.id, s.id, b.title, null, b.category_id,
           (select string_agg(value, E'\n') from jsonb_each_text(s.sections)), s.updated_at, 2
      from public.book_syntheses s join live_books b on b.id = s.id where s.sections <> '{}'
    union all
    select 'reflection', r.id, r.book_id, r.chapter, null, b.category_id,
           concat_ws(E'\n', r.recall_problem, r.recall_ideas, r.recall_reasons, r.correction,
             (select string_agg(value, E'\n') from jsonb_each_text(r.deep))), r.updated_at, 3
      from public.reflections r join live_books b on b.id = r.book_id where r.deleted_at is null
    union all
    select 'capture', c.id, c.book_id, concat_ws(' · ', nullif(c.chapter, ''), 'p.' || nullif(c.page, '')), c.type, b.category_id,
           concat_ws(E'\n', c.content, nullif(c.elaboration, '')), c.updated_at, 4
      from public.captures c join live_books b on b.id = c.book_id where c.deleted_at is null
  )
  select d.kind, d.id, d.book_id, d.title, d.subtype,
         substr(d.body, greatest(1, strpos(lower(d.body), t.head) - 30), 140),
         d.updated_at
    from docs d cross join terms t
    where concat_ws(E'\n', d.title, d.body) ilike all (t.pats)
      and (kinds is null or d.kind = any (kinds))
      and (cat is null or d.category_id = cat)
    order by (strpos(lower(d.title), t.head) = 0), d.ord, d.updated_at desc
    limit least(max_rows, 200)
$$;

-- ---------- 備份與還原 ----------

create function public.export_backup() returns jsonb
language plpgsql stable set search_path = '' set statement_timeout = '120s' as $$
declare
  t text;
  rows jsonb;
  tables jsonb := '{}';
begin
  if auth.uid() is null then raise exception '尚未登入'; end if;
  foreach t in array array['categories', 'books', 'book_syntheses', 'captures', 'reflections', 'knowledge_cards', 'card_sources', 'revisions'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''user_id'' order by x.created_at, x.id), ''[]'') from public.%I x where x.user_id = $1', t)
      into rows using auth.uid();
    tables := tables || jsonb_build_object(t, rows);
  end loop;
  return jsonb_build_object('format', 'deep-reading-backup', 'schema', 1, 'exported_at', now(), 'tables', tables);
end $$;

-- mode = 'merge'：只補回目前沒有的資料，不動現有內容
-- mode = 'replace'：清空後完整回到備份當時的狀態
-- 整個過程在同一筆交易內，任何一步失敗都不會留下半套資料
create function public.restore_backup(payload jsonb, mode text default 'merge') returns jsonb
language plpgsql set search_path = '' set statement_timeout = '120s' as $$
declare
  uid uuid := auth.uid();
  t text;
  n integer;
  counts jsonb := '{}';
  src jsonb := payload -> 'tables';
  names text[] := array['categories', 'books', 'book_syntheses', 'captures', 'reflections', 'knowledge_cards', 'card_sources', 'revisions'];
begin
  if uid is null then raise exception '尚未登入'; end if;
  if payload ->> 'format' is distinct from 'deep-reading-backup' or src is null then
    raise exception '這不是深讀的備份檔';
  end if;
  if (payload ->> 'schema')::integer > 1 then raise exception '備份檔的版本比目前的程式新'; end if;
  if mode not in ('merge', 'replace') then raise exception '未知的還原模式'; end if;

  perform set_config('app.restoring', 'on', true);

  if mode = 'replace' then
    foreach t in array array['revisions', 'card_sources', 'knowledge_cards', 'reflections', 'captures', 'book_syntheses', 'books', 'categories'] loop
      execute format('delete from public.%I where user_id = $1', t) using uid;
    end loop;
  end if;

  foreach t in array names loop
    -- 同名分類可能已經用別的 id 存在，把備份裡的分類對應過去
    execute format($q$
      insert into public.%1$I
      select (jsonb_populate_record(null::public.%1$I, r || jsonb_build_object('user_id', $2) ||
        case when r ? 'category_id' and jsonb_typeof(r -> 'category_id') = 'string' then
          jsonb_build_object('category_id', coalesce(
            (select c.id from public.categories c where c.id = (r ->> 'category_id')::uuid),
            (select c.id from public.categories c
               join jsonb_array_elements($1 -> 'categories') ic on ic ->> 'name' = c.name
              where ic ->> 'id' = r ->> 'category_id' and c.user_id = $2)))
        else '{}'::jsonb end)).*
      from jsonb_array_elements(coalesce($1 -> %1$L, '[]')) r
      on conflict do nothing $q$, t) using src, uid;
    get diagnostics n = row_count;
    counts := counts || jsonb_build_object(t, n);
  end loop;

  insert into public.book_syntheses (id, user_id)
    select b.id, uid from public.books b where b.user_id = uid on conflict do nothing;

  perform set_config('app.restoring', 'off', true);
  return counts;
end $$;

-- ---------- 函式權限 ----------

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_restoring() to authenticated;
grant execute on function public.search_all(text, text[], uuid, integer) to authenticated;
grant execute on function public.export_backup() to authenticated;
grant execute on function public.restore_backup(jsonb, text) to authenticated;
