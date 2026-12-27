import { builtinSuperadmin, DEFAULT_CATEGORIES } from './builtin.js'
import { hashPassword } from './passwords.js'

// Demo accounts only; one shared scrypt hash keeps seeding fast.
const PASSWORD = hashPassword('fixflow')

const DAY = 86400000
const HOUR = 3600000

const nowMs = Date.now()

/** Age in fractional days, snapped to a working hour for anything older than a day. */
const daysAgo = (d) => {
  const t = nowMs - d * DAY
  if (d >= 1) {
    const dt = new Date(t)
    dt.setHours(9, 20, 0, 0)
    if (dt.getTime() < nowMs - 5 * 60000) return dt.getTime()
  }
  return t
}
const iso = (ms) => new Date(Math.min(ms, nowMs - 120000)).toISOString()

const ORG = {
  name: 'Northgate Property Group',
  plan: 'Business',
  reference: 'NG-9',
  slaHours: { critical: 4, high: 24, medium: 72, low: 120 }
}

// 10 requesters (U1-U10)
const REQUESTERS = [
  ['U1', 'Samiha Tabassum', 'samiha@shop.example', 'requester', 'Operations'],
  ['U2', 'Tanvir Hasan', 'tanvir@shop.example', 'requester', 'Finance'],
  ['U3', 'Nusrat Jahan', 'nusrat@shop.example', 'requester', 'People & Culture'],
  ['U4', 'Rakib Hossain', 'rakib@shop.example', 'requester', 'Facilities Desk'],
  ['U5', 'Khadijatul K. Mridha', 'khadijatul@shop.example', 'requester', 'Sales'],
  ['U6', 'Sample User 6', 'user6@shop.example', 'requester', 'HR'],
  ['U7', 'Sample User 7', 'user7@shop.example', 'requester', 'IT'],
  ['U8', 'Sample User 8', 'user8@shop.example', 'requester', 'Marketing'],
  ['U9', 'Sample User 9', 'user9@shop.example', 'requester', 'Finance'],
  ['U10', 'Sample User 10', 'user10@shop.example', 'requester', 'Operations']
].map(([id, name, email, role, department], i) => ({
  id,
  name,
  email,
  passwordHash: PASSWORD,
  role,
  department,
  skills: [],
  zone: i < 5 ? 'north' : 'south',
  available: true,
  shift: '09:00–18:00',
  createdAt: iso(nowMs - 90 * DAY)
}))

// 5 repair guys / technicians (U11-U15)
const TECHNICIANS = [
  ['U11', 'Arif Chowdhury', 'arif@shop.example', 'technician', ['hvac', 'equipment'], 'north', true, '08:00–17:00'],
  ['U12', 'Shanto Barua', 'shanto@shop.example', 'technician', ['plumbing', 'cleaning'], 'east', true, '08:00–16:00'],
  ['U13', 'Mizanur Rahman', 'mizan@shop.example', 'technician', ['doors', 'furniture', 'network'], 'north', false, '12:00–21:00'],
  ['U14', 'Farid Ahmed', 'farid@shop.example', 'technician', ['electrical', 'safety'], 'south', true, '10:00–19:00'],
  ['U15', 'Rahim Khan', 'rahim@shop.example', 'technician', ['hvac', 'plumbing'], 'north', true, '07:00–16:00']
].map(([id, name, email, role, skills, zone, available, shift], i) => ({
  id,
  name,
  email,
  passwordHash: PASSWORD,
  role,
  department: 'Repair',
  skills: skills || [],
  zone,
  available,
  shift,
  createdAt: iso(nowMs - 90 * DAY)
}))

// 1 manager (U16)
const MANAGER = {
  U16: {
    id: 'U16',
    name: 'Manager',
    email: 'manager@shop.example',
    passwordHash: PASSWORD,
    role: 'manager',
    department: 'Facilities',
    skills: [],
    zone: 'north',
    available: true,
    shift: '09:00–18:00',
    createdAt: iso(nowMs - 90 * DAY)
  }
}

// 3 admins (U17-U19)
const ADMINS = [
  ['U17', 'Admin One', 'admin1@shop.example', 'admin', 'Administration'],
  ['U18', 'Admin Two', 'admin2@shop.example', 'admin', 'Administration'],
  ['U19', 'Admin Three', 'admin3@shop.example', 'admin', 'Administration']
].map(([id, name, email, role, department], i) => ({
  id,
  name,
  email,
  passwordHash: PASSWORD,
  role,
  department,
  skills: [],
  zone: 'north',
  available: true,
  shift: '09:00–18:00',
  createdAt: iso(nowMs - 90 * DAY)
}))

// All users combined
const ALL_USERS = [...REQUESTERS, ...TECHNICIANS, MANAGER.U16, ...ADMINS]

// Categories (the same default taxonomy every installation starts with)
const CATEGORIES = DEFAULT_CATEGORIES.map((c) => ({ ...c }))

// Locations - 3-floor shop: Floor 1: 3 large halls, 2 offices, 2 washrooms; Floor 2: 4 large halls, 3 washrooms; Floor 3: mostly hall
const LOCATIONS = [
  // Floor 1: 3 large halls, 2 offices, 2 washrooms
  { id: 'LOC-1', name: 'Large Hall 1', type: 'hall', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-01' },
  { id: 'LOC-2', name: 'Large Hall 2', type: 'hall', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-02' },
  { id: 'LOC-3', name: 'Large Hall 3', type: 'hall', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-03' },
  { id: 'LOC-4', name: 'Office 1', type: 'office', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-04' },
  { id: 'LOC-5', name: 'Office 2', type: 'office', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-05' },
  { id: 'LOC-6', name: "Men's Washroom 1", type: 'washroom', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-06' },
  { id: 'LOC-7', name: "Women's Washroom 1", type: 'washroom', building: 'Shop A', floor: 'Floor 1', zone: 'north', code: 'A-F1-07' },
  // Floor 2: 4 large halls, 3 washrooms
  { id: 'LOC-8', name: 'Large Hall 4', type: 'hall', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-01' },
  { id: 'LOC-9', name: 'Large Hall 5', type: 'hall', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-02' },
  { id: 'LOC-10', name: 'Large Hall 6', type: 'hall', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-03' },
  { id: 'LOC-11', name: 'Large Hall 7', type: 'hall', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-04' },
  { id: 'LOC-12', name: "Men's Washroom 2", type: 'washroom', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-05' },
  { id: 'LOC-13', name: "Women's Washroom 2", type: 'washroom', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-06' },
  { id: 'LOC-14', name: "Washroom 3", type: 'washroom', building: 'Shop A', floor: 'Floor 2', zone: 'north', code: 'A-F2-07' },
  // Floor 3: mostly hall
  { id: 'LOC-15', name: 'Large Hall 8', type: 'hall', building: 'Shop A', floor: 'Floor 3', zone: 'north', code: 'A-F3-01' },
  { id: 'LOC-16', name: 'Large Hall 9', type: 'hall', building: 'Shop A', floor: 'Floor 3', zone: 'north', code: 'A-F3-02' },
  { id: 'LOC-17', name: 'Large Hall 10', type: 'hall', building: 'Shop A', floor: 'Floor 3', zone: 'north', code: 'A-F3-03' }
]

/* Build 1 month of tickets (30 days). Each day gets ~3-5 tickets. */
function generateTicketsForDay(dayOffset, requesters, technicians, categories, locations) {
  const tickets = []

  // Pick 3 random requesters for today
  const todayRequesters = []
  for (let i = 0; i < 3; i++) {
    const idx = Math.floor(Math.random() * requesters.length)
    todayRequesters.push(requesters[idx])
  }

  // Pick 2 technicians for today
  const todayTechnicians = []
  for (let i = 0; i < 2; i++) {
    const idx = Math.floor(Math.random() * technicians.length)
    todayTechnicians.push(technicians[idx])
  }

  // Pick 2 categories for today
  const todayCategories = []
  for (let i = 0; i < 2; i++) {
    const idx = Math.floor(Math.random() * categories.length)
    todayCategories.push(categories[idx])
  }

  // Pick 2 locations for today
  const todayLocations = []
  for (let i = 0; i < 2; i++) {
    const idx = Math.floor(Math.random() * locations.length)
    todayLocations.push(locations[idx])
  }

  // Generate 3-5 tickets
  const ticketCount = 3 + Math.floor(Math.random() * 3)

  for (let t = 0; t < ticketCount; t++) {
    const requester = todayRequesters[t % todayRequesters.length]
    const category = todayCategories[t % todayCategories.length]
    const location = todayLocations[t % todayLocations.length]
    const technician = todayTechnicians[t % todayTechnicians.length]

    // Choose severity based on probabilities: critical 10%, high 30%, medium 40%, low 20%
    const rand = Math.random()
    let severity = 'low'
    if (rand <= 0.1) severity = 'critical'
    else if (rand <= 0.4) severity = 'high'
    else if (rand <= 0.8) severity = 'medium'
    else severity = 'low'

    // Generate description based on category
    let description, title
    switch (category.slug) {
      case 'hvac':
        const hvacDescs = [
          'The AC is not cooling properly in the main area.',
          'Strange noise coming from the ventilation system.',
          'Thermostat is not responding to changes.',
          'Airflow is weak from the vents.',
          'The heater is not working in the cold room.'
        ]
        title = hvacDescs[Math.floor(Math.random() * hvacDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'electrical':
        const elecDescs = [
          'Power outlet is not working in the back room.',
          'Lights flickering in the hallway.',
          'Circuit breaker keeps tripping.',
          'Sparking sound from the panel.',
          'Emergency light not functioning.'
        ]
        title = elecDescs[Math.floor(Math.random() * elecDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'plumbing':
        const plumbingDescs = [
          'Sink is clogged and draining slowly.',
          'Water leak detected near the restroom.',
          'Toilet is not flushing properly.',
          'Hot water is not available at the sink.',
          'Pipe is leaking in the storage area.'
        ]
        title = plumbingDescs[Math.floor(Math.random() * plumbingDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'network':
        const networkDescs = [
          'Wi-Fi signal is weak in the back office.',
          'Internet connection is down completely.',
          'Printer is not connecting to the network.',
          'Access point is showing amber light.',
          'Cable connection is loose at the desk.'
        ]
        title = networkDescs[Math.floor(Math.random() * networkDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'furniture':
        const furnitureDescs = [
          'Chair leg is broken in the waiting area.',
          'Desk drawer is stuck and will not open.',
          'Table surface is damaged and needs refinishing.',
          'Cabinet door hinge is loose.',
          'Sofa cushion is torn and stuffing is coming out.'
        ]
        title = furnitureDescs[Math.floor(Math.random() * furnitureDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'doors':
        const doorsDescs = [
          'Main door closer is not engaging properly.',
          'Back storage room lock is jammed.',
          'Emergency exit sign is not illuminated.',
          'Sliding door is off its track.',
          'Door handle is wobbly and unstable.'
        ]
        title = doorsDescs[Math.floor(Math.random() * doorsDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      case 'cleaning':
        const cleaningDescs = [
          'Trash needs to be collected from the hallway.',
          'Floor is wet and needs mopping near the restroom.',
          'Windows are smudged and need cleaning.',
          'Graffiti needs to be removed from the wall.',
          'Restroom supplies are depleted.'
        ]
        title = cleaningDescs[Math.floor(Math.random() * cleaningDescs.length)]
        description = title + ' Needs attention.'
        break
      case 'safety':
        const safetyDescs = [
          'Fire extinguisher needs inspection tag.',
          'Emergency exit path is obstructed.',
          'Slip hazard present near the entrance.',
          'Safety guard is missing from the machine.',
          'Caution sign needed for wet floor.'
        ]
        title = safetyDescs[Math.floor(Math.random() * safetyDescs.length)]
        description = title + ' Needs attention.'
        break
      case 'equipment':
        const equipmentDescs = [
          'Fridge is not maintaining proper temperature.',
          'Printer is jammed and will not feed paper.',
          'Lift is not responding to calls.',
          'Motor is overheating during operation.',
          'Appliance is making unusual noises.'
        ]
        title = equipmentDescs[Math.floor(Math.random() * equipmentDescs.length)]
        description = title + ' Needs inspection and repair.'
        break
      default:
        title = 'General maintenance issue reported'
        description = 'Needs assessment and repair.'
    }

    // Create ticket
    const ticketId = `FF-${1024 + dayOffset * 10 + tickets.length}`
    const createdAt = iso(nowMs - (dayOffset * DAY) - (Math.floor(Math.random() * 24) * HOUR))
    const createdMs = Date.parse(createdAt)

    // Due time based on severity
    const dueHours = ORG.slaHours[severity] || 72
    const dueAt = new Date(createdMs + dueHours * HOUR).toISOString()

    // Determine status based on age (in days)
    const ageDays = dayOffset + 1 + (Math.floor(Math.random() * 10) / 30)
    let status
    if (ageDays < 3) {
      const statusRand = Math.random()
      if (statusRand < 0.6) status = 'reported'
      else if (statusRand < 0.8) status = 'assigned'
      else status = 'in_progress'
    } else if (ageDays < 7) {
      const statusRand = Math.random()
      if (statusRand < 0.4) status = 'reported'
      else if (statusRand < 0.7) status = 'assigned'
      else if (statusRand < 0.85) status = 'in_progress'
      else status = 'resolved'
    } else {
      const statusRand = Math.random()
      if (statusRand < 0.2) status = 'reported'
      else if (statusRand < 0.5) status = 'assigned'
      else if (statusRand < 0.7) status = 'in_progress'
      else if (statusRand < 0.85) status = 'resolved'
      else status = 'closed'
    }

    // Every ticket past "reported" has a named technician, preferring a craft match.
    const skilledPool = technicians.filter((t) => t.skills?.includes(category.slug))
    const assignee = status === 'reported'
      ? null
      : (skilledPool[Math.floor(Math.random() * skilledPool.length)] || technician)
    const assigneeId = assignee ? assignee.id : null

    // Event timestamps, kept in the past and in chronological order.
    const nextStamp = (baseIso, plusMs) => {
      const base = Date.parse(baseIso)
      return new Date(Math.max(base + 1000, Math.min(base + plusMs, Math.max(base + 1000, nowMs - 3000)))).toISOString()
    }

    const events = [{
      id: `${ticketId}-e1`,
      at: createdAt,
      actorId: requester.id,
      type: 'reported',
      from: null,
      to: 'reported',
      note: `Submitted through the portal. AI suggested ${category.name} / ${severity}.`,
      ai: { category: category.name, severity, confidence: 0.85 }
    }]
    const addEvent = (type, from, to, at, actorId, note) => {
      events.push({ id: `${ticketId}-e${events.length + 1}`, at, actorId, type, from, to, note })
      return at
    }

    let lastAt = createdAt
    if (assignee) {
      lastAt = addEvent('assigned', 'reported', 'assigned', nextStamp(lastAt, 20 * 60000), 'U16', `Assigned to ${assignee.name} (${assignee.department}).`)
    }

    let resolvedAt = null
    let closedAt = null
    if (['in_progress', 'resolved', 'closed'].includes(status)) {
      lastAt = addEvent('in_progress', 'assigned', 'in_progress', nextStamp(lastAt, 35 * 60000), assigneeId, 'Work started on site.')
    }
    if (['resolved', 'closed'].includes(status)) {
      resolvedAt = addEvent('resolved', 'in_progress', 'resolved', nextStamp(lastAt, (30 + Math.random() * 90) * 60000), assigneeId, 'Repair completed and tested.')
      lastAt = resolvedAt
    }
    if (status === 'closed') {
      closedAt = addEvent('verified', 'resolved', 'closed', nextStamp(lastAt, (20 + Math.random() * 60) * 60000), requester.id, 'Reporter verified the repair. Ticket closed.')
      lastAt = closedAt
    }

    const ticket = {
      id: ticketId,
      title,
      description,
      locationId: location.id,
      requesterId: requester.id,
      categoryId: category.id,
      categorySlug: category.slug,
      severity,
      priority: severity,
      status,
      assigneeId,
      createdAt,
      updatedAt: lastAt,
      resolvedAt,
      closedAt,
      dueAt,
      ai: {
        categorySlug: category.slug,
        categoryConfidence: 0.85 + Math.random() * 0.1,
        categorySignals: [],
        severity: severity,
        severityConfidence: 0.8 + Math.random() * 0.15,
        severityReason: `Detected ${severity} severity signals`
      },
      photoUrl: null,
      evidence: [],
      events
    }

    tickets.push(ticket)
  }

  return tickets
}

// Generate 1 month of data (30 days)
const ALL_TICKETS = []
for (let day = 0; day < 30; day++) {
  const dayTickets = generateTicketsForDay(day, REQUESTERS, TECHNICIANS, CATEGORIES, LOCATIONS)
  ALL_TICKETS.push(...dayTickets)
}

// Build the seed data
export function buildSeed() {
  return {
    org: ORG,
    users: ALL_USERS,
    categories: CATEGORIES,
    locations: LOCATIONS,
    requests: ALL_TICKETS,
    notifications: [],

    meta: {
      createdAt: new Date().toISOString(),
      version: 1,
      seededTickets: ALL_TICKETS.length
    }
  }
}

// The permanent built-in Super Admin always heads the ledger.
const SUPERADMIN = builtinSuperadmin(iso(nowMs - 90 * DAY))

// Add superadmin to ALL_USERS
ALL_USERS.unshift(SUPERADMIN)