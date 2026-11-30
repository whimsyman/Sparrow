// Fictional seed data. Shared by the site's demo mode and supabase/scripts/bootstrap.ts.
// Every subject, place and organisation here is invented. Do not add real people.
// References between records use designations / codenames, not ids.
// (Kept free of runtime imports so Node can load it directly with type stripping.)

import type { DocType } from '../lib/docs'
import type { DirectiveStatus, OfficialCause, OperativeStatus, Priority, Tier } from '../lib/types'

export interface SeedOperative {
  designation: string
  callsign: string | null
  tier: Tier
  status: OperativeStatus
  handler: string | null
  recruited_from: string | null
  enlisted: string
}

export interface SeedSubject {
  codename: string
  full_name: string
  occupation: string
  threat_assessment: string
  notes: string
}

export interface SeedDirective {
  control_no: string
  subject: string
  assigned_to: string
  issued_by: string
  status: DirectiveStatus
  priority: Priority
  official_cause?: OfficialCause
  cause_detail?: string
  /** days relative to seeding time */
  window_open_days: number
  window_close_days: number
  created_days: number
}

export interface SeedTransmission {
  from: string
  to: string
  subject: string
  body: string
  burn: boolean
  hours_ago: number
}

export interface SeedDocument {
  control_no: string
  title: string
  min_tier: Tier
  created: string
  doc_type: DocType
  region: string
  /** Redaction markup: [[R|archon only]], [[R:handler|handlers and up]]. */
  body: string
}

export const SEED_OPERATIVES: SeedOperative[] = [
  { designation: 'A-07', callsign: 'KAEL', tier: 'archon', status: 'ACTIVE', handler: null, recruited_from: null, enlisted: '1951-03-02' },
  { designation: 'H-01', callsign: 'MERIDIAN', tier: 'handler', status: 'ACTIVE', handler: null, recruited_from: 'Naval intelligence officer. Lost at sea, North Atlantic, 1979.', enlisted: '1979-11-20' },
  { designation: 'H-02', callsign: 'VESPER', tier: 'handler', status: 'ACTIVE', handler: null, recruited_from: 'Field surgeon. Declared dead in the Tarvik airliner disaster, 1994.', enlisted: '1994-06-14' },
  { designation: 'S-01', callsign: null, tier: 'sparrow', status: 'DORMANT', handler: 'H-01', recruited_from: 'Paratrooper. Missing in action, 1968.', enlisted: '1968-09-30' },
  { designation: 'S-03', callsign: null, tier: 'sparrow', status: 'ACTIVE', handler: 'H-01', recruited_from: 'Mountain rescue volunteer. Avalanche, Kessel Pass, 2009.', enlisted: '2009-02-11' },
  { designation: 'S-04', callsign: null, tier: 'sparrow', status: 'COMPROMISED', handler: 'H-02', recruited_from: 'Naval diver. Presumed drowned, 2003.', enlisted: '2003-08-05' },
  { designation: 'S-06', callsign: null, tier: 'sparrow', status: 'EXPUNGED', handler: 'H-01', recruited_from: 'Racing driver. Fatal crash, 2011.', enlisted: '2011-05-22' },
  { designation: 'S-08', callsign: null, tier: 'sparrow', status: 'ACTIVE', handler: 'H-02', recruited_from: 'Firefighter. Warehouse collapse, 2016.', enlisted: '2016-12-03' },
  { designation: 'S-12', callsign: null, tier: 'sparrow', status: 'ACTIVE', handler: 'H-01', recruited_from: 'Combat engineer. Listed killed in action, 2014.', enlisted: '2014-10-17' },
  { designation: 'S-15', callsign: null, tier: 'sparrow', status: 'ACTIVE', handler: 'H-02', recruited_from: 'Alpinist. Lost on descent, 2019.', enlisted: '2019-07-08' },
  { designation: 'S-19', callsign: null, tier: 'sparrow', status: 'ACTIVE', handler: 'H-01', recruited_from: 'Industrial chemist. Laboratory fire, 2021.', enlisted: '2021-04-26' },
]

export const SEED_SUBJECTS: SeedSubject[] = [
  {
    codename: 'LANTERN',
    full_name: 'Ilse Varenko',
    occupation: 'Investigative journalist, Halvard Courier',
    threat_assessment: 'Preparing a four-part series tracing shell-company payments to two council intermediaries. Publication expected within six weeks.',
    notes: 'Works late. Walks home along the canal. Sources protected by a lawyer in Ostmark; lawyer is not in scope.',
  },
  {
    codename: 'CINDER',
    full_name: 'Dr. Tomas Achterberg',
    occupation: 'Epidemiologist, Ostmark Institute for Public Health',
    threat_assessment: 'Has identified a statistical excess of "natural" deaths among public figures since 1952. Drafting a paper.',
    notes: 'History of cardiac arrhythmia. Attends a symposium in Lisvar next month.',
  },
  {
    codename: 'GLASS',
    full_name: 'Renata Solberg-Ivo',
    occupation: 'Minister of the Interior, Republic of Kaldera',
    threat_assessment: 'Blocking the Kaldera Data Accord. Has refused two approaches through intermediaries.',
    notes: 'Protective detail of six. Skis alone on Sunday mornings.',
  },
  {
    codename: 'WICK',
    full_name: 'Paul Danforth Reyes',
    occupation: 'Former accountant to the council (defector)',
    threat_assessment: 'Holds ledgers covering 1998–2017. Seeking asylum with the Norren Federation.',
    notes: 'Last sighted at the Port Callis ferry terminal. Travelling under the name "D. Hale".',
  },
  {
    codename: 'HALCYON',
    full_name: 'Dr. Mirela Constant',
    occupation: 'Cryptographer, Veritas Labs',
    threat_assessment: 'Built a ledger-analysis tool capable of de-anonymising council transfers.',
    notes: 'Closed. Tool source destroyed with the laboratory server.',
  },
  {
    codename: 'TALLOW',
    full_name: 'Senator August Lindqvist',
    occupation: 'Chair, Norren Federation Committee on Foreign Influence',
    threat_assessment: 'Committee subpoena list included one council front. Subpoena since withdrawn.',
    notes: 'Directive aborted after the committee was dissolved by vote.',
  },
  {
    codename: 'MOTH',
    full_name: 'Jonah Ekwueme',
    occupation: 'Data broker',
    threat_assessment: 'Offered a cache of intercepted handler traffic for sale.',
    notes: 'Closed. Cache recovered from vehicle.',
  },
  {
    codename: 'SEXTANT',
    full_name: 'Adm. Hesper Croy (ret.)',
    occupation: 'Retired naval officer; memoir in preparation',
    threat_assessment: 'Manuscript chapter 11 references the 1979 loss of a vessel and an officer later recovered alive.',
    notes: 'Publisher: Greyline House. Manuscript held on a home machine, not networked.',
  },
]

export const SEED_DIRECTIVES: SeedDirective[] = [
  { control_no: 'SPR-DIR-2026-0041', subject: 'LANTERN', assigned_to: 'S-12', issued_by: 'A-07', status: 'IN_PROGRESS', priority: 'IMMEDIATE', window_open_days: -6, window_close_days: 9, created_days: -8 },
  { control_no: 'SPR-DIR-2026-0043', subject: 'CINDER', assigned_to: 'S-03', issued_by: 'A-07', status: 'ACKNOWLEDGED', priority: 'PRIORITY', window_open_days: 12, window_close_days: 30, created_days: -3 },
  { control_no: 'SPR-DIR-2026-0044', subject: 'GLASS', assigned_to: 'S-08', issued_by: 'A-07', status: 'ISSUED', priority: 'FLASH', window_open_days: 2, window_close_days: 5, created_days: -1 },
  { control_no: 'SPR-DIR-2026-0045', subject: 'WICK', assigned_to: 'S-15', issued_by: 'A-07', status: 'ISSUED', priority: 'IMMEDIATE', window_open_days: 0, window_close_days: 4, created_days: 0 },
  { control_no: 'SPR-DIR-2026-0038', subject: 'HALCYON', assigned_to: 'S-19', issued_by: 'A-07', status: 'CONCLUDED', priority: 'ROUTINE', official_cause: 'ILLNESS', cause_detail: 'Sudden cardiac arrest during conference travel. Local coroner concurred. No inquest.', window_open_days: -40, window_close_days: -20, created_days: -45 },
  { control_no: 'SPR-DIR-2026-0036', subject: 'TALLOW', assigned_to: 'S-04', issued_by: 'A-07', status: 'ABORTED', priority: 'PRIORITY', window_open_days: -60, window_close_days: -30, created_days: -70 },
  { control_no: 'SPR-DIR-2026-0031', subject: 'MOTH', assigned_to: 'S-12', issued_by: 'A-07', status: 'CONCLUDED', priority: 'ROUTINE', official_cause: 'ACCIDENT', cause_detail: 'Single-vehicle collision on a wet road at night. Blood alcohol above limit.', window_open_days: -95, window_close_days: -80, created_days: -100 },
  { control_no: 'SPR-DIR-2026-0046', subject: 'SEXTANT', assigned_to: 'S-12', issued_by: 'A-07', status: 'ISSUED', priority: 'ROUTINE', window_open_days: 20, window_close_days: 60, created_days: 0 },
]

export const SEED_TRANSMISSIONS: SeedTransmission[] = [
  {
    from: 'H-01',
    to: 'S-12',
    subject: 'LANTERN — window advanced',
    body: 'Courier copy moved up. Your window now closes in nine days, not fourteen.\n\nCanal route confirmed for Tuesday and Thursday. Do not use the north bridge; it has a new camera.\n\nThis message will not survive reading.',
    burn: true,
    hours_ago: 3,
  },
  {
    from: 'H-01',
    to: 'S-12',
    subject: 'SEXTANT — background only',
    body: 'New file in your queue. No action until the window opens. Read chapter summary in dossier and nothing else.',
    burn: false,
    hours_ago: 20,
  },
  {
    from: 'A-07',
    to: 'H-01',
    subject: 'Review: S-06',
    body: 'S-06 has been expunged. Remove from all rosters you keep outside this terminal. There will be no further discussion.',
    burn: false,
    hours_ago: 50,
  },
  {
    from: 'H-02',
    to: 'S-08',
    subject: 'GLASS — FLASH precedence',
    body: 'Directive issued under FLASH. Acknowledge within the hour. Sunday is the only gap in her detail.',
    burn: true,
    hours_ago: 1,
  },
  {
    from: 'A-07',
    to: 'H-02',
    subject: 'S-04 status',
    body: 'S-04 is marked COMPROMISED. Keep them cold. No contact unless I instruct it.',
    burn: false,
    hours_ago: 30,
  },
]

export const SEED_DOCUMENTS: SeedDocument[] = [
  {
    control_no: 'ARC-DOC-0001',
    doc_type: 'CHARTER',
    region: 'GLOBAL',
    title: 'SPARROW — Program Charter',
    min_tier: 'sparrow',
    created: '1947-10-01',
    body: `> *"No one notices a sparrow."*

## Purpose

SPARROW is the removal program of the Council. It exists to remove any person whose continued activity threatens the Council's control: leaders, journalists, scientists, and when required, its own.

There are no records outside this terminal, no budget line, and no bodies that resemble a killing. Every SPARROW conclusion is recorded by the outside world as an accident, an illness, or natural causes.

## Origin

SPARROW was formed in the years after the Second World War, when the Council concluded that open force attracted attention it could no longer afford. It required people who could remove a problem without anyone learning there *had been* a problem.

The first Sparrows were soldiers listed as killed in action. Officially dead, with no families searching and no names to trace, they were ideal. That tradition stands: **every Sparrow is recruited from someone the world already believes is dead.**

## Structure

- **Operatives** are called *Sparrows* and are known only by number. No operative knows how many exist.
- **Handlers** run Sparrows in small compartments and never meet them in person.
- **Command** rests with the Archon responsible for the Council's hidden military: currently **Kael**.

## Method

Quiet, patient and untraceable. A Sparrow may spend years close to a subject before acting.

## Calling card

None. If you can tell it was SPARROW, it wasn't SPARROW.`,
  },
  {
    control_no: 'ARC-DOC-0007',
    doc_type: 'STANDING_ORDER',
    region: 'GLOBAL',
    title: 'Standing Order 4 — Official Cause',
    min_tier: 'sparrow',
    created: '1953-01-15',
    body: `## Order

No directive may be concluded without an **official cause** filed against it. The cause is the story the world will tell. It must be complete before the act, not after.

## Permitted causes

1. **Accident**: vehicles, water, heights, fire, domestic.
2. **Illness**: sudden cardiac events, stroke, aneurysm, rapid infection.
3. **Natural causes**: subjects of advanced age or known chronic conditions only.
4. **Misadventure**: recreational risk the subject chose: climbing, sailing, skiing.

## Prohibited

- Anything that invites an inquest.
- Anything that resembles an earlier conclusion in the same city within five years.
- Anything that leaves a sign. There is no signature. There is no message.`,
  },
  {
    control_no: 'ARC-DOC-0012',
    doc_type: 'PROCEDURE',
    region: 'GLOBAL',
    title: 'Terminal Conduct',
    min_tier: 'sparrow',
    created: '2004-05-01',
    body: `- Your access code is issued once. It is not written down.
- Your cipher device is kept on your person. If it is lost, report through your handler and assume your code is burned.
- Seal your session when you leave the terminal. An idle terminal locks after ten minutes.
- Transmissions marked **burn** are destroyed when opened. Read them once and memorise what you need.
- Every action on this terminal is recorded.`,
  },
  {
    control_no: 'ARC-DOC-1947-0003',
    doc_type: 'MINUTES',
    region: 'GLOBAL',
    title: 'Founding Minute — On the Retirement of Open Force',
    min_tier: 'handler',
    created: '1947-03-11',
    body: `**Present:** seven Archons. **Recorder:** none.

The Council resolves that open force (purges, disappearances, public trials) has become a liability. Each such act creates a martyr, a witness, and a file in some foreign service.

It is resolved that henceforth the Council will remove obstacles only by means indistinguishable from ordinary misfortune.

It is resolved that the instrument of this policy will be staffed exclusively by persons whom the world has already mourned, so that no family will search for them and no state will claim them.

It is resolved that the instrument be called SPARROW, because no one notices a sparrow.`,
  },
  {
    control_no: 'ARC-DOC-0019',
    doc_type: 'PROCEDURE',
    region: 'GLOBAL',
    title: 'Recruitment Protocol — The Already Dead',
    min_tier: 'handler',
    created: '1961-08-04',
    body: `## Eligibility

A candidate must have been **officially declared dead** by a competent authority, with the declaration accepted by next of kin, before first contact.

## Sources

- Missing in action, where remains were never recovered.
- Lost at sea, in avalanches, in collapses, in aircraft over water.
- Fires with unidentifiable remains.

## Contact

Contact is made only after the funeral. The candidate is shown the grave. Refusal is not recorded, because a refusal cannot be allowed to leave the room.`,
  },
  {
    control_no: 'ARC-DOC-0031',
    doc_type: 'PROCEDURE',
    region: 'GLOBAL',
    title: 'Expungement Procedure',
    min_tier: 'archon',
    created: '1972-02-29',
    body: `An operative may be expunged on the word of a single Archon. No reason is entered.

1. Status is set to **EXPUNGED**. Terminal access ends at once.
2. All rosters show the designation struck through. Personal fields are destroyed for every reader below Archon.
3. The designation is never reissued.
4. If the operative is still living, a directive is opened against them under ROUTINE precedence and assigned to a Sparrow from a different compartment.`,
  },
  {
    control_no: 'CBL-1962-4A7K1',
    doc_type: 'CABLE',
    region: 'WESTERN EUROPE',
    title: 'Cable — Lisbon station, courier delay',
    min_tier: 'handler',
    created: '1962-10-24',
    body: `FROM: LISBON STATION
TO: COUNCIL SECRETARIAT
PRECEDENCE: IMMEDIATE

1. Courier for package NIGHTJAR delayed by harbour closure. New arrival estimated seventy-two hours.

2. Safehouse at [[R:handler|Rua das Flores 31, third floor]] remains clean. Do not use the river entrance; it is watched by [[R|a customs officer on the Council payroll who does not know he is]].

3. Sparrow assigned is aware of delay and holding.

END OF CABLE`,
  },
  {
    control_no: 'FLD-1979-B2Q9C',
    doc_type: 'FIELD_REPORT',
    region: 'EASTERN EUROPE',
    title: 'Field report — Subject HERON, final week',
    min_tier: 'handler',
    created: '1979-03-18',
    body: `## Observation

Subject HERON kept the same route for six days: apartment, ministry, café, apartment. Walked alone after 22:00 on four of six nights.

## Approach

Sparrow [[R:handler|S-04]] took a room across the courtyard on day two. Heating in the subject's building is [[R|a coal boiler the Sparrow serviced on day five]].

## Conclusion

Subject found on day seven. Local physician recorded **carbon monoxide poisoning from a faulty boiler**. Building superintendent dismissed. No inquest.

## Assessment

Clean. Standing Order 4 satisfied.`,
  },
  {
    control_no: 'INT-1983-77DD2',
    doc_type: 'INTERCEPT',
    region: 'NORTH AMERICA',
    title: 'Intercept — telephone, journalist to editor',
    min_tier: 'archon',
    created: '1983-09-02',
    body: `**Line:** [[R|newsroom switchboard, extension 14]]
**Duration:** 4 min 12 s

> A: …the third one this year. Same county coroner, same week of the month.
> B: Coincidence isn't a story.
> A: It is if somebody's making it look like one.
> B: Bring me a name and I'll run it.

## Action

Subject opened as **WREN-83**. Directive deferred: a second accident in that county inside five years would breach Standing Order 4. Subject's editor reassigned the story within the month.`,
  },
  {
    control_no: 'PM-1991-C0F3E',
    doc_type: 'POST_MORTEM',
    region: 'MIDDLE EAST',
    title: 'Post-mortem — what nearly went wrong in Beirut',
    min_tier: 'handler',
    created: '1991-06-11',
    body: `## Summary

A conclusion recorded as **food poisoning** was nearly reopened when a second guest at the same dinner fell ill.

## What happened

The second guest had eaten from the subject's plate. [[R|The agent used was not dose-limited to one portion.]] She recovered in four days.

## Changes

1. Agents are dosed for one person, never for a dish.
2. Handlers confirm seating plans, not guest lists.
3. [[R:handler|The physician who signed both reports is now retained.]]`,
  },
  {
    control_no: 'BUD-2004-11A08',
    doc_type: 'BUDGET',
    region: 'GLOBAL',
    title: 'Budget note — fiscal year, operations line',
    min_tier: 'archon',
    created: '2004-01-05',
    body: `There is no SPARROW budget. These are the places the money is not.

| Line | Carried as | Amount |
|---|---|---|
| Safehouses | Property maintenance, three holding companies | [[R|4.1 million]] |
| Travel | Conference attendance, two NGOs | [[R|2.7 million]] |
| Medical | Retainers, four private clinics | [[R|1.9 million]] |
| Silence | Settlements, insurance | [[R|unquantified]] |

Reconciled by the Archon for finance. No copy leaves this terminal.`,
  },
  {
    control_no: 'ASM-2026-9KD3M',
    doc_type: 'ASSESSMENT',
    region: 'GLOBAL',
    title: 'Threat assessment — open-source investigators',
    min_tier: 'sparrow',
    created: '2026-08-14',
    body: `## Finding

Amateur investigators now correlate deaths across jurisdictions faster than any state service. They use public obituaries, flight data and photographs posted by strangers.

## Risk

Medium and rising. Standing Order 4's five-year rule is no longer enough when the whole world is one search box.

## Recommendation

- Widen the rule to **ten years and three hundred kilometres**.
- Prefer causes with no photograph: illness over accident.
- [[R:handler|Handlers will review every cover narrative against public search before approval.]]`,
  },
]
