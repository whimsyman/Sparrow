// Archon-only. expunge: lock an operative out permanently.
// reset-code: issue a new access code and void their cipher (forces re-enrollment).
// reinstate: lift an expungement (status -> DORMANT).
import { adminClient, corsHeaders, Denied, generateAccessCode, json, requireArchon } from '../_shared/archon.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'METHOD NOT ALLOWED' }, 405)

  const admin = adminClient()
  try {
    const caller = await requireArchon(req, admin)
    const { operative_id, action } = await req.json()

    const { data: target } = await admin
      .from('operatives')
      .select('id, designation, tier, status')
      .eq('id', operative_id)
      .maybeSingle()
    if (!target) return json(req, { error: 'NO SUCH OPERATIVE' }, 404)
    if (target.id === caller.id) return json(req, { error: 'CANNOT ACT ON OWN DESIGNATION' }, 400)

    const audit = (what: string) =>
      admin.from('audit_log').insert({
        actor_id: caller.id,
        actor_designation: caller.designation,
        action: what,
        entity: 'operatives',
        entity_id: target.id,
        detail: { designation: target.designation },
      })

    if (action === 'expunge') {
      // Status change cuts all data access immediately (RLS); the ban stops new sessions.
      await admin.from('operatives').update({ status: 'EXPUNGED' }).eq('id', target.id)
      await admin.auth.admin.updateUserById(target.id, { ban_duration: '876000h' })
      await audit('EXPUNGE')
      return json(req, { ok: true })
    }

    if (action === 'reinstate') {
      await admin.from('operatives').update({ status: 'DORMANT' }).eq('id', target.id)
      await admin.auth.admin.updateUserById(target.id, { ban_duration: 'none' })
      await audit('REINSTATE')
      return json(req, { ok: true })
    }

    if (action === 'reset-code') {
      const accessCode = generateAccessCode()
      const { error } = await admin.auth.admin.updateUserById(target.id, { password: accessCode })
      if (error) return json(req, { error: error.message }, 500)
      const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: target.id })
      for (const f of factors?.factors ?? []) {
        await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: target.id })
      }
      await audit('RESET_CODE')
      return json(req, { designation: target.designation, access_code: accessCode })
    }

    return json(req, { error: 'UNKNOWN ACTION' }, 400)
  } catch (e) {
    if (e instanceof Denied) return json(req, { error: e.message }, 403)
    return json(req, { error: 'INTERNAL FAULT' }, 500)
  }
})
