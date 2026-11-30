import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { designationToEmail } from '../lib/designation'
import type { ArchiveDocument, AuditEntry, DirectiveRow, Directive, DocumentHeader, Notification, Operative, Revision, TransmissionHeader } from '../lib/types'
import type { AuthBackend, DataApi, Stage } from './api'

const TRANSMISSION_HEADER = 'id, sender_id, recipient_id, sender_designation, recipient_designation, subject, burn_after_read, read_at, created_at'

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw new Error(error.message.toUpperCase())
}

export function createSupabaseAuth(sb: SupabaseClient): AuthBackend {
  async function stage(): Promise<Stage> {
    const { data: s } = await sb.auth.getSession()
    if (!s.session) return 'signed_out'
    const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    fail(error)
    if (data.currentLevel === 'aal2') return 'granted'
    if (data.nextLevel === 'aal2') return 'needs_cipher'
    return 'needs_enroll'
  }

  return {
    restore: stage,

    async signIn(designation, accessCode) {
      const { error } = await sb.auth.signInWithPassword({ email: designationToEmail(designation), password: accessCode })
      // Never reveal whether the designation or the code was wrong.
      if (error) throw new Error('AUTHENTICATION FAILED')
      return stage()
    },

    async startEnroll() {
      const { data: list } = await sb.auth.mfa.listFactors()
      for (const f of list?.all ?? []) {
        if (f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'ARCHON', friendlyName: `cipher-${Date.now()}` })
      fail(error)
      return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
    },

    async finishEnroll(factorId, cipher) {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: cipher })
      if (error) throw new Error('CIPHER REJECTED')
    },

    async verifyCipher(cipher) {
      const { data, error } = await sb.auth.mfa.listFactors()
      fail(error)
      const factor = data.totp.find((f) => f.status === 'verified')
      if (!factor) throw new Error('NO CIPHER ON RECORD')
      const { error: vErr } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: cipher })
      if (vErr) throw new Error('CIPHER REJECTED')
    },

    async whoami() {
      const { data, error } = await sb.rpc('whoami').maybeSingle()
      if (error) return null
      return (data as Operative | null) ?? null
    },

    async signOut() {
      await sb.auth.signOut()
    },

    async record(event, detail) {
      await sb.rpc('record_access', { p_action: event, p_detail: detail ?? null })
    },

    onSignedOut(cb) {
      const { data } = sb.auth.onAuthStateChange((evt) => {
        if (evt === 'SIGNED_OUT') cb()
      })
      return () => data.subscription.unsubscribe()
    },
  }
}

async function functionError(error: unknown): Promise<Error> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json()
      if (body?.error) return new Error(String(body.error))
    } catch {
      /* fall through */
    }
  }
  return new Error(error instanceof Error ? error.message.toUpperCase() : 'REQUEST FAILED')
}

export function createSupabaseApi(sb: SupabaseClient): DataApi {
  async function designations(me: Operative): Promise<Map<string, string>> {
    const map = new Map<string, string>([[me.id, me.designation]])
    if (me.tier === 'sparrow') return map
    const { data } = await sb.rpc('registry')
    for (const o of (data ?? []) as Operative[]) map.set(o.id, o.designation)
    return map
  }

  async function decorate(me: Operative, rows: Directive[]): Promise<DirectiveRow[]> {
    if (!rows.length) return []
    const subjectIds = [...new Set(rows.map((r) => r.subject_id))]
    const [{ data: subs }, names] = await Promise.all([
      sb.from('subjects').select('id, codename').in('id', subjectIds),
      designations(me),
    ])
    const codename = new Map((subs ?? []).map((s) => [s.id as string, s.codename as string]))
    return rows.map((r) => ({
      ...r,
      subject_codename: codename.get(r.subject_id) ?? null,
      assignee_designation: r.assigned_to ? names.get(r.assigned_to) ?? null : null,
      issuer_designation: r.issued_by ? names.get(r.issued_by) ?? null : null,
    }))
  }

  return {
    async registry() {
      const { data, error } = await sb.rpc('registry')
      fail(error)
      return data as Operative[]
    },

    async listDirectives(me) {
      const { data, error } = await sb.from('directives').select('*').order('created_at', { ascending: false })
      fail(error)
      return decorate(me, data as Directive[])
    },

    async getDirective(me, id) {
      const { data, error } = await sb.from('directives').select('*').eq('id', id).maybeSingle()
      fail(error)
      if (!data) return null
      return (await decorate(me, [data as Directive]))[0]
    },

    async setDirectiveStatus(id, status, cause) {
      const { error } = await sb
        .from('directives')
        .update({ status, ...(cause ?? {}) })
        .eq('id', id)
      fail(error)
    },

    async issueDirective(input) {
      const { data, error } = await sb.from('directives').insert(input).select('id').single()
      fail(error)
      return data.id as string
    },

    async listSubjects() {
      const { data, error } = await sb.from('subjects').select('*').order('codename')
      fail(error)
      return data
    },

    async getSubject(me, id) {
      const { data: subject, error } = await sb.from('subjects').select('*').eq('id', id).maybeSingle()
      fail(error)
      if (!subject) return null
      const { data: dirs } = await sb.from('directives').select('*').eq('subject_id', id).order('created_at', { ascending: false })
      return { subject, directives: await decorate(me, (dirs ?? []) as Directive[]) }
    },

    async createSubject(input) {
      const { data, error } = await sb.from('subjects').insert(input).select('id').single()
      fail(error)
      return data.id as string
    },

    async listTransmissions() {
      const { data, error } = await sb.from('transmissions').select(TRANSMISSION_HEADER).order('created_at', { ascending: false })
      fail(error)
      return data as TransmissionHeader[]
    },

    async readTransmission(id) {
      const { data, error } = await sb.rpc('read_transmission', { p_id: id }).single()
      fail(error)
      return data as never
    },

    async deleteTransmission(id) {
      const { error } = await sb.from('transmissions').delete().eq('id', id)
      fail(error)
    },

    async contacts() {
      const { data, error } = await sb.rpc('contacts')
      fail(error)
      return data
    },

    async sendTransmission(to, subject, body, burn) {
      const { error } = await sb.rpc('send_transmission', { p_recipient: to, p_subject: subject, p_body: body, p_burn: burn })
      fail(error)
    },

    async searchDocuments(q) {
      const { data, error } = await sb.rpc('search_documents', {
        p_query: q.query?.trim() || null,
        p_types: q.types?.length ? q.types : null,
        p_collection: q.collection === undefined ? 'ARCHON' : q.collection,
        p_tier: q.tier ?? null,
        p_year_from: q.yearFrom ?? null,
        p_year_to: q.yearTo ?? null,
        p_region: q.region ?? null,
        p_limit: q.limit ?? 50,
        p_offset: q.offset ?? 0,
      })
      fail(error)
      const rows = (data ?? []) as (DocumentHeader & { total: number; rank: number })[]
      return { rows, total: rows.length ? Number(rows[0].total) : 0 }
    },

    async getArchiveDocument(id) {
      const { data, error } = await sb.rpc('read_document', { p_id: id }).maybeSingle()
      fail(error)
      return (data as ArchiveDocument | null) ?? null
    },

    async getDocumentByControl(controlNo) {
      const { data, error } = await sb.rpc('read_document', { p_control: controlNo }).maybeSingle()
      fail(error)
      return (data as ArchiveDocument | null) ?? null
    },

    async createArchiveDocument(input) {
      const { data, error } = await sb.from('archive_documents').insert(input).select('id, control_no').single()
      fail(error)
      return data as { id: string; control_no: string }
    },

    async updateArchiveDocument(id, patch) {
      const { data, error } = await sb.from('archive_documents').update(patch).eq('id', id).select('id')
      fail(error)
      if (!data?.length) throw new Error('INSUFFICIENT CLEARANCE')
    },

    async deleteArchiveDocument(id) {
      const { data, error } = await sb.from('archive_documents').delete().eq('id', id).select('id')
      fail(error)
      if (!data?.length) throw new Error('INSUFFICIENT CLEARANCE')
    },

    async listRevisions(id) {
      const { data, error } = await sb
        .from('document_revisions')
        .select('revision, title, body, min_tier, doc_type, region, edited_by, written_at, superseded_at')
        .eq('document_id', id)
        .order('revision', { ascending: false })
      fail(error)
      return data as Revision[]
    },

    async listNotifications() {
      const { data, error } = await sb.from('notifications').select('id, kind, ref, summary, created_at').order('created_at', { ascending: false }).limit(100)
      fail(error)
      return data as Notification[]
    },

    async clearNotifications() {
      const me = (await sb.auth.getUser()).data.user?.id
      if (!me) return
      const { error } = await sb.from('notifications').delete().eq('recipient_id', me)
      fail(error)
    },

    watch(me, onEvent) {
      // Row level security applies to Realtime: each operative receives only their own alerts,
      // and only Archons receive audit entries.
      const channel = sb
        .channel(`live-${me.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${me.id}` }, (p) =>
          onEvent({ type: 'notification', notification: p.new as Notification }),
        )
      if (me.tier === 'archon')
        channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'audit_log' }, (p) => onEvent({ type: 'audit', entry: p.new as AuditEntry }))
      channel.subscribe()
      return () => {
        void sb.removeChannel(channel)
      }
    },

    async issueOrder(input) {
      const { data, error } = await sb
        .rpc('issue_order', {
          p_kind: input.kind,
          p_target: input.target,
          p_title: input.title,
          p_body: input.body,
          p_min_tier: input.min_tier,
          p_new_handler: input.new_handler ?? null,
        })
        .single()
      fail(error)
      return data as { id: string; control_no: string }
    },

    async listAudit() {
      const { data, error } = await sb.from('audit_log').select('*').order('at', { ascending: false }).limit(250)
      fail(error)
      return data
    },

    async provisionOperative(input) {
      const { data, error } = await sb.functions.invoke('provision-operative', { body: input })
      if (error) throw await functionError(error)
      return data
    },

    async revokeOperative(id, action) {
      const { data, error } = await sb.functions.invoke('revoke-operative', { body: { operative_id: id, action } })
      if (error) throw await functionError(error)
      return data
    },
  }
}
