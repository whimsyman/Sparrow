-- ============================================================================
-- ARCHON // SPARROW — core schema
-- Every read requires: an authenticated operative, a TOTP-verified session
-- (aal2), and a status other than EXPUNGED. Anonymous access is revoked.
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.tier as enum ('sparrow', 'handler', 'archon');
create type public.operative_status as enum ('ACTIVE', 'DORMANT', 'COMPROMISED', 'EXPUNGED');
create type public.directive_status as enum ('ISSUED', 'ACKNOWLEDGED', 'IN_PROGRESS', 'CONCLUDED', 'ABORTED');
create type public.priority as enum ('ROUTINE', 'PRIORITY', 'IMMEDIATE', 'FLASH');
create type public.official_cause as enum ('ACCIDENT', 'ILLNESS', 'NATURAL_CAUSES', 'MISADVENTURE');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.operatives (
  id             uuid primary key references auth.users (id) on delete cascade,
  designation    text not null unique check (designation ~ '^[ASH]-[0-9]{2,3}$'),
  callsign       text,
  tier           public.tier not null,
  status         public.operative_status not null default 'ACTIVE',
  handler_id     uuid references public.operatives (id) on delete set null,
  recruited_from text,
  enlisted_at    timestamptz default now(),
  created_at     timestamptz not null default now(),
  constraint designation_matches_tier check (
    (tier = 'archon'  and designation like 'A-%') or
    (tier = 'handler' and designation like 'H-%') or
    (tier = 'sparrow' and designation like 'S-%')
  )
);

create table public.subjects (
  id                uuid primary key default gen_random_uuid(),
  codename          text not null unique,
  full_name         text not null,
  occupation        text,
  threat_assessment text,
  notes             text,
  created_by        uuid default auth.uid() references public.operatives (id) on delete set null,
  created_at        timestamptz not null default now()
);

create sequence public.directive_serial start 100;

create table public.directives (
  id             uuid primary key default gen_random_uuid(),
  control_no     text not null unique default (
                   'SPR-DIR-' || to_char(now() at time zone 'utc', 'YYYY') || '-' ||
                   lpad(nextval('public.directive_serial')::text, 4, '0')),
  subject_id     uuid not null references public.subjects (id) on delete restrict,
  assigned_to    uuid references public.operatives (id) on delete set null,
  issued_by      uuid default auth.uid() references public.operatives (id) on delete set null,
  status         public.directive_status not null default 'ISSUED',
  priority       public.priority not null default 'ROUTINE',
  official_cause public.official_cause,
  cause_detail   text,
  window_open    timestamptz,
  window_close   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- If you can tell it was SPARROW, it wasn't SPARROW: no conclusion without a cover.
  constraint concluded_requires_cause check (status <> 'CONCLUDED' or official_cause is not null)
);
create index directives_assigned_to_idx on public.directives (assigned_to);
create index directives_subject_idx on public.directives (subject_id);

create table public.transmissions (
  id                    uuid primary key default gen_random_uuid(),
  sender_id             uuid not null references public.operatives (id) on delete cascade,
  recipient_id          uuid not null references public.operatives (id) on delete cascade,
  sender_designation    text not null,
  recipient_designation text not null,
  subject               text not null check (char_length(subject) between 1 and 140),
  body                  text not null check (char_length(body) between 1 and 8000),
  burn_after_read       boolean not null default false,
  read_at               timestamptz,
  created_at            timestamptz not null default now()
);
create index transmissions_recipient_idx on public.transmissions (recipient_id);

create table public.archive_documents (
  id         uuid primary key default gen_random_uuid(),
  control_no text not null unique,
  title      text not null,
  body       text not null,
  min_tier   public.tier not null default 'sparrow',
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id                bigint generated always as identity primary key,
  actor_id          uuid,
  actor_designation text,
  action            text not null,
  entity            text not null,
  entity_id         text,
  detail            jsonb,
  at                timestamptz not null default now()
);
create index audit_log_at_idx on public.audit_log (at desc);

-- ---------------------------------------------------------------------------
-- Clearance helpers (SECURITY DEFINER so policies can consult operatives
-- without recursing through its own RLS)
-- ---------------------------------------------------------------------------
create function public.is_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create function public.current_tier() returns public.tier
language sql stable security definer set search_path = '' as $$
  select o.tier from public.operatives o
  where o.id = auth.uid() and o.status <> 'EXPUNGED'
$$;

create function public.cleared() returns boolean
language sql stable set search_path = '' as $$
  select public.is_aal2() and public.current_tier() is not null
$$;

create function public.tier_rank(t public.tier) returns int
language sql immutable set search_path = '' as $$
  select case t when 'sparrow' then 1 when 'handler' then 2 when 'archon' then 3 end
$$;

create function public.handles(op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.operatives o where o.id = op and o.handler_id = auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.operatives        enable row level security;
alter table public.subjects          enable row level security;
alter table public.directives        enable row level security;
alter table public.transmissions     enable row level security;
alter table public.archive_documents enable row level security;
alter table public.audit_log         enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- operatives: yourself, or everyone if Archon. Handlers use registry().
create policy operatives_read on public.operatives for select to authenticated
  using (public.cleared() and (id = auth.uid() or public.current_tier() = 'archon'));
create policy operatives_archon_write on public.operatives for update to authenticated
  using (public.cleared() and public.current_tier() = 'archon')
  with check (public.cleared() and public.current_tier() = 'archon');

-- subjects: Archons see all; others only subjects tied to directives in their compartment.
create policy subjects_read on public.subjects for select to authenticated
  using (public.cleared() and (
    public.current_tier() = 'archon' or exists (
      select 1 from public.directives d
      where d.subject_id = subjects.id
        and (d.assigned_to = auth.uid() or public.handles(d.assigned_to)))));
create policy subjects_archon_insert on public.subjects for insert to authenticated
  with check (public.cleared() and public.current_tier() = 'archon');
create policy subjects_archon_update on public.subjects for update to authenticated
  using (public.cleared() and public.current_tier() = 'archon');

-- directives
create policy directives_read on public.directives for select to authenticated
  using (public.cleared() and (
    public.current_tier() = 'archon' or assigned_to = auth.uid() or public.handles(assigned_to)));
create policy directives_archon_insert on public.directives for insert to authenticated
  with check (public.cleared() and public.current_tier() = 'archon' and issued_by = auth.uid());
create policy directives_update on public.directives for update to authenticated
  using (public.cleared() and (
    public.current_tier() = 'archon' or assigned_to = auth.uid() or public.handles(assigned_to)));

-- transmissions: header columns only; bodies are read via read_transmission().
create policy transmissions_read on public.transmissions for select to authenticated
  using (public.cleared() and (recipient_id = auth.uid() or sender_id = auth.uid()));
create policy transmissions_delete on public.transmissions for delete to authenticated
  using (public.cleared() and recipient_id = auth.uid());
revoke select on public.transmissions from authenticated;
grant select (id, sender_id, recipient_id, sender_designation, recipient_designation,
              subject, burn_after_read, read_at, created_at)
  on public.transmissions to authenticated;
revoke insert, update on public.transmissions from authenticated;

-- archive
create policy archive_read on public.archive_documents for select to authenticated
  using (public.cleared() and public.tier_rank(public.current_tier()) >= public.tier_rank(min_tier));
create policy archive_archon_write on public.archive_documents for all to authenticated
  using (public.cleared() and public.current_tier() = 'archon')
  with check (public.cleared() and public.current_tier() = 'archon');

-- audit log: Archons read; nobody writes directly.
create policy audit_read on public.audit_log for select to authenticated
  using (public.cleared() and public.current_tier() = 'archon');
revoke insert, update, delete on public.audit_log from authenticated;

-- ---------------------------------------------------------------------------
-- Directive state machine (non-Archons may only move status forward)
-- ---------------------------------------------------------------------------
create function public.directive_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.tier := public.current_tier();
begin
  new.updated_at := now();
  -- service role / Archon: unrestricted
  if auth.uid() is null or t = 'archon' then
    return new;
  end if;

  if new.subject_id   <> old.subject_id
     or new.assigned_to  is distinct from old.assigned_to
     or new.issued_by    is distinct from old.issued_by
     or new.priority     <> old.priority
     or new.window_open  is distinct from old.window_open
     or new.window_close is distinct from old.window_close
     or new.control_no   <> old.control_no
     or new.created_at   <> old.created_at then
    raise exception 'FIELD LOCKED AT YOUR CLEARANCE' using errcode = '42501';
  end if;

  if new.status = old.status then
    if new.official_cause is distinct from old.official_cause
       or new.cause_detail is distinct from old.cause_detail then
      raise exception 'OFFICIAL CAUSE IS FILED ONLY AT CONCLUSION' using errcode = '42501';
    end if;
    return new;
  end if;

  if t = 'sparrow' and new.assigned_to = auth.uid() and (
       (old.status = 'ISSUED'       and new.status = 'ACKNOWLEDGED') or
       (old.status = 'ACKNOWLEDGED' and new.status = 'IN_PROGRESS') or
       (old.status = 'IN_PROGRESS'  and new.status = 'CONCLUDED')) then
    return new;
  end if;

  if t = 'handler' and new.status = 'ABORTED' and old.status not in ('CONCLUDED', 'ABORTED') then
    return new;
  end if;

  raise exception 'TRANSITION % -> % NOT PERMITTED', old.status, new.status using errcode = '42501';
end $$;

create trigger directives_guard before update on public.directives
  for each row execute function public.directive_guard();

-- ---------------------------------------------------------------------------
-- Audit triggers
-- ---------------------------------------------------------------------------
create function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb;
  det jsonb := null;
  who text;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  select designation into who from public.operatives where id = auth.uid();

  if tg_table_name = 'transmissions' then
    det := jsonb_build_object('to', rec ->> 'recipient_designation', 'burn', rec ->> 'burn_after_read');
  elsif tg_op = 'UPDATE' and tg_table_name in ('directives', 'operatives') then
    det := jsonb_build_object('status', rec ->> 'status');
  end if;

  insert into public.audit_log (actor_id, actor_designation, action, entity, entity_id, detail)
  values (auth.uid(), coalesce(who, 'SYSTEM'), tg_op, tg_table_name, rec ->> 'id', det);
  return null;
end $$;

create trigger audit_operatives  after insert or update or delete on public.operatives        for each row execute function public.audit_row();
create trigger audit_subjects    after insert or update or delete on public.subjects          for each row execute function public.audit_row();
create trigger audit_directives  after insert or update or delete on public.directives        for each row execute function public.audit_row();
create trigger audit_transmit    after insert or delete           on public.transmissions     for each row execute function public.audit_row();
create trigger audit_archive     after insert or update or delete on public.archive_documents for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Own record plus handler designation (operatives can't read their handler's row).
create function public.whoami()
returns table (id uuid, designation text, callsign text, tier public.tier, status public.operative_status,
               handler_id uuid, handler_designation text, recruited_from text, enlisted_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.designation, o.callsign, o.tier, o.status, o.handler_id, h.designation, o.recruited_from, o.enlisted_at
  from public.operatives o left join public.operatives h on h.id = o.handler_id
  where o.id = auth.uid() and o.status <> 'EXPUNGED' and public.is_aal2()
$$;

-- Roster. Handlers see themselves and the Sparrows they run; Archons see all.
-- Expunged operatives are returned with personal fields struck for non-Archons.
create function public.registry()
returns table (id uuid, designation text, callsign text, tier public.tier, status public.operative_status,
               handler_id uuid, handler_designation text, recruited_from text, enlisted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tier := public.current_tier();
begin
  if not public.is_aal2() or t is null or t = 'sparrow' then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  return query
    select o.id, o.designation,
           case when o.status = 'EXPUNGED' and t <> 'archon' then null else o.callsign end,
           o.tier, o.status, o.handler_id, h.designation,
           case when o.status = 'EXPUNGED' and t <> 'archon' then null else o.recruited_from end,
           case when o.status = 'EXPUNGED' and t <> 'archon' then null else o.enlisted_at end
    from public.operatives o
    left join public.operatives h on h.id = o.handler_id
    where t = 'archon' or o.id = auth.uid() or o.handler_id = auth.uid()
    order by public.tier_rank(o.tier) desc, o.designation;
end $$;

-- Who the caller may address. Sparrows: own handler + Archons. Handlers: own Sparrows,
-- other handlers, Archons. Archons: everyone. Never the expunged.
create function public.contacts()
returns table (designation text, tier public.tier)
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.operatives;
begin
  select * into me from public.operatives where id = auth.uid() and status <> 'EXPUNGED';
  if me.id is null or not public.is_aal2() then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  return query
    select o.designation, o.tier from public.operatives o
    where o.status <> 'EXPUNGED' and o.id <> me.id and (
      me.tier = 'archon'
      or o.tier = 'archon'
      or (me.tier = 'sparrow' and o.id = me.handler_id)
      or (me.tier = 'handler' and (o.tier = 'handler' or o.handler_id = me.id)))
    order by public.tier_rank(o.tier) desc, o.designation;
end $$;

create function public.send_transmission(p_recipient text, p_subject text, p_body text, p_burn boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me public.operatives;
  them public.operatives;
  new_id uuid;
begin
  select * into me from public.operatives where id = auth.uid() and status <> 'EXPUNGED';
  if me.id is null or not public.is_aal2() then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  if not exists (select 1 from public.contacts() c where c.designation = upper(p_recipient)) then
    raise exception 'RECIPIENT OUTSIDE YOUR COMPARTMENT' using errcode = '42501';
  end if;
  select * into them from public.operatives where designation = upper(p_recipient);

  insert into public.transmissions (sender_id, recipient_id, sender_designation, recipient_designation, subject, body, burn_after_read)
  values (me.id, them.id, me.designation, them.designation, p_subject, p_body, coalesce(p_burn, false))
  returning id into new_id;
  return new_id;
end $$;

-- Returns the body once. Burn-after-read transmissions are destroyed in the same call.
create function public.read_transmission(p_id uuid)
returns table (id uuid, sender_designation text, recipient_designation text, subject text, body text,
               burn_after_read boolean, read_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  t public.transmissions;
begin
  if not public.cleared() then
    raise exception 'INSUFFICIENT CLEARANCE' using errcode = '42501';
  end if;
  select * into t from public.transmissions x where x.id = p_id and x.recipient_id = auth.uid();
  if t.id is null then
    raise exception 'TRANSMISSION NOT FOUND OR ALREADY DESTROYED' using errcode = 'P0002';
  end if;

  if t.burn_after_read then
    delete from public.transmissions x where x.id = t.id;
  elsif t.read_at is null then
    update public.transmissions x set read_at = now() where x.id = t.id returning x.read_at into t.read_at;
  end if;

  return query select t.id, t.sender_designation, t.recipient_designation, t.subject, t.body,
                      t.burn_after_read, coalesce(t.read_at, now()), t.created_at;
end $$;

-- Session events from the terminal (sign-in, lock, seal). Whitelisted actions only.
create function public.record_access(p_action text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  if auth.uid() is null or p_action not in
     ('SESSION_GRANTED', 'SESSION_SEALED', 'TERMINAL_LOCKED', 'TERMINAL_UNLOCKED', 'CIPHER_ENROLLED') then
    raise exception 'REJECTED' using errcode = '42501';
  end if;
  select designation into who from public.operatives where id = auth.uid();
  insert into public.audit_log (actor_id, actor_designation, action, entity, detail)
  values (auth.uid(), coalesce(who, 'UNKNOWN'), p_action, 'session',
          jsonb_build_object('aal', auth.jwt() ->> 'aal'));
end $$;

-- ---------------------------------------------------------------------------
-- Function privileges: nothing for anon; RPCs for authenticated.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_aal2(), public.current_tier(), public.cleared(), public.tier_rank(public.tier), public.handles(uuid),
  public.whoami(), public.registry(), public.contacts(),
  public.send_transmission(text, text, text, boolean), public.read_transmission(uuid), public.record_access(text)
  to authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
