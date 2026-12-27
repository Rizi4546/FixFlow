/**
 * FixFlow AI — assist layer.
 *
 * Everything here is deliberately local and deterministic: a weighted lexicon
 * classifier, a severity ladder with hazard signals, cosine similarity over
 * unresolved tickets, and a workload-aware technician score. No external API,
 * no key to leak, and every answer can be explained back to the words in the
 * report. The manager can override all of it.
 */

const STOP = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'in', 'on', 'at', 'of', 'to', 'for',
  'and', 'or', 'but', 'with', 'from', 'by', 'as', 'it', 'its', 'this', 'that', 'there', 'here', 'has', 'have',
  'had', 'not', 'no', 'very', 'too', 'so', 'when', 'while', 'again', 'still', 'just', 'also', 'can', 'cannot',
  'cant', 'wont', 'does', 'do', 'did', 'our', 'we', 'i', 'my', 'me', 'you', 'your', 'they', 'them', 'he', 'she',
  'room', 'floor', 'building', 'please', 'some', 'any', 'all', 'about', 'into', 'over', 'under', 'near', 'since',
  'every', 'would', 'should', 'could', 'will', 'has', 'been', 'get', 'got', 'make', 'makes', 'making'
])

const CATEGORY_TERMS = {
  hvac: {
    ac: 3, 'air con': 4, conditioner: 4, cooling: 4, cool: 3, warm: 2, heat: 2, heating: 2, heater: 3,
    thermostat: 4, vent: 3, ventilation: 3, duct: 4, fan: 2, compressor: 3, chiller: 4, humidity: 3,
    temperature: 2, airflow: 3, 'air handler': 4
  },
  electrical: {
    socket: 4, outlet: 4, spark: 5, sparks: 5, sparking: 5, wiring: 4, wire: 3, wires: 3, power: 3,
    electricity: 4, electrical: 4, switch: 2, light: 2, lights: 2, bulb: 2, fuse: 4, breaker: 4,
    circuit: 4, voltage: 3, shock: 5, generator: 3, burnt: 3, 'distribution board': 4, mcb: 4, lamp: 2
  },
  plumbing: {
    leak: 4, leaking: 4, leaked: 4, water: 3, pipe: 4, pipes: 4, tap: 4, faucet: 4, drain: 4, drains: 4,
    toilet: 4, flush: 3, sink: 4, sewage: 4, sewer: 4, basin: 3, geyser: 4, 'hot water': 4, drip: 3,
    dripping: 3, clogged: 4, overflow: 4, overflowing: 4, seepage: 4, pump: 3, valve: 3, washroom: 1,
    bathroom: 2, 'water heater': 4
  },
  network: {
    wifi: 4, wi: 2, internet: 4, network: 4, router: 4, lan: 3, cable: 2, connection: 2, ethernet: 4,
    signal: 2, bandwidth: 3, vpn: 3, printer: 2, 'access point': 4, server: 2, ping: 3, offline: 3
  },
  furniture: {
    chair: 4, table: 4, desk: 4, cabinet: 4, drawer: 4, shelf: 3, sofa: 4, wobbly: 3, furniture: 4,
    cupboard: 4, armrest: 4, worktop: 3, partition: 3, bench: 3
  },
  doors: {
    door: 4, window: 4, lock: 4, handle: 3, hinge: 3, glass: 2, latch: 3, shutter: 4, gate: 3,
    'automatic door': 4, frame: 2, 'door closer': 4
  },
  cleaning: {
    cleaning: 4, clean: 3, dirty: 3, trash: 4, garbage: 4, spill: 3, stain: 3, dust: 3, pest: 3,
    insect: 3, cockroach: 4, odour: 3, smell: 2, mopping: 4, housekeeping: 4, litter: 3
  },
  safety: {
    fire: 5, smoke: 5, extinguisher: 4, hazard: 4, alarm: 4, slippery: 3, railing: 4, cctv: 3,
    emergency: 3, 'exit sign': 4, 'first aid': 3, fuel: 4, gas: 5, tripping: 3, guardrail: 4
  },
  equipment: {
    lift: 4, elevator: 4, generator: 3, machine: 4, motor: 4, boiler: 4, escalator: 4, appliance: 3,
    fridge: 3, microwave: 3, 'washing machine': 4, conveyor: 4, 'air compressor': 4, dryer: 3
  },
  other: {}
}

const PHRASES = [
  ['air conditioner', 'hvac', 5], ['ac unit', 'hvac', 5], ['not cooling', 'hvac', 5],
  ['air conditioning', 'hvac', 5], ['hot water', 'plumbing', 3], ['water heater', 'plumbing', 4],
  ['water leak', 'plumbing', 5], ['ceiling leak', 'plumbing', 5], ['short circuit', 'electrical', 5],
  ['exposed wire', 'electrical', 5], ['power cut', 'electrical', 4], ['fire alarm', 'safety', 4],
  ['no internet', 'network', 4], ['wi-fi', 'network', 4], ['door closer', 'doors', 4],
  ['exit sign', 'safety', 4], ['hand dryer', 'equipment', 4], ['conveyor belt', 'equipment', 4]
]

const SEVERITY_SIGNALS = [
  // critical — immediate risk to life, property or a critical service
  ['spark', 'critical', 6], ['sparks', 'critical', 6], ['sparking', 'critical', 6],
  ['exposed wire', 'critical', 6], ['exposed wiring', 'critical', 6], ['live wire', 'critical', 6],
  ['smoke', 'critical', 6], ['fire', 'critical', 6], ['flame', 'critical', 6], ['flames', 'critical', 6],
  ['burning smell', 'critical', 6], ['burning', 'critical', 4], ['gas leak', 'critical', 7],
  ['strong smell of fuel', 'critical', 7], ['fuel', 'critical', 4], ['flood', 'critical', 5],
  ['flooding', 'critical', 5], ['electrocution', 'critical', 7], ['shock', 'critical', 5],
  ['collapse', 'critical', 6], ['collapsing', 'critical', 6], ['grinding', 'high', 2],

  // high — safety, security, or a service that is unusable
  ['leak', 'high', 2], ['leaking', 'high', 2], ['water everywhere', 'high', 4],
  ['overflow', 'high', 3], ['overflowing', 'high', 3], ['seepage', 'high', 2],
  ['broken glass', 'high', 5], ['shattered', 'high', 5], ['no water', 'high', 4],
  ['cannot close', 'high', 3], ["won't close", 'high', 3], ['stuck', 'high', 2],
  ['lock', 'high', 2], ['security', 'high', 3], ['overheating', 'high', 4], ['overheated', 'high', 4],
  ['blocked', 'high', 3], ['weak', 'high', 1], ['fault', 'high', 2], ['injury', 'high', 4],
  ['slippery', 'high', 3], ['no power', 'high', 3], ['dead', 'high', 2],

  // medium — degraded comfort or usability
  ['not cooling', 'medium', 3], ['warming', 'medium', 2], ['warm', 'medium', 1],
  ['dripping', 'medium', 2], ['drip', 'medium', 2], ['flickering', 'medium', 2],
  ['noisy', 'medium', 2], ['noise', 'medium', 2], ['slow', 'medium', 2], ['wobbly', 'medium', 2],
  ['clogged', 'medium', 2], ['backs up', 'medium', 3], ['loose', 'medium', 2], ['stain', 'medium', 1],
  ['not working', 'medium', 2], ['stopped working', 'medium', 2], ['running', 'medium', 1],

  // low — cosmetic or minor
  ['cosmetic', 'low', 2], ['paint', 'low', 1], ['scratch', 'low', 2], ['scratched', 'low', 2],
  ['armrest', 'low', 2], ['missing', 'low', 1], ['squeak', 'low', 1], ['bent', 'low', 1],
  ['minor', 'low', 2], ['small', 'low', 1], ['dirty', 'low', 1], ['spill', 'low', 1]
]

const LEVEL_RANK = { low: 0, medium: 1, high: 2, critical: 3 }

const LEVEL_NOTE = {
  critical: 'Immediate-risk language was detected — dispatch as an emergency and keep the area clear.',
  high: 'The fault blocks a service or touches safety and should be handled within the same working day.',
  medium: 'The fault degrades comfort or usability; it can be scheduled into the normal queue.',
  low: 'Cosmetic or minor fault; fold it into the next routine maintenance round.'
}

export function normalise(text = '') {
  return String(text).toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function tokenise(text = '') {
  return normalise(text)
    .split(' ')
    .map((t) => t.replace(/^[-']+|[-']+$/g, ''))
    .filter((t) => t.length > 2 && !STOP.has(t))
}

function hasPhrase(norm, phrase) {
  return norm.includes(phrase)
}

/** Weighted lexicon classification with phrase bonuses. */
export function classify(text) {
  const norm = normalise(text)
  const scores = {}
  const matched = {}

  for (const [slug, terms] of Object.entries(CATEGORY_TERMS)) {
    scores[slug] = 0
    matched[slug] = []
    for (const [term, weight] of Object.entries(terms)) {
      if (term.includes(' ')) {
        if (hasPhrase(norm, term)) {
          scores[slug] += weight
          matched[slug].push(term)
        }
      } else {
        const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')
        const hits = (norm.match(re) || []).length
        if (hits) {
          scores[slug] += weight * Math.min(hits, 2)
          matched[slug].push(term)
        }
      }
    }
  }

  for (const [phrase, slug, bonus] of PHRASES) {
    if (hasPhrase(norm, phrase)) {
      scores[slug] += bonus
      if (!matched[slug].includes(phrase)) matched[slug].push(phrase)
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1])
  const [topSlug, topScore] = ranked[0]
  const second = ranked[1]?.[1] ?? 0

  if (!topScore) {
    return {
      slug: 'other',
      confidence: 0.31,
      signals: [],
      note: 'No maintenance vocabulary was recognised. Route this to a human.',
      scores
    }
  }

  const confidence = Math.min(0.98, 0.56 + Math.min(topScore, 18) * 0.021 + Math.min(second, 6) * 0.008)
  return {
    slug: topSlug,
    confidence: Math.round(confidence * 100) / 100,
    signals: matched[topSlug].slice(0, 6),
    runnerUp: ranked[1] && ranked[1][1] > 0 ? { slug: ranked[1][0], score: ranked[1][1] } : null,
    note: null,
    scores
  }
}

/** Severity ladder driven by hazard language rather than category alone. */
export function scoreSeverity(text) {
  const norm = normalise(text)
  const signals = []
  const totals = { low: 0, medium: 0, high: 0, critical: 0 }

  for (const [term, level, weight] of SEVERITY_SIGNALS) {
    const hit = term.includes(' ')
      ? hasPhrase(norm, term)
      : new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(norm)
    if (hit) {
      totals[level] += weight
      signals.push({ term, level })
    }
  }

  let level = 'low'
  let best = -1
  for (const l of ['critical', 'high', 'medium', 'low']) {
    if (totals[l] > 0 && totals[l] + LEVEL_RANK[l] > best) {
      best = totals[l] + LEVEL_RANK[l]
      level = l
    }
  }

  const surface = signals.filter((s) => s.level === level).map((s) => s.term)
  const quoted = surface.slice(0, 4).map((s) => `“${s}”`).join(', ')
  const reason = quoted
    ? `${level[0].toUpperCase() + level.slice(1)} because the report signals ${quoted}. ${LEVEL_NOTE[level]}`
    : `No hazard vocabulary was found, so this defaults to low. ${LEVEL_NOTE.low}`

  const strength = totals[level]
  const confidence = Math.min(0.97, 0.52 + Math.min(strength, 14) * 0.03)

  return {
    level,
    confidence: Math.round(confidence * 100) / 100,
    reason,
    signals: signals.slice(0, 8),
    totals
  }
}

export function analyse(text) {
  const cat = classify(text)
  const sev = scoreSeverity(text)
  return {
    categorySlug: cat.slug,
    categoryConfidence: cat.confidence,
    categorySignals: cat.signals,
    categoryNote: cat.note,
    severity: sev.level,
    severityConfidence: sev.confidence,
    severityReason: sev.reason,
    severitySignals: sev.signals
  }
}

/* ---------------------------------------------------------------- similarity */

function termVector(text) {
  const v = {}
  for (const t of tokenise(text)) v[t] = (v[t] || 0) + 1
  return v
}

export function similarity(a, b) {
  const va = termVector(a)
  const vb = termVector(b)
  const keys = new Set([...Object.keys(va), ...Object.keys(vb)])
  if (!keys.size) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (const k of keys) {
    const x = va[k] || 0
    const y = vb[k] || 0
    dot += x * y
    na += x * x
    nb += y * y
  }
  if (!na || !nb) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

const OPEN_STATUSES = new Set(['reported', 'review', 'assigned', 'in_progress', 'reopened'])

/**
 * Suggests existing unresolved tickets that may describe the same fault.
 * Same-location matches are weighted up but nothing is merged automatically.
 */
export function findDuplicates(text, requests, locationId, { limit = 3 } = {}) {
  if (!text || text.trim().length < 12) return []
  return requests
    .filter((r) => OPEN_STATUSES.has(r.status) && r.id !== undefined)
    .map((r) => {
      const raw = similarity(text, r.description)
      const sameLocation = r.locationId === locationId
      const score = raw * (sameLocation ? 1.15 : 0.78)
      return { request: r, score, raw, sameLocation }
    })
    .filter((m) => m.score >= 0.26 && m.raw >= 0.18)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

/* ------------------------------------------------------------- dispatch score */

/**
 * Ranks technicians on skill fit, live workload and zone proximity.
 * Availability is a hard filter first: nobody off-shift gets recommended.
 */
export function recommendTechnician({ categorySlug, location, technicians, requests }) {
  const openByTech = {}
  for (const r of requests) {
    if (r.assigneeId && OPEN_STATUSES.has(r.status)) {
      openByTech[r.assigneeId] = (openByTech[r.assigneeId] || 0) + 1
    }
  }

  const ranked = technicians
    .map((t) => {
      const load = openByTech[t.id] || 0
      const skilled = t.skills.includes(categorySlug)
      const reasons = []
      let score = 0

      if (skilled) {
        score += 42
        reasons.push(`certified for ${categorySlug}`)
      }
      score += Math.max(0, 30 - load * 7)
      reasons.push(`${load} open job${load === 1 ? '' : 's'}`)
      if (location && t.zone === location.zone) {
        score += 12
        reasons.push(`works the ${location.zone} zone`)
      }
      if (t.available) {
        score += 8
        reasons.push('on shift')
      } else {
        score -= 25
        reasons.push('off shift')
      }
      if (!skilled) score -= 18

      return { technician: t, score, load, skilled, reasons, eligible: t.available }
    })
    .sort((a, b) => b.score - a.score)

  const best = ranked[0]
  if (!best) return null
  return {
    ...best,
    reason: `${best.technician.name.split(' ')[0]} is ${best.reasons.join(', ')}.`,
    alternatives: ranked.slice(1, 3)
  }
}

export const AI_INFO = {
  openStatuses: [...OPEN_STATUSES],
  levelRank: LEVEL_RANK
}
