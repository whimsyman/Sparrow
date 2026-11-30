-- ============================================================================
-- ARCHON // SPARROW — Phase 4: live alerts
--
-- Realtime never streams transmissions (bodies must only leave through
-- read_transmission, which burns). Instead, triggers write short, safe summaries
-- into notifications, one row per recipient, and only that table (plus the
-- Archon-only audit log) is published to Supabase Realtime. Row level security
-- applies to Realtime as it does to queries.
-- ============================================================================

create table public.notifications (
  id           bigint generated always as identity primary key,
  recipient_id uuid not null references public.operatives (id) on delete cascade,
  kind         text not null check (kind in ('TRANSMISSION', 'DIRECTIVE', 'DIRECTIVE_STATUS')),
  ref          text,
  summary      text not null check (char_length(summary) <= 200),
  created_at   timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon;
revoke insert, update on public.notifications from authenticated;

create policy notifications_own_read on public.notifications for select to authenticated
  using (public.cleared() and recipient_id = auth.uid());
create policy notifications_own_delete on public.notifications for delete to authenticated
  using (public.cleared() and recipient_id = auth.uid());

-- One helper so every trigger notifies the same way, and old alerts age out.
create function public.notify(p_recipient uuid, p_kind text, p_ref text, p_summary text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_recipient is null or p_recipient = auth.uid() then
    return; -- nobody to tell, or the actor themselves
  end if;
  insert into public.notifications (recipient_id, kind, ref, summary)
  values (p_recipient, p_kind, p_ref, left(p_summary, 200));
  delete from public.notifications
  where recipient_id = p_recipient and created_at < now() - interval '30 days';
end $$;

create function public.notify_transmission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.recipient_id, 'TRANSMISSION', new.id::text,
    'From ' || new.sender_designation || ': ' || new.subject || case when new.burn_after_read then '  [BURN]' else '' end);
  return null;
end $$;

create trigger transmissions_notify after insert on public.transmissions
  for each row execute function public.notify_transmission();

create function public.notify_directive() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  handler uuid;
  msg text;
begin
  select o.handler_id into handler from public.operatives o where o.id = new.assigned_to;
  if tg_op = 'INSERT' then
    msg := 'Directive ' || new.control_no || ' issued · ' || new.priority::text;
    perform public.notify(new.assigned_to, 'DIRECTIVE', new.id::text, msg);
    perform public.notify(handler, 'DIRECTIVE', new.id::text, msg);
  elsif new.status is distinct from old.status then
    msg := 'Directive ' || new.control_no || ': ' || old.status::text || ' → ' || new.status::text;
    perform public.notify(new.assigned_to, 'DIRECTIVE_STATUS', new.id::text, msg);
    if handler is distinct from new.assigned_to then
      perform public.notify(handler, 'DIRECTIVE_STATUS', new.id::text, msg);
    end if;
    if new.issued_by is distinct from new.assigned_to and new.issued_by is distinct from handler then
      perform public.notify(new.issued_by, 'DIRECTIVE_STATUS', new.id::text, msg);
    end if;
  end if;
  return null;
end $$;

create trigger directives_notify after insert or update on public.directives
  for each row execute function public.notify_directive();

revoke execute on function public.notify(uuid, text, text, text), public.notify_transmission(), public.notify_directive()
  from public, anon, authenticated;

-- Realtime: alerts for everyone (their own rows), the audit log for Archons.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.audit_log;
  end if;
end $$;
