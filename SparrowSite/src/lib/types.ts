// Row shapes mirror supabase/migrations (keep the two in sync).

export type Tier = 'archon' | 'handler' | 'sparrow'
export type OperativeStatus = 'ACTIVE' | 'DORMANT' | 'COMPROMISED' | 'EXPUNGED'
export type DirectiveStatus = 'ISSUED' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'CONCLUDED' | 'ABORTED'
/** Message-precedence style priority, lowest to highest. */
export type Priority = 'ROUTINE' | 'PRIORITY' | 'IMMEDIATE' | 'FLASH'
export type OfficialCause = 'ACCIDENT' | 'ILLNESS' | 'NATURAL_CAUSES' | 'MISADVENTURE'

export const TIER_RANK: Record<Tier, number> = { sparrow: 1, handler: 2, archon: 3 }

export interface Operative {
  id: string
  designation: string
  callsign: string | null
  tier: Tier
  status: OperativeStatus
  handler_id: string | null
  recruited_from: string | null
  enlisted_at: string | null
  /** Present on whoami()/registry() results. */
  handler_designation?: string | null
}

export interface Subject {
  id: string
  codename: string
  full_name: string
  occupation: string | null
  threat_assessment: string | null
  notes: string | null
  created_at: string
}

export interface Directive {
  id: string
  control_no: string
  subject_id: string
  assigned_to: string | null
  issued_by: string | null
  status: DirectiveStatus
  priority: Priority
  official_cause: OfficialCause | null
  cause_detail: string | null
  window_open: string | null
  window_close: string | null
  created_at: string
  updated_at: string
}

/** Directive joined with display fields. Unresolvable fields are null (not visible at caller's clearance). */
export interface DirectiveRow extends Directive {
  subject_codename: string | null
  assignee_designation: string | null
  issuer_designation: string | null
}

export interface Transmission {
  id: string
  sender_id: string
  recipient_id: string
  sender_designation: string
  recipient_designation: string
  subject: string
  body: string
  burn_after_read: boolean
  read_at: string | null
  created_at: string
}

export type TransmissionHeader = Omit<Transmission, 'body'>

export interface ArchiveDocument {
  id: string
  control_no: string
  title: string
  body: string
  min_tier: Tier
  created_at: string
}

export interface ArchiveDocumentInput {
  title: string
  body: string
  min_tier: Tier
}

export interface AuditEntry {
  id: number
  actor_designation: string | null
  action: string
  entity: string
  entity_id: string | null
  detail: Record<string, unknown> | null
  at: string
}

export interface ProvisionInput {
  designation: string
  tier: Tier
  callsign: string | null
  handler_id: string | null
  recruited_from: string | null
}

export interface IssueDirectiveInput {
  subject_id: string
  assigned_to: string
  priority: Priority
  window_open: string | null
  window_close: string | null
}

export interface NewSubjectInput {
  codename: string
  full_name: string
  occupation: string | null
  threat_assessment: string | null
  notes: string | null
}
