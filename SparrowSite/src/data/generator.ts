// Procedural ARCHON archive: thousands of in-world documents, 1947 to the present.
// Deterministic: the same seed always yields the same documents and control numbers,
// so loading twice never duplicates anything.
//
// Everything here is fiction. Subjects, names and organisations are invented; places are
// real cities used only as settings. Methods stay mundane and non-specific, as Standing
// Order 4 demands ("the story the world will tell"), never instructional.
//
// Kept free of runtime imports so Node can load it directly (supabase/scripts).

import type { DocType } from '../lib/docs'
import type { Tier } from '../lib/types'

export interface GeneratedDocument {
  control_no: string
  title: string
  body: string
  min_tier: Tier
  doc_type: DocType
  region: string
  created_at: string
  tags: string[]
}

// ---------------------------------------------------------------------------
// randomness
// ---------------------------------------------------------------------------
class Rng {
  private s: number
  constructor(seed: number) {
    this.s = seed >>> 0
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.next() * (b - a + 1))
  }
  pick<T>(xs: readonly T[]): T {
    return xs[Math.floor(this.next() * xs.length)]
  }
  chance(p: number): boolean {
    return this.next() < p
  }
  some<T>(xs: readonly T[], n: number): T[] {
    const copy = [...xs]
    const out: T[] = []
    while (out.length < n && copy.length) out.push(copy.splice(Math.floor(this.next() * copy.length), 1)[0])
    return out
  }
  hex(n: number): string {
    let s = ''
    for (let i = 0; i < n; i++) s += '0123456789ABCDEF'[Math.floor(this.next() * 16)]
    return s
  }
  weighted<T>(entries: readonly (readonly [T, number])[]): T {
    const total = entries.reduce((a, [, w]) => a + w, 0)
    let r = this.next() * total
    for (const [v, w] of entries) if ((r -= w) <= 0) return v
    return entries[entries.length - 1][0]
  }
}

// ---------------------------------------------------------------------------
// vocabulary
// ---------------------------------------------------------------------------
const CITIES: Record<string, string[]> = {
  'WESTERN EUROPE': ['Lisbon', 'Marseille', 'Antwerp', 'Geneva', 'Naples', 'Hamburg', 'Dublin', 'Bilbao', 'Rotterdam', 'Turin', 'Brest', 'Porto'],
  'EASTERN EUROPE': ['Prague', 'Budapest', 'Kraków', 'Trieste', 'Sofia', 'Riga', 'Tallinn', 'Bratislava', 'Lviv', 'Constanța'],
  'MIDDLE EAST': ['Beirut', 'Istanbul', 'Amman', 'Nicosia', 'Alexandria', 'Izmir', 'Haifa', 'Muscat'],
  AFRICA: ['Dakar', 'Lagos', 'Nairobi', 'Tangier', 'Lusaka', 'Accra', 'Mombasa', 'Luanda', 'Durban'],
  'SOUTH ASIA': ['Karachi', 'Colombo', 'Kathmandu', 'Chittagong', 'Goa', 'Lahore'],
  'EAST ASIA': ['Hong Kong', 'Manila', 'Macau', 'Busan', 'Taipei', 'Osaka', 'Saigon', 'Vladivostok'],
  'NORTH AMERICA': ['Montreal', 'Chicago', 'Baltimore', 'Vancouver', 'New Orleans', 'Halifax', 'Detroit'],
  'LATIN AMERICA': ['Valparaíso', 'Montevideo', 'Panama City', 'Caracas', 'Recife', 'Veracruz', 'Cartagena', 'Asunción'],
  OCEANIA: ['Auckland', 'Perth', 'Suva', 'Darwin', 'Hobart'],
}
const REGION_WEIGHTS: [string, number][] = [
  ['WESTERN EUROPE', 18],
  ['EASTERN EUROPE', 14],
  ['MIDDLE EAST', 11],
  ['AFRICA', 9],
  ['SOUTH ASIA', 6],
  ['EAST ASIA', 11],
  ['NORTH AMERICA', 10],
  ['LATIN AMERICA', 12],
  ['OCEANIA', 3],
  ['GLOBAL', 6],
]

const STREETS: Record<string, string[]> = {
  'WESTERN EUROPE': ['Rua das Flores', 'Rue des Tanneurs', 'Via Garibaldi', 'Kaiserstraße', 'Calle Mayor', 'Quay Street'],
  'EASTERN EUROPE': ['ulica Długa', 'Nerudova', 'Váci utca', 'Brīvības iela', 'Strada Lipscani'],
  'MIDDLE EAST': ['Rue Hamra', 'İstiklal Caddesi', 'Rainbow Street', 'Ledra Street'],
  AFRICA: ['Avenue Pompidou', 'Broad Street', 'Moi Avenue', 'Rue de la Liberté', 'Marine Parade'],
  'SOUTH ASIA': ['Galle Road', 'Mall Road', 'Durbar Marg', 'Station Road'],
  'EAST ASIA': ['Nathan Road', 'Rua da Felicidade', 'Dongdaemun-ro', 'Roxas Boulevard'],
  'NORTH AMERICA': ['Rue Saint-Denis', 'Lakeshore Drive', 'Water Street', 'Decatur Street'],
  'LATIN AMERICA': ['Calle Cerro Alegre', 'Avenida 18 de Julio', 'Rua da Aurora', 'Calle del Arsenal'],
  OCEANIA: ['Queen Street', 'Hay Street', 'Victoria Parade'],
  GLOBAL: ['Rue des Tanneurs', 'Quay Street'],
}

const CODENAMES = (
  'HERON LANTERN CINDER GLASS WICK HALCYON TALLOW MOTH SEXTANT NIGHTJAR KESTREL ORIOLE PLOVER BITTERN ' +
  'CORMORANT LAPWING MERLIN SHRIKE WAXWING DUNLIN GANNET OSPREY PIPIT RAIL SISKIN TERN WHIMBREL ' +
  'ANVIL BRAZIER CANDLE DAMPER EMBER FLINT GIMLET HASP INKWELL JIB KEEL LINTEL MANTLE NIB OAKUM ' +
  'PLUMB QUILL RUSHLIGHT SPINDLE TAPER UMBER VANE WEIR YARROW ZINC ASHLAR BALLAST CHALK DROSS ' +
  'FATHOM GABLE HALYARD ISTHMUS JETTY KILN LODESTAR MERIDIAN NADIR ORRERY PENUMBRA QUARRY RIME ' +
  'SALTPAN THRESHOLD UNDERTOW VERGE WINNOW ARGENT BRACKEN COPSE DUSK FROST GORSE HOLLOW IVY ' +
  'JUNIPER KNELL LICHEN MARROW NETTLE OCHRE PALL RUE SLATE THORN VESPER WORMWOOD SOOT TINDER'
).split(' ')

const FIRST = (
  'Ilse Tomas Marta Anton Rafael Noor Kenji Odile Bram Sabine Matteo Yara Lukas Inès Aurel Dafne Casimir Elena ' +
  'Henrik Leila Oskar Petra Rui Selma Teodor Vera Wim Zofia Ansel Brigid Cyrus Delphine Emil Farah Gideon Hana ' +
  'Ivo Jana Konrad Lidia Milo Nadia Orsolya Pavel Quentin Rosa Stellan Tamsin Ugo Viktor'
).split(' ')
const LAST = (
  'Varenko Ostrander Kaszuba Vellenbrook Morrow-Hale Dessane Quillfeather Halvorsen Marchetti Oyelaran Brandvold ' +
  'Szentes Coldwater Ferreira-Lind Achterberg Novacek Delacorte Ishikawa-Rowe Palliser Rennick Sauveterre ' +
  'Thornquist Ulmanis Vasquez-Oyre Wexley Yilmazer Zanetti Abernath Bellweather Corvelle Drummond-Pike ' +
  'Esterhazy-Lowe Fenwick Gaspardo Holmqvist Iversen-Tate Jaroslav Kettering Lindqvist Mbeki-Shaw Nordahl'
).split(' ')

/** Fictional roles; never a real office-holder. */
const ROLES = [
  'deputy minister of transport',
  'investigative reporter at a regional daily',
  'physicist on a state reactor programme',
  'union organiser at the container port',
  'central-bank economist',
  'magistrate reopening old inquests',
  'coroner with a long memory',
  'junior legislator on the intelligence committee',
  'telecommunications engineer',
  'forensic toxicologist',
  'documentary filmmaker',
  'arms broker',
  'appeals judge',
  'provincial party secretary',
  'shipping magnate',
  'data journalist',
  'pharmaceutical compliance officer',
  'satellite-imagery analyst',
  'retired police inspector',
  'insurance fraud investigator',
  'archivist at a national library',
  'biographer of a dead Archon',
  'mining-concession negotiator',
  'cryptographer at a university',
  'radio broadcaster',
  'customs director',
  'hospital records clerk',
  'genealogist',
]

/** Covers by Standing Order 4 category. Deliberately mundane and non-specific. */
const COVERS: Record<string, string[]> = {
  ACCIDENT: [
    'single-vehicle collision on a wet road at night',
    'fall from a hotel balcony during a storm',
    'drowning after a fall from a ferry rail',
    'house fire traced to an old heater',
    'carbon monoxide from a faulty boiler',
    'fall on a station stairway in the evening rush',
    'collision with a delivery van on a blind corner',
    'fall from scaffolding outside the subject’s own flat',
  ],
  ILLNESS: [
    'sudden cardiac arrest during conference travel',
    'stroke in a hotel room, found the next morning',
    'aneurysm at a family dinner',
    'rapid infection after minor dental work',
    'heart failure on a long-haul flight',
  ],
  NATURAL_CAUSES: ['died in sleep at an advanced age', 'complications of a long-known chronic condition', 'heart failure in a care home'],
  MISADVENTURE: [
    'climbing fall on a familiar route',
    'sailing accident in a squall',
    'avalanche while skiing off-piste',
    'diving accident on a wreck the subject had dived before',
    'fall while hiking alone in fog',
  ],
}

const ORIGINS = [
  'Listed killed in action',
  'Lost at sea',
  'Declared dead after an avalanche',
  'Presumed dead in a mine collapse',
  'Lost with an aircraft over water',
  'Died in a fire, remains unidentified',
  'Drowned in a flood, body not recovered',
  'Killed in a train derailment, identified by effects only',
]

interface Era {
  comms: string[]
  watch: string[]
  risk: string[]
}
function era(year: number): Era {
  if (year < 1960)
    return {
      comms: ['courier', 'telegram', 'microfilm', 'one-time pad', 'dead drop'],
      watch: ['a doorman', 'the hotel register', 'a police informer', 'the postal censor'],
      risk: ['a curious coroner', 'a foreign service with a long file', 'a newspaper morgue'],
    }
  if (year < 1980)
    return {
      comms: ['telex', 'courier', 'numbers station', 'dead drop', 'payphone'],
      watch: ['a hotel switchboard', 'a customs officer', 'the neighbourhood committee', 'a wiretap'],
      risk: ['an inquest', 'a magazine exposé', 'a parliamentary question'],
    }
  if (year < 2000)
    return {
      comms: ['fax', 'pager', 'payphone', 'courier', 'encrypted fax'],
      watch: ['CCTV at the station', 'a credit-card record', 'a hotel security camera', 'a toll-road log'],
      risk: ['DNA testing', 'a tabloid photographer', 'an insurance investigator'],
    }
  if (year < 2015)
    return {
      comms: ['encrypted email', 'burner phone', 'courier', 'steganographic image'],
      watch: ['CCTV coverage', 'mobile-phone location data', 'a licence-plate reader', 'a social-media check-in'],
      risk: ['a blogger', 'phone metadata', 'a forensic accountant'],
    }
  return {
    comms: ['ephemeral messaging', 'courier', 'air-gapped laptop', 'one-time pad (revived)'],
    watch: ['facial recognition at the airport', 'a doorbell camera', 'a ride-hail record', 'a fitness tracker'],
    risk: ['open-source investigators', 'a viral video', 'a genealogy database'],
  }
}

// ---------------------------------------------------------------------------
// generation
// ---------------------------------------------------------------------------
const TYPE_WEIGHTS: [DocType, number][] = [
  ['FIELD_REPORT', 22],
  ['CABLE', 22],
  ['INTERCEPT', 12],
  ['MEMO', 14],
  ['ASSESSMENT', 8],
  ['POST_MORTEM', 6],
  ['BUDGET', 3],
  ['MINUTES', 4],
  ['PROCEDURE', 2],
  ['BURN_NOTICE', 2],
  ['REASSIGNMENT', 2],
  ['COMMENDATION', 2],
  ['STANDING_ORDER', 1],
]
const PREFIX: Partial<Record<DocType, string>> = {
  FIELD_REPORT: 'FLD',
  CABLE: 'CBL',
  INTERCEPT: 'INT',
  MEMO: 'MEM',
  ASSESSMENT: 'ASM',
  POST_MORTEM: 'PM',
  BUDGET: 'BUD',
  MINUTES: 'MIN',
  PROCEDURE: 'PRC',
  BURN_NOTICE: 'BRN',
  REASSIGNMENT: 'RSN',
  COMMENDATION: 'CMD',
  STANDING_ORDER: 'SO',
}

const R = (t: string) => `[[R|${t}]]`
const H = (t: string) => `[[R:handler|${t}]]`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

interface Ctx {
  r: Rng
  year: number
  region: string
  city: string
  era: Era
  sparrow: string
  handler: string
  archon: string
  codename: string
  subject: string
  role: string
  /** Earlier control numbers to cite. */
  cite(): string | null
}

type Template = (c: Ctx) => { title: string; body: string; tier: Tier }

const TEMPLATES: Partial<Record<DocType, Template>> = {
  CABLE: (c) => {
    const { r } = c
    const prec = r.pick(['ROUTINE', 'PRIORITY', 'IMMEDIATE', 'FLASH'])
    const paras = r.some(
      [
        `Courier for package ${c.codename} delayed ${r.pick(['by a harbour closure', 'by a rail strike', 'at the border', 'by weather'])}. New arrival estimated ${r.pick(['forty-eight', 'seventy-two', 'ninety-six'])} hours.`,
        `Safehouse at ${H(`${r.pick(STREETS[c.region])} ${r.int(2, 140)}`)} remains clean.`,
        `Subject ${c.codename} has changed routine: ${r.pick(['now walks to work', 'has hired a driver', 'no longer lunches alone', 'has begun visiting a clinic weekly', 'travels abroad on Thursdays'])}.`,
        `Local watch is heavier than reported. Expect ${r.pick(c.era.watch)}.`,
        `${c.sparrow} is in place and holding. Contact through ${r.pick(c.era.comms)} only.`,
        `Request authority to extend the window by ${r.int(5, 30)} days. ${r.chance(0.5) ? 'A second accident in this city inside five years would breach Standing Order 4.' : 'The subject’s travel makes the current window unworkable.'}`,
        `The ${r.pick(['customs officer', 'night porter', 'records clerk', 'harbour pilot'])} on the Council payroll ${R(`(${r.pick(FIRST)} ${r.pick(LAST)})`)} reports no interest in our people.`,
        `Burn all prior traffic referencing ${c.codename}. ${r.pick(['Cipher rotation follows.', 'New pad sheets by hand.', 'Relay change at midnight Zulu.'])}`,
      ],
      r.int(2, 4),
    )
    const ref = c.cite()
    return {
      title: `Cable — ${c.city} station, ${r.pick(['courier delay', 'routine change', 'window extension', 'watch report', 'holding pattern', 'relay change', 'payroll contact'])}`,
      tier: r.weighted([
        ['sparrow', 4],
        ['handler', 4],
        ['archon', 2],
      ] as const),
      body: [
        `FROM: ${c.city.toUpperCase()} STATION`,
        `TO: ${r.pick(['COUNCIL SECRETARIAT', `HANDLER ${c.handler}`, `ARCHON ${c.archon}`])}`,
        `PRECEDENCE: ${prec}`,
        ...(ref ? [`REF: ${ref}`] : []),
        '',
        ...paras.map((p, i) => `${i + 1}. ${p}\n`),
        'END OF CABLE',
      ].join('\n'),
    }
  },

  FIELD_REPORT: (c) => {
    const { r } = c
    const cat = r.weighted([
      ['ACCIDENT', 5],
      ['ILLNESS', 4],
      ['MISADVENTURE', 2],
      ['NATURAL_CAUSES', 1],
    ] as const)
    const cover = r.pick(COVERS[cat])
    const days = r.int(4, 40)
    const clean = r.chance(0.82)
    return {
      title: `Field report — Subject ${c.codename}, ${r.pick(['final week', 'conclusion', 'approach and conclusion', 'closing report'])}`,
      tier: r.weighted([
        ['sparrow', 3],
        ['handler', 5],
        ['archon', 2],
      ] as const),
      body: `## Subject

${c.codename}: ${H(`${c.subject}`)}, ${c.role}, ${c.city}.

## Observation

Subject kept the same pattern for ${days} days: ${r.pick(['home, office, café, home', 'office, gym, office', 'ministry, club, apartment', 'newsroom, bar, newsroom'])}. ${cap(r.pick(['walked alone after dark on most nights', 'travelled by the same train each morning', 'took the same table at the same restaurant', 'drove the coast road on weekends']))}.

## Approach

${H(c.sparrow)} took ${r.pick(['a room across the courtyard', 'a job in the building', 'a seat on the same commuter service', 'a lease two streets away'])} on day ${r.int(1, Math.max(2, days - 3))}. ${R(r.pick(['Access was through the service entrance.', 'The opportunity came on the subject’s own schedule.', 'Contact was never closer than necessary.', 'The Sparrow was never seen with the subject.']))}

## Conclusion

Subject found on day ${days}. Local authorities recorded **${cover}**. ${r.pick(['No inquest.', 'Inquest returned accidental death.', 'Family declined an autopsy.', 'Coroner concurred within the day.'])}

## Assessment

${clean ? 'Clean. Standing Order 4 satisfied.' : `Not clean. ${cap(r.pick(c.era.risk))} took an interest. See post-mortem to follow.`}`,
    }
  },

  INTERCEPT: (c) => {
    const { r } = c
    const lines = r.some(
      [
        'A: …the third one this year. Same county, same month.',
        'B: Coincidence isn’t a story.',
        'A: It is if somebody’s making it look like one.',
        'B: Bring me a name and I’ll run it.',
        'A: I have a name. I don’t have a body that says anything.',
        'B: Then you don’t have a name.',
        'A: The coroner signed it in under an hour. Who does that?',
        'B: Someone who wants to go home.',
        `A: He was on the ${r.pick(['night train', 'same flight', 'same ferry'])}. I checked the manifest.`,
        'B: Don’t say any more on this line.',
        'A: Then where?',
        'B: Nowhere. Drop it.',
      ],
      r.int(3, 6),
    )
    return {
      title: `Intercept — ${r.pick(['telephone', 'radio', 'telex', 'email', 'messaging app'])}, ${c.role} to ${r.pick(['editor', 'lawyer', 'sister', 'colleague', 'unknown party'])}`,
      tier: r.chance(0.5) ? 'archon' : 'handler',
      body: `**Line:** ${R(`${r.pick(['switchboard extension', 'subscriber', 'handset', 'account'])} ${r.int(10, 9999)}`)}
**Duration:** ${r.int(1, 18)} min ${r.int(0, 59)} s
**Collected by:** ${c.city} station

${lines.map((l) => `> ${l}`).join('\n')}

## Action

Subject opened as **${c.codename}-${String(c.year).slice(2)}**. ${r.pick([
        'Directive deferred: a second accident in this county inside five years would breach Standing Order 4.',
        `Directive issued to ${H(c.sparrow)} under ROUTINE precedence.`,
        'No action. The other party lost interest within the month.',
        `Subject’s editor reassigned the story. ${R('The editor’s promotion was arranged.')}`,
        'Monitoring continues. Review in ninety days.',
      ])}`,
    }
  },

  MEMO: (c) => {
    const { r } = c
    const topic = r.pick([
      ['Relay rotation', `KESTREL remains primary. ${r.pick(['OSPREY', 'MERLIN', 'SHRIKE'])} rotates to standby on the first of the month. Stations will receive new pad sheets by ${r.pick(c.era.comms)}.`],
      ['Recruitment pipeline', `${r.int(2, 9)} candidates identified this quarter. All were declared dead by a competent authority before first contact. ${H(`${r.int(1, 3)} were refused; refusals are not recorded.`)}`],
      ['Cover narrative review', `Handlers will check every cover narrative against ${r.pick(c.era.risk)} before approval. Narratives that photograph well are rejected.`],
      ['Terminal conduct', 'Seal sessions when stepping away. Cipher devices stay on the person. Burn traffic is read once.'],
      ['Compartment hygiene', `Sparrows in ${c.region === 'GLOBAL' ? 'all regions' : c.region.toLowerCase()} will not be told the designations of Sparrows outside their compartment. ${R('Two breaches this year were traced to shared safehouses.')}`],
      ['Travel', `Operatives will route through ${r.pick(Object.values(CITIES).flat())} only when no other route exists. Conference travel remains the preferred cover.`],
      ['Medical retainers', `Retainers with ${r.int(2, 6)} private clinics renewed. ${R(`Annual cost ${r.int(1, 9)}.${r.int(0, 9)} million.`)}`],
    ] as const)
    return {
      title: `Memorandum — ${topic[0]}`,
      tier: r.weighted([
        ['sparrow', 4],
        ['handler', 4],
        ['archon', 2],
      ] as const),
      body: `**TO:** ${r.pick(['All handlers', 'All stations', `Handler ${c.handler}`, 'Archon council'])}
**FROM:** ${r.pick([`Archon ${c.archon}`, 'Council Secretariat', `Handler ${c.handler}`])}
**SUBJECT:** ${topic[0]}

${topic[1]}

${r.pick(['Acknowledge by return.', 'No acknowledgement is required.', 'Destroy after reading.', 'Questions go through your handler, not this channel.'])}`,
    }
  },

  ASSESSMENT: (c) => {
    const { r } = c
    const threat = r.pick(c.era.risk)
    return {
      title: `Threat assessment — ${threat}`,
      tier: r.chance(0.6) ? 'sparrow' : 'handler',
      body: `## Source of risk

${cap(threat)}.

## Finding

${r.pick([
        'Deaths are being correlated across jurisdictions faster than any state service could manage.',
        'Questions are being asked about coincidences in a single city.',
        'It is now possible to place a person in a room after the fact.',
        'Records are kept longer than the people who made them.',
        'Two unrelated conclusions were described in the same article as “strange”.',
      ])}

## Risk

${r.pick(['Low', 'Medium', 'Medium and rising', 'High in two regions'])}. ${r.pick(['Standing Order 4’s five-year rule is not enough on its own.', 'Our covers hold; our travel does not.', 'The weakness is pattern, not method.'])}

## Recommendation

- ${r.pick(['Widen the separation rule to ten years and three hundred kilometres.', 'Prefer causes with no photograph: illness over accident.', 'Retire any cover used twice in a decade.'])}
- ${r.pick(['Review every travel record against ' + r.pick(c.era.watch) + '.', 'Handlers will review covers against public search before approval.', 'No operative is to appear in any image, anywhere.'])}
- ${H(r.pick([`Assign ${c.sparrow} to monitor the source for six months.`, 'Budget a quiet donation to the relevant archive.', 'Open a dossier; do not open a directive.']))}`,
    }
  },

  POST_MORTEM: (c) => {
    const { r } = c
    const ref = c.cite()
    return {
      title: `Post-mortem — what nearly went wrong in ${c.city}`,
      tier: r.weighted([
        ['sparrow', 3],
        ['handler', 5],
        ['archon', 2],
      ] as const),
      body: `## Summary

A conclusion recorded as **${r.pick(Object.values(COVERS).flat())}** was nearly reopened${ref ? ` (see ${ref})` : ''}.

## What happened

${r.pick([
        'A second person fell ill at the same dinner and recovered.',
        `${cap(r.pick(c.era.watch))} placed a stranger near the scene.`,
        'The subject’s sister hired a private investigator.',
        'A local reporter noticed the same physician signed two certificates in one month.',
        'The subject had left a letter with a lawyer “in case anything happens.”',
      ])} ${R(r.pick(['The Sparrow had used the same hotel twice.', 'The handler approved the cover without checking the calendar.', 'The courier kept a receipt.']))}

## Changes

1. ${r.pick(['Seating plans are confirmed, not guest lists.', 'No hotel is used twice in five years.', 'Couriers carry nothing with a date on it.'])}
2. ${r.pick(['Handlers confirm the subject’s correspondence before the window opens.', 'Physicians are rotated.', 'Every cover is read aloud once, as a stranger would hear it.'])}
3. ${H(r.pick(['The physician who signed both reports is now retained.', 'The investigator was offered other work, and took it.', 'The lawyer’s office had a fire. No one was hurt.']))}`,
    }
  },

  BUDGET: (c) => {
    const { r } = c
    const amt = () => `${r.int(1, 9)}.${r.int(0, 9)} million`
    return {
      title: `Budget note — fiscal year ${c.year}, ${r.pick(['operations line', 'stations', 'medical and travel', 'silence'])}`,
      tier: 'archon',
      body: `There is no SPARROW budget. These are the places the money is not.

| Line | Carried as | Amount |
|---|---|---|
| Safehouses | Property maintenance, ${r.int(2, 5)} holding companies | ${R(amt())} |
| Travel | Conference attendance, ${r.int(1, 4)} foundations | ${R(amt())} |
| Medical | Retainers, ${r.int(2, 6)} private clinics | ${R(amt())} |
| Stations | ${r.pick(['Shipping agencies', 'Language schools', 'Import–export firms'])} in ${r.int(3, 9)} cities | ${R(amt())} |
| Silence | Settlements, insurance | ${R('unquantified')} |

Reconciled by Archon ${c.archon}. No copy leaves this terminal.`,
    }
  },

  MINUTES: (c) => {
    const { r } = c
    const present = r.int(4, 9)
    return {
      title: `Minutes — Council session, ${r.pick(['spring', 'summer', 'autumn', 'winter'])} ${c.year}`,
      tier: 'archon',
      body: `**Present:** ${present} Archons, including ${c.archon}. **Recorder:** none.

1. ${r.pick(['The Council reviewed the year’s conclusions. None was attributed.', 'The Council noted one conclusion that drew press interest. It did not last.', 'The Council heard the finance Archon. Nothing was written down.'])}
2. ${r.pick(['Resolved: recruitment continues only from the officially dead.', 'Resolved: no Sparrow operates in their own country of record.', 'Resolved: the five-year rule stands.'])}
3. ${R(r.pick([`Resolved: Handler ${c.handler}’s compartment is to be split.`, `Resolved: Subject ${c.codename} is not to be touched this decade.`, 'Resolved: one Archon seat remains empty. It will not be filled.']))}
4. Next session by summons. ${r.pick(['Venue to be notified by courier.', 'Same venue.', 'Venue changes.'])}`,
    }
  },

  PROCEDURE: (c) => {
    const { r } = c
    const p = r.pick([
      ['Burn-after-read traffic', ['Open once, in private.', 'Memorise what you need.', 'Do not copy, photograph or paraphrase in writing.', 'If interrupted, the message is lost; ask for a resend through your handler.']],
      ['Lost cipher device', ['Report through your handler at once.', 'Assume your access code is burned.', 'Do not attempt to sign in until a new code is issued in person.']],
      ['First contact with a candidate', ['Contact is made only after the funeral.', 'The candidate is shown the grave.', 'Refusal is not recorded.']],
      ['Station closure', ['Burn pads and traffic.', 'Abandon the safehouse lease through the holding company.', 'Staff disperse by separate routes.', H('The station chief reports to the Archon in person.')]],
      ['Handover between handlers', ['The old handler never meets the new one.', 'The Sparrow is told the new designation by burn traffic.', 'Old compartments are closed, not merged.']],
    ] as const)
    return {
      title: `Procedure — ${p[0]}`,
      tier: r.chance(0.6) ? 'sparrow' : 'handler',
      body: `${p[1].map((s, i) => `${i + 1}. ${s}`).join('\n')}

Effective ${c.year}. Supersedes all earlier guidance on this subject.`,
    }
  },

  STANDING_ORDER: (c) => {
    const { r } = c
    const n = r.int(5, 40)
    return {
      title: `Standing Order ${n} — ${r.pick(['Separation of conclusions', 'Photographs', 'Return to country of record', 'Contact with family of record', 'Use of retained physicians'])}`,
      tier: 'sparrow',
      body: `## Order

${r.pick([
        'No two conclusions in the same city within ten years, or within three hundred kilometres within five.',
        'No operative appears in any photograph, published or private. If photographed, report it.',
        'No Sparrow operates in their country of record.',
        'No Sparrow contacts the family that buried them. The family has grieved; leave them their grief.',
        'A retained physician signs no more than one certificate a year for the program.',
      ])}

Issued by Archon ${c.archon}, ${c.year}. In force until withdrawn.`,
    }
  },

  BURN_NOTICE: (c) => ({
    title: `Burn notice: ${c.sparrow}`,
    tier: 'handler',
    body: `${c.sparrow} is compromised. Effective immediately:

- No handler will acknowledge contact.
- All safehouses known to ${c.sparrow} in ${c.city} are abandoned.
- Open directives are reassigned.

Reason: ${H(c.r.pick([`photographed by ${c.r.pick(c.era.watch)}`, 'recognised by a former comrade', 'identified by a relative at a funeral', 'traffic intercepted by a foreign service']))}.`,
  }),

  REASSIGNMENT: (c) => ({
    title: `Reassignment: ${c.sparrow} to ${c.handler}`,
    tier: 'handler',
    body: `Effective on receipt, ${c.sparrow} reports to ${c.handler}. The prior compartment is closed. Do not contact your former handler.

${H(c.r.pick(['The former handler has retired.', 'The former handler was expunged.', 'The prior compartment grew too large.']))}`,
  }),

  COMMENDATION: (c) => ({
    title: `Commendation: ${c.sparrow}`,
    tier: 'handler',
    body: `${c.sparrow} — conduct beyond requirement during ${c.codename}, ${c.city}, ${c.year}.

${c.r.pick(['Entered on the record of the Council. It will not be spoken of.', 'The Council notes the patience shown. Fourteen months is not too long.', 'No one noticed. That is the commendation.'])}`,
  }),
}

/** Generate `count` documents. Same seed, same documents. */
export function generateArchive(count = 4000, seed = 1947): GeneratedDocument[] {
  const r = new Rng(seed)
  const used = new Set<string>()
  const byEra = new Map<number, string[]>()
  const out: GeneratedDocument[] = []

  // Historical roster: designations that appear in the record. A-07 (Kael) from 1951.
  const archons = ['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06', 'A-07', 'A-08', 'A-09', 'A-11']
  const handlers = Array.from({ length: 30 }, (_, i) => `H-${String(i + 1).padStart(2, '0')}`)
  const sparrows = Array.from({ length: 140 }, (_, i) => `S-${String(i + 1).padStart(2, '0')}`)

  for (let i = 0; i < count; i++) {
    // More paper in later decades.
    const year = Math.min(2026, Math.floor(1947 + Math.pow(r.next(), 0.8) * 80))
    const region = r.weighted(REGION_WEIGHTS)
    const city = region === 'GLOBAL' ? 'Secretariat' : r.pick(CITIES[region])
    const type = r.weighted(TYPE_WEIGHTS)
    const decade = Math.floor(year / 10)
    const pool = byEra.get(decade) ?? []
    const c: Ctx = {
      r,
      year,
      region,
      city,
      era: era(year),
      sparrow: r.pick(sparrows.slice(0, Math.max(10, Math.floor(((year - 1947) / 80) * sparrows.length)))),
      handler: r.pick(handlers.slice(0, Math.max(3, Math.floor(((year - 1947) / 80) * handlers.length)))),
      archon: year >= 1951 && r.chance(0.55) ? 'A-07' : r.pick(archons),
      codename: r.pick(CODENAMES),
      subject: `${r.pick(FIRST)} ${r.pick(LAST)}`,
      role: r.pick(ROLES),
      cite: () => (pool.length && r.chance(0.6) ? r.pick(pool) : null),
    }
    const t = TEMPLATES[type]!(c)
    let control = ''
    do control = `${PREFIX[type]}-${year}-${r.hex(5)}`
    while (used.has(control))
    used.add(control)
    if (type === 'FIELD_REPORT' || type === 'CABLE' || type === 'INTERCEPT') pool.push(control)
    byEra.set(decade, pool)

    // Nothing is dated after the archive's cut-off (the current year's records stop in October).
    const month = year >= 2026 ? r.int(0, 9) : r.int(0, 11)
    const day = r.int(1, 28)
    out.push({
      control_no: control,
      title: t.title,
      body: t.body,
      min_tier: t.tier,
      doc_type: type,
      region,
      created_at: new Date(Date.UTC(year, month, day, r.int(0, 23), r.int(0, 59))).toISOString(),
      tags: ['generated', `seed-${seed}`],
    })
  }
  return out
}

/** Origin line for a historical operative (used by docs that mention recruitment). */
export function originFor(designation: string): string {
  const n = Number(designation.replace(/\D/g, ''))
  return `${ORIGINS[n % ORIGINS.length]}, ${1940 + (n % 80)}.`
}
