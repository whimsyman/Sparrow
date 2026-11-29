// Archon-only. Creates a hidden auth identity for a new operative and returns
// their access code exactly once. The code is never stored in plain text.
import { adminClient, corsHeaders, Denied, designationEmail, generateAccessCode, json, requireArchon } from '../_shared/archon.ts'

const TIER_PREFIX: Record<string, string> = { archon: 'A', handler: 'H', sparrow: 'S' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'METHOD NOT ALLOWED' }, 405)

  const admin = adminClient()
  try {
    const caller = await requireArchon(req, admin)
    const input = await req.json()

    const tier = String(input.tier ?? '')
    const designation = String(input.designation ?? '').trim().toUpperCase()
    if (!TIER_PREFIX[tier]) return json(req, { error: 'INVALID TIER' }, 400)
    if (!/^[ASH]-\d{2,3}$/.test(designation) || designation[0] !== TIER_PREFIX[tier]) {
      return json(req, { error: `DESIGNATION MUST BE ${TIER_PREFIX[tier]}-NN` }, 400)
    }

    const { data: existing } = await admin.from('operatives').select('id').eq('designation', designation).maybeSingle()
    if (existing) return json(req, { error: 'DESIGNATION ALREADY ISSUED' }, 409)

    const accessCode = generateAccessCode()
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: designationEmail(designation),
      password: accessCode,
      email_confirm: true,
      app_metadata: { designation, tier },
    })
    if (createErr || !created.user) return json(req, { error: createErr?.message ?? 'IDENTITY CREATION FAILED' }, 500)

    const { error: insertErr } = await admin.from('operatives').insert({
      id: created.user.id,
      designation,
      tier,
      callsign: tier === 'sparrow' ? null : (input.callsign ? String(input.callsign).toUpperCase().slice(0, 32) : null),
      handler_id: tier === 'sparrow' ? (input.handler_id ?? null) : null,
      recruited_from: input.recruited_from ? String(input.recruited_from).slice(0, 280) : null,
    })
    if (insertErr) {
      await admin.auth.admin.deleteUser(created.user.id)
      return json(req, { error: insertErr.message }, 400)
    }

    await admin.from('audit_log').insert({
      actor_id: caller.id,
      actor_designation: caller.designation,
      action: 'PROVISION',
      entity: 'operatives',
      entity_id: created.user.id,
      detail: { designation, tier },
    })

    return json(req, { designation, access_code: accessCode })
  } catch (e) {
    if (e instanceof Denied) return json(req, { error: e.message }, 403)
    return json(req, { error: 'INTERNAL FAULT' }, 500)
  }
})
