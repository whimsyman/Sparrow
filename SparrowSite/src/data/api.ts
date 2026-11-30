import type {
  ArchiveDocument,
  ArchiveDocumentInput,
  DocumentPage,
  DocumentQuery,
  LiveEvent,
  Notification,
  OrderInput,
  Revision,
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

export type AccessEvent = 'SESSION_GRANTED' | 'SESSION_SEALED' | 'TERMINAL_LOCKED' | 'TERMINAL_UNLOCKED' | 'CIPHER_ENROLLED' | 'ACCESS_DENIED'

export interface AuthBackend {
  restore(): Promise<Stage>
  signIn(designation: string, accessCode: string): Promise<Stage>
  startEnroll(): Promise<EnrollTicket>
  finishEnroll(factorId: string, cipher: string): Promise<void>
  verifyCipher(cipher: string): Promise<void>
  /** Null when the operative no longer has access (e.g. expunged). */
  whoami(): Promise<Operative | null>
  signOut(): Promise<void>
  record(event: AccessEvent, detail?: { command: string }): Promise<void>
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
  /** Full-text search with filters and paging. Hits only documents at the caller's clearance. */
  searchDocuments(q: DocumentQuery): Promise<DocumentPage>
  /** Body is redacted for the caller's tier. */
  getArchiveDocument(id: string): Promise<ArchiveDocument | null>
  getDocumentByControl(controlNo: string): Promise<ArchiveDocument | null>
  /** Archon only. The control number is assigned from the document type. */
  createArchiveDocument(input: ArchiveDocumentInput): Promise<{ id: string; control_no: string }>
  updateArchiveDocument(id: string, patch: Partial<ArchiveDocumentInput>): Promise<void>
  deleteArchiveDocument(id: string): Promise<void>
  /** Archon only. Earlier versions, newest first. */
  listRevisions(id: string): Promise<Revision[]>
  /** Your alerts, newest first (last 30 days). */
  listNotifications(): Promise<Notification[]>
  clearNotifications(): Promise<void>
  /** Live alerts (and, for Archons, audit entries) as they happen. Returns an unsubscribe function. */
  watch(me: Operative, onEvent: (e: LiveEvent) => void): () => void
  /** Archon only. Files the order and applies its effect. */
  issueOrder(input: OrderInput): Promise<{ id: string; control_no: string }>
  listAudit(): Promise<AuditEntry[]>
  provisionOperative(input: ProvisionInput): Promise<{ designation: string; access_code: string }>
  revokeOperative(id: string, action: 'expunge' | 'reinstate' | 'reset-code'): Promise<{ access_code?: string }>
}
