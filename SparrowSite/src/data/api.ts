import type {
  ArchiveDocument,
  ArchiveDocumentInput,
  AuditEntry,
  DirectiveRow,
  DirectiveStatus,
  IssueDirectiveInput,
  NewSubjectInput,
  OfficialCause,
  Operative,
  ProvisionInput,
  Subject,
  Tier,
  Transmission,
  TransmissionHeader,
} from '../lib/types'

export type Stage = 'signed_out' | 'needs_enroll' | 'needs_cipher' | 'granted'

export interface EnrollTicket {
  factorId: string
  /** Image src for the QR code (data URL). */
  qr: string
  secret: string
}

export type AccessEvent = 'SESSION_GRANTED' | 'SESSION_SEALED' | 'TERMINAL_LOCKED' | 'TERMINAL_UNLOCKED' | 'CIPHER_ENROLLED'

export interface AuthBackend {
  restore(): Promise<Stage>
  signIn(designation: string, accessCode: string): Promise<Stage>
  startEnroll(): Promise<EnrollTicket>
  finishEnroll(factorId: string, cipher: string): Promise<void>
  verifyCipher(cipher: string): Promise<void>
  /** Null when the operative no longer has access (e.g. expunged). */
  whoami(): Promise<Operative | null>
  signOut(): Promise<void>
  record(event: AccessEvent): Promise<void>
  onSignedOut(cb: () => void): () => void
}

export interface Contact {
  designation: string
  tier: Tier
}

export interface DataApi {
  registry(me: Operative): Promise<Operative[]>
  listDirectives(me: Operative): Promise<DirectiveRow[]>
  getDirective(me: Operative, id: string): Promise<DirectiveRow | null>
  setDirectiveStatus(id: string, status: DirectiveStatus, cause?: { official_cause: OfficialCause; cause_detail: string }): Promise<void>
  issueDirective(input: IssueDirectiveInput): Promise<string>
  listSubjects(): Promise<Subject[]>
  getSubject(me: Operative, id: string): Promise<{ subject: Subject; directives: DirectiveRow[] } | null>
  createSubject(input: NewSubjectInput): Promise<string>
  listTransmissions(): Promise<TransmissionHeader[]>
  readTransmission(id: string): Promise<Transmission>
  deleteTransmission(id: string): Promise<void>
  contacts(): Promise<Contact[]>
  sendTransmission(to: string, subject: string, body: string, burn: boolean): Promise<void>
  listArchive(): Promise<ArchiveDocument[]>
  getArchiveDocument(id: string): Promise<ArchiveDocument | null>
  /** Archon only. Returns the new record's id and control number. */
  createArchiveDocument(input: ArchiveDocumentInput): Promise<{ id: string; control_no: string }>
  updateArchiveDocument(id: string, patch: Partial<ArchiveDocumentInput>): Promise<void>
  deleteArchiveDocument(id: string): Promise<void>
  listAudit(): Promise<AuditEntry[]>
  provisionOperative(input: ProvisionInput): Promise<{ designation: string; access_code: string }>
  revokeOperative(id: string, action: 'expunge' | 'reinstate' | 'reset-code'): Promise<{ access_code?: string }>
}
