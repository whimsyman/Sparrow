-- ============================================================================
-- ARCHON // SPARROW — Phase 2: document system
--   * document types, regions, tags, collections (ARCHON / PUBLIC_RECORD)
--   * clearance-dependent inline redaction, enforced in the database
--   * revision history on every edit
--   * full-text search with paging and filters
--   * issued orders: burn notices, reassignments, commendations, cables
--   * access denials recorded in the audit log
--
-- Redaction markup inside a document body:
--   [[R|text]]            visible to Archons only
--   [[R:handler|text]]    visible to Handlers and Archons
-- Readers below that tier receive [[X]] in its place. The raw body column is
-- not selectable by clients; bodies come only through read_document().
-- ============================================================================

create type public.doc_type as enum (
  'CHARTER', 'STANDING_ORDER', 'PROCEDURE', 'MINUTES', 'MEMO', 'CABLE', 'FIELD_REPORT',
  'INTERCEPT', 'ASSESSMENT', 'POST_MORTEM', 'BUDGET', 'BURN_NOTICE', 'REASSIGNMENT',
  'COMMENDATION', 'PUBLIC_RECORD'
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public.strip_redactions(p_body text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(p_body, ''), '\[\[R(:[a-z]+)?\|[^\]]*\]\]', ' ', 'g')
$$;

create function public.redact(p_body text, p_tier public.tier) returns text
language plpgsql immutable set search_path = '' as $$
declare
  r int := coalesce(public.tier_rank(p_tier), 0);
  b text := coalesce(p_body, '');
begin
  if r < 3 then
    b := regexp_replace(b, '\[\[R(:archon)?\|[^\]]*\]\]', '[[X]]', 'g');
  end if;
  if r < 2 then
    b := regexp_replace(b, '\[\[R:handler\|[^\]]*\]\]', '[[X]]', 'g');
  end if;
  return b;
end $$;

/** Plain text for listings: visible spans unwrapped, hidden spans as blocks. */
create function public.plain_redacted(p_body text, p_tier public.tier) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
           regexp_replace(public.redact(p_body, p_tier), '\[\[R(:[a-z]+)?\|([^\]]*)\]\]', '\2', 'g'),
           '\[\[X\]\]', '█████', 'g')
$$;

create function public.doc_prefix(t public.doc_type) returns text
language sql immutable set search_path = '' as $$
  select case t
    when 'CHARTER' then 'CHR' when 'STANDING_ORDER' then 'SO' when 'PROCEDURE' then 'PRC'
    when 'MINUTES' then 'MIN' when 'MEMO' then 'MEM' when 'CABLE' then 'CBL'
    when 'FIELD_REPORT' then 'FLD' when 'INTERCEPT' then 'INT' when 'ASSESSMENT' then 'ASM'
    when 'POST_MORTEM' then 'PM' when 'BUDGET' then 'BUD' when 'BURN_NOTICE' then 'BRN'
    when 'REASSIGNMENT' then 'RSN' when 'COMMENDATION' then 'CMD' when 'PUBLIC_RECORD' then 'PUB'
  end
$$;

create function public.my_designation() returns text
language sql stable security definer set search_path = '' as $$
  select designation from public.operatives where id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Document columns
-- ---------------------------------------------------------------------------
alter table public.archive_documents
  add column doc_type          public.doc_type not null default 'MEMO',
  add column region            text,
  add column tags              text[] not null default '{}',
  add column collection        text not null default 'ARCHON' check (collection in ('ARCHON', 'PUBLIC_RECORD')),
  add column source            text,
  add column about_designation text,
  add column author_id         uuid default auth.uid() references public.operatives (id) on delete set null,
  add column edited_by         text,
  add column revision          int not null default 1,
  add column updated_at        timestamptz not null default now(),
  add column search            tsvector generated always as (
    setweight(to_tsvector('english', coalesce(control_no, '') || ' ' || coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', public.strip_redactions(body)), 'B')
  ) stored;

create index archive_search_idx     on public.archive_documents using gin (search);
create index archive_type_idx       on public.archive_documents (doc_type);
create index archive_created_idx    on public.archive_documents (created_at desc);
create index archive_collection_idx on public.archive_documents (collection);

-- Classify the founding records.
update public.archive_documents set doc_type = 'CHARTER',        region = 'GLOBAL' where control_no = 'ARC-DOC-0001';
update public.archive_documents set doc_type = 'STANDING_ORDER', region = 'GLOBAL' where control_no = 'ARC-DOC-0007';
update public.archive_documents set doc_type = 'PROCEDURE',      region = 'GLOBAL' where control_no in ('ARC-DOC-0012', 'ARC-DOC-0019', 'ARC-DOC-0031');
update public.archive_documents set doc_type = 'MINUTES',        region = 'GLOBAL' where control_no = 'ARC-DOC-1947-0003';
update public.archive_documents set edited_by = 'SYSTEM' where edited_by is null;

-- Bodies are read only through read_document(), which applies redaction.
revoke select on public.archive_documents from authenticated;
grant select (id, control_no, title, min_tier, created_at, doc_type, region, tags, collection, source,
              about_designation, author_id, edited_by, revision, updated_at)
  on public.archive_documents to authenticated;

-- Public records are reference material, never Archon-only fiction; keep them readable by all tiers.
alter table public.archive_documents add constraint public_record_open
  check (collection <> 'PUBLIC_RECORD' or min_tier = 'sparrow');

-- ---------------------------------------------------------------------------
-- Control numbers and revision history
-- ---------------------------------------------------------------------------
create table public.document_revisions (
  id          bigint generated always as identity primary key,
  document_id uuid not null references public.archive_documents (id) on delete cascade,
  revision    int not null,
  title       text not null,
  body        text not null,
  min_tier    public.tier not null,
  doc_type    public.doc_type not null,
  region      text,
  edited_by   text,
  written_at  timestamptz,
  superseded_at timestamptz not null default now(),
  unique (document_id, revision)
);

alter table public.document_revisions enable row level security;
revoke all on public.document_revisions from anon;
revoke insert, update, delete on public.document_revisions from authenticated;
create policy revisions_archon_read on public.document_revisions for select to authenticated
  using (public.cleared() and public.current_tier() = 'archon');

create function public.archive_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.control_no is null or new.control_no = '' then
      new.control_no := public.doc_prefix(new.doc_type) || '-' ||
        to_char(coalesce(new.created_at, now()) at time zone 'utc', 'YYYY') || '-' ||
        upper(substr(md5(gen_random_uuid()::text), 1, 5));
    end if;
    new.edited_by := coalesce(public.my_designation(), new.edited_by, 'SYSTEM');
    new.updated_at := now();
    return new;
  end if;

  if new.control_no <> old.control_no or new.collection <> old.collection then
    raise exception 'CONTROL NUMBER AND COLLECTION ARE PERMANENT' using errcode = '42501';
  end if;

  if new.title is distinct from old.title or new.body is distinct from old.body
     or new.min_tier is distinct from old.min_tier or new.doc_type is distinct from old.doc_type
     or new.region is distinct from old.region then
    insert into public.document_revisions (document_id, revision, title, body, min_tier, doc_type, region, edited_by, written_at)
    values (old.id, old.revision, old.title, old.body, old.min_tier, old.doc_type, old.region, old.edited_by, old.updated_at);
    new.revision := old.revision + 1;
    new.updated_at := now();
    new.edited_by := coalesce(public.my_designation(), 'SYSTEM');
  end if;
  return new;
end $$;

create trigger archive_before_write before insert or update on public.archive_documents
  for each row execute function public.archive_before_write();

-- ---------------------------------------------------------------------------
-- Reading and searching
-- ---------------------------------------------------------------------------
create function public.read_document(p_id uuid default null, p_control text default null)
returns table (id uuid, control_no text, title text, body text, min_tier public.tier, created_at timestamptz,
               doc_type public.doc_type, region text, tags text[], collection text, source text,
               about_designation text, edited_by text, revision int, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tier := public.current_tier();
begin
  if not public.cleared() then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  return query
    select d.id, d.control_no, d.title, public.redact(d.body, t), d.min_tier, d.created_at, d.doc_type, d.region,
           d.tags, d.collection, d.source, d.about_designation, d.edited_by, d.revision, d.updated_at
    from public.archive_documents d
    where (d.id = p_id or d.control_no = upper(p_control))
      and public.tier_rank(t) >= public.tier_rank(d.min_tier);
end $$;

create function public.search_documents(
  p_query      text default null,
  p_types      public.doc_type[] default null,
  p_collection text default 'ARCHON',
  p_tier       public.tier default null,
  p_year_from  int default null,
  p_year_to    int default null,
  p_region     text default null,
  p_limit      int default 50,
  p_offset     int default 0
)
returns table (id uuid, control_no text, title text, doc_type public.doc_type, region text, min_tier public.tier,
               created_at timestamptz, collection text, revision int, snippet text, rank real, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tier := public.current_tier();
  q tsquery := case when nullif(trim(coalesce(p_query, '')), '') is null then null
                    else websearch_to_tsquery('english', p_query) end;
begin
  if not public.cleared() then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  return query
    select d.id, d.control_no, d.title, d.doc_type, d.region, d.min_tier, d.created_at, d.collection, d.revision,
           case when q is null then left(regexp_replace(public.plain_redacted(d.body, t), '\s+', ' ', 'g'), 220)
                else ts_headline('english', public.plain_redacted(d.body, t), q,
                                 'MaxWords=32, MinWords=14, MaxFragments=2, FragmentDelimiter=" … ", StartSel=«, StopSel=»')
           end,
           case when q is null then 0::real else ts_rank(d.search, q) end,
           count(*) over ()
    from public.archive_documents d
    where public.tier_rank(t) >= public.tier_rank(d.min_tier)
      and (p_collection is null or d.collection = p_collection)
      and (q is null or d.search @@ q)
      and (p_types is null or d.doc_type = any (p_types))
      and (p_tier is null or d.min_tier = p_tier)
      and (p_year_from is null or extract(year from d.created_at at time zone 'utc') >= p_year_from)
      and (p_year_to is null or extract(year from d.created_at at time zone 'utc') <= p_year_to)
      and (p_region is null or d.region = upper(p_region))
    order by case when q is null then 0 else ts_rank(d.search, q) end desc, d.created_at desc, d.control_no
    limit greatest(1, least(coalesce(p_limit, 50), 200)) offset greatest(0, coalesce(p_offset, 0));
end $$;

-- ---------------------------------------------------------------------------
-- Issued orders. Each files a document and applies its effect atomically.
-- ---------------------------------------------------------------------------
create function public.issue_order(
  p_kind        public.doc_type,
  p_target      text,
  p_title       text,
  p_body        text,
  p_min_tier    public.tier default 'handler',
  p_new_handler text default null
)
returns table (id uuid, control_no text)
language plpgsql security definer set search_path = '' as $$
declare
  me     public.operatives;
  target public.operatives;
  nh     public.operatives;
  doc    public.archive_documents;
begin
  select * into me from public.operatives o where o.id = auth.uid() and o.status <> 'EXPUNGED';
  if me.id is null or not public.is_aal2() or me.tier <> 'archon' then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  if p_kind not in ('BURN_NOTICE', 'REASSIGNMENT', 'COMMENDATION', 'CABLE') then
    raise exception 'NOT AN ISSUABLE ORDER: %', p_kind using errcode = '22023';
  end if;
  if char_length(coalesce(trim(p_title), '')) = 0 or char_length(coalesce(trim(p_body), '')) = 0 then
    raise exception 'AN ORDER NEEDS A TITLE AND A BODY' using errcode = '22023';
  end if;

  if p_target is not null and trim(p_target) <> '' then
    select * into target from public.operatives o where o.designation = upper(trim(p_target));
    if target.id is null then
      raise exception 'NO SUCH OPERATIVE: %', p_target using errcode = 'P0002';
    end if;
    if target.status = 'EXPUNGED' then
      raise exception '% DOES NOT EXIST', target.designation using errcode = '22023';
    end if;
  elsif p_kind <> 'CABLE' then
    raise exception 'THIS ORDER NEEDS A TARGET DESIGNATION' using errcode = '22023';
  end if;

  if p_kind = 'BURN_NOTICE' then
    if target.tier = 'archon' or target.id = me.id then
      raise exception 'ARCHONS ARE NOT BURNED BY NOTICE' using errcode = '42501';
    end if;
    update public.operatives o set status = 'COMPROMISED' where o.id = target.id;
  elsif p_kind = 'REASSIGNMENT' then
    if target.tier <> 'sparrow' then
      raise exception 'ONLY SPARROWS ARE REASSIGNED' using errcode = '22023';
    end if;
    select * into nh from public.operatives o where o.designation = upper(trim(coalesce(p_new_handler, '')));
    if nh.id is null or nh.tier <> 'handler' or nh.status <> 'ACTIVE' then
      raise exception 'NEW HANDLER MUST BE AN ACTIVE HANDLER' using errcode = '22023';
    end if;
    update public.operatives o set handler_id = nh.id where o.id = target.id;
    insert into public.transmissions (sender_id, recipient_id, sender_designation, recipient_designation, subject, body)
    values (me.id, target.id, me.designation, target.designation, 'Reassignment', 'You now report to ' || nh.designation || '. ' || p_body),
           (me.id, nh.id, me.designation, nh.designation, 'Reassignment: ' || target.designation,
            target.designation || ' now reports to you. ' || p_body);
  elsif p_kind = 'COMMENDATION' then
    insert into public.transmissions (sender_id, recipient_id, sender_designation, recipient_designation, subject, body)
    values (me.id, target.id, me.designation, target.designation, 'Commendation: ' || p_title, p_body);
  elsif p_kind = 'CABLE' and target.id is not null then
    insert into public.transmissions (sender_id, recipient_id, sender_designation, recipient_designation, subject, body)
    values (me.id, target.id, me.designation, target.designation, p_title, p_body);
  end if;

  insert into public.archive_documents (control_no, title, body, min_tier, doc_type, region, about_designation)
  values (null, p_title, p_body, coalesce(p_min_tier, 'handler'), p_kind, 'GLOBAL', target.designation)
  returning * into doc;

  return query select doc.id, doc.control_no;
end $$;

-- ---------------------------------------------------------------------------
-- Session events now include access denials (with the command that was refused).
-- ---------------------------------------------------------------------------
drop function public.record_access(text);

create function public.record_access(p_action text, p_detail jsonb default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  det jsonb := jsonb_build_object('aal', auth.jwt() ->> 'aal');
begin
  if auth.uid() is null or p_action not in
     ('SESSION_GRANTED', 'SESSION_SEALED', 'TERMINAL_LOCKED', 'TERMINAL_UNLOCKED', 'CIPHER_ENROLLED', 'ACCESS_DENIED') then
    raise exception 'REJECTED' using errcode = '42501';
  end if;
  if p_action = 'ACCESS_DENIED' and p_detail ? 'command' then
    det := det || jsonb_build_object('command', left(p_detail ->> 'command', 60));
  end if;
  select designation into who from public.operatives where id = auth.uid();
  insert into public.audit_log (actor_id, actor_designation, action, entity, detail)
  values (auth.uid(), coalesce(who, 'UNKNOWN'), p_action, 'session', det);
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function
  public.strip_redactions(text), public.redact(text, public.tier), public.plain_redacted(text, public.tier),
  public.doc_prefix(public.doc_type), public.my_designation(), public.archive_before_write(),
  public.read_document(uuid, text), public.search_documents(text, public.doc_type[], text, public.tier, int, int, text, int, int),
  public.issue_order(public.doc_type, text, text, text, public.tier, text), public.record_access(text, jsonb)
  from public, anon;

grant execute on function
  public.strip_redactions(text), public.redact(text, public.tier), public.plain_redacted(text, public.tier),
  public.doc_prefix(public.doc_type), public.my_designation(),
  public.read_document(uuid, text), public.search_documents(text, public.doc_type[], text, public.tier, int, int, text, int, int),
  public.issue_order(public.doc_type, text, text, text, public.tier, text), public.record_access(text, jsonb)
  to authenticated;
