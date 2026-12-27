import { useEffect, useId, useMemo, useRef, useState } from 'react'

/* =========================================================================
   Space blueprint — a small axonometric model of the estate.
   No 3D library: each building is drawn from the project's own location
   records, so floors and rooms added in Admin appear here automatically.
   ========================================================================= */

const VIEW_W = 900
const VIEW_H = 500

const B_W = 140
const B_D = 96
const SLAB = 6
const FLOOR_GAP = 40
const BASE_Z = 8
const ROOM_H = 24
const ROOM_IDLE_H = 9
const ROOM_BOX = { x: 14, y: 12, w: 112, d: 58 }

const LEFT_PAD = 82
const RIGHT_PAD = 248
const TOP_PAD = 44
const BOTTOM_PAD = 34
const SITE_PAD = 24

const COS30 = Math.cos(Math.PI / 6)
const SIN30 = 0.5

const round = (n) => Math.round(n * 10) / 10
const pad2 = (n) => String(n).padStart(2, '0')

function floorRank(floor = '') {
  const s = String(floor).trim().toLowerCase()
  if (!s) return 0
  if (s.includes('basement')) {
    const m = s.match(/\d+/)
    return -(m ? Number(m[0]) : 1)
  }
  if (s.includes('ground') || s === 'g') return 0
  const m = s.match(/-?\d+/)
  if (m) return Number(m[0])
  return 0
}

function floorShort(floor = '') {
  const s = String(floor).trim().toLowerCase()
  if (!s) return 'L'
  if (s.includes('basement')) {
    const m = s.match(/\d+/)
    const n = m ? Number(m[0]) : 1
    return `B${n}`
  }
  if (s.includes('ground') || s === 'g') return 'G'
  const m = s.match(/-?\d+/)
  if (m) return m[0]
  return s.slice(0, 2).toUpperCase()
}

function buildingLetter(name = '') {
  const cleaned = name.trim()
  const last = cleaned.match(/([a-z0-9]+)$/i)?.[1] || ''
  if (/^[a-z]$/i.test(last)) return last.toUpperCase()
  return (cleaned[0] || 'B').toUpperCase()
}

function makeFloors(locations = []) {
  const map = new Map()
  for (const loc of locations) {
    if (!map.has(loc.floor)) map.set(loc.floor, [])
    map.get(loc.floor).push(loc)
  }
  return [...map.entries()]
    .map(([name, rooms]) => ({ name, rank: floorRank(name), rooms }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
}

function preferredFloor(floors = []) {
  return floors.find((f) => f.rank === 0) || floors[0] || null
}

function roomSlots(count) {
  const n = Math.max(1, count)
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4
  const rows = Math.ceil(n / cols)
  const gap = 5
  const w = (ROOM_BOX.w - gap * (cols - 1)) / cols
  const d = (ROOM_BOX.d - gap * (rows - 1)) / rows
  return Array.from({ length: n }, (_, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x0 = ROOM_BOX.x + col * (w + gap)
    const y0 = ROOM_BOX.y + row * (d + gap)
    return { x0, y0, x1: x0 + w, y1: y0 + d }
  })
}

function wrapWords(text, maxChars, maxLines) {
  const words = String(text).trim().split(/\s+/)
  const lines = []
  let current = ''
  for (const word of words) {
    if (!current) current = word
    else if (`${current} ${word}`.length <= maxChars) current += ` ${word}`
    else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(0, maxChars - 1))}…`
    return kept
  }
  return lines
}

export function SpaceBlueprint({ locations = [], value = '', onChange, readOnly = false }) {
  const uid = useId().replace(/:/g, '')
  const gridId = `bp-grid-${uid}`
  const gridMajorId = `bp-grid-major-${uid}`
  const glowId = `bp-glow-${uid}`

  const groups = useMemo(() => {
    const map = new Map()
    for (const loc of locations) {
      if (!map.has(loc.building)) map.set(loc.building, [])
      map.get(loc.building).push(loc)
    }
    return [...map.entries()]
      .map(([name, list]) => ({ name, letter: buildingLetter(name), locations: list }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  }, [locations])

  const chosen = useMemo(() => locations.find((l) => l.id === value) || null, [locations, value])

  const stageRef = useRef(null)
  const [buildingName, setBuildingName] = useState(() => chosen?.building || groups[0]?.name || '')
  const [floorName, setFloorName] = useState(() => {
    if (chosen) return chosen.floor
    return preferredFloor(makeFloors(groups[0]?.locations || []))?.name || ''
  })

  // When the selection changes from outside (form reset, ticket load), follow it.
  useEffect(() => {
    if (!chosen) return
    setBuildingName(chosen.building)
    setFloorName(chosen.floor)
  }, [chosen?.id, chosen?.building, chosen?.floor])

  const activeBuilding = groups.find((g) => g.name === buildingName) || groups[0] || null
  const activeFloors = useMemo(() => makeFloors(activeBuilding?.locations || []), [activeBuilding])
  const activeFloor = activeFloors.find((f) => f.name === floorName)
    || (chosen && chosen.building === activeBuilding?.name ? activeFloors.find((f) => f.name === chosen.floor) : null)
    || preferredFloor(activeFloors)
    || null

  // On narrow screens the plate can be panned sideways; keep the active room centred.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let frame = 0
    const centre = () => {
      if (stage.scrollWidth <= stage.clientWidth + 2) return
      const focus = stage.querySelector('.bp-room--selected') || stage.querySelector('.bp-room--idle')
      if (!focus) return
      const stageRect = stage.getBoundingClientRect()
      const focusRect = focus.getBoundingClientRect()
      const middle = focusRect.left - stageRect.left + stage.scrollLeft + focusRect.width / 2
      stage.scrollLeft = Math.max(0, Math.round(middle - stage.clientWidth / 2))
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(centre)
    }
    schedule()
    let observer
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule)
      observer.observe(stage)
    }
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [buildingName, floorName, value, activeFloors.length])

  const selectBuilding = (group) => {
    if (readOnly || !activeBuilding || group.name === activeBuilding.name) return
    const floors = makeFloors(group.locations)
    const stillHere = group.locations.some((l) => l.id === value)
    const nextFloor = stillHere ? floors.find((f) => f.name === chosen?.floor) : preferredFloor(floors)
    setBuildingName(group.name)
    setFloorName(nextFloor?.name || floors[0]?.name || '')
    if (value && !stillHere) onChange?.('')
  }

  const selectFloor = (floor) => {
    if (readOnly || !activeFloor || floor.name === activeFloor.name) return
    setFloorName(floor.name)
    if (value && !floor.rooms.some((l) => l.id === value)) onChange?.('')
  }

  const pickRoom = (loc) => {
    if (readOnly) return
    setBuildingName(loc.building)
    setFloorName(loc.floor)
    onChange?.(loc.id)
  }

  if (!activeBuilding || !activeFloor) return null

  const levels = activeFloors.length
  const selIdx = activeFloors.indexOf(activeFloor)
  const zAt = (i) => BASE_Z + i * FLOOR_GAP
  const maxZ = zAt(levels - 1) + ROOM_H
  const zone = activeBuilding.locations[0]?.zone || 'estate'

  /* ---- fit the axonometric projection into the plate ---- */
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const x of [-SITE_PAD, B_W + SITE_PAD]) {
    for (const y of [-SITE_PAD, B_D + SITE_PAD]) {
      for (const z of [0, maxZ]) {
        const u = (x - y) * COS30
        const v = (x + y) * SIN30 - z
        if (u < minU) minU = u
        if (u > maxU) maxU = u
        if (v < minV) minV = v
        if (v > maxV) maxV = v
      }
    }
  }
  const availW = VIEW_W - LEFT_PAD - RIGHT_PAD
  const availH = VIEW_H - TOP_PAD - BOTTOM_PAD
  const scale = Math.min(availW / (maxU - minU), availH / (maxV - minV))
  const tx = LEFT_PAD + (availW - (maxU - minU) * scale) / 2 - minU * scale
  const ty = TOP_PAD + (availH - (maxV - minV) * scale) / 2 - minV * scale

  const project = (x, y, z) => ({
    x: round(tx + (x - y) * COS30 * scale),
    y: round(ty + ((x + y) * SIN30 - z) * scale)
  })

  const poly = (pts) => pts.map(([x, y, z]) => {
    const p = project(x, y, z)
    return `${p.x},${p.y}`
  }).join(' ')

  const line = (x1, y1, z1, x2, y2, z2) => {
    const a = project(x1, y1, z1)
    const b = project(x2, y2, z2)
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
  }

  /* ---- sites, wireframe and levels ---- */
  const groundPad = poly([
    [-SITE_PAD, -SITE_PAD, 0],
    [B_W + SITE_PAD, -SITE_PAD, 0],
    [B_W + SITE_PAD, B_D + SITE_PAD, 0],
    [-SITE_PAD, B_D + SITE_PAD, 0]
  ])

  const gridStep = 16
  const gridX = []
  for (let x = -16; x <= B_W + 16; x += gridStep) {
    gridX.push(line(x, -16, 0, x, B_D + 16, 0))
  }
  const gridY = []
  for (let y = -16; y <= B_D + 16; y += gridStep) {
    gridY.push(line(-16, y, 0, B_W + 16, y, 0))
  }

  const zLow = BASE_Z - SLAB
  const zHigh = zAt(levels - 1) + 2
  const posts = [
    line(B_W, 0, zLow, B_W, 0, zHigh),
    line(B_W, B_D, zLow, B_W, B_D, zHigh),
    line(0, B_D, zLow, 0, B_D, zHigh)
  ]

  const slabs = activeFloors.map((floor, i) => {
    const z = zAt(i)
    const zBottom = z - SLAB
    const relation = i === selIdx ? 'is-active' : i > selIdx ? 'is-above' : 'is-below'
    const slots = roomSlots(floor.rooms.length)

    const roomNodes = floor.rooms.map((loc, idx) => {
      const slot = slots[idx]
      const isActiveFloor = i === selIdx
      const isSelected = isActiveFloor && loc.id === value
      const height = isSelected ? ROOM_H : isActiveFloor ? ROOM_IDLE_H : 4
      const zt = z + height
      const { x0, y0, x1, y1 } = slot
      const cls = isSelected
        ? 'bp-room bp-room--selected'
        : isActiveFloor
          ? 'bp-room bp-room--idle'
          : `bp-room bp-room--ghost ${i > selIdx ? 'bp-room--above' : 'bp-room--below'}`

      const faces = (
        <>
          <polygon className="bp-room-side bp-room-side--left" points={poly([[x0, y1, z], [x1, y1, z], [x1, y1, zt], [x0, y1, zt]])} />
          <polygon className="bp-room-side bp-room-side--right" points={poly([[x1, y0, z], [x1, y1, z], [x1, y1, zt], [x1, y0, zt]])} />
          <polygon className="bp-room-top" points={poly([[x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt]])} />
        </>
      )

      if (!isActiveFloor) {
        return (
          <g key={loc.id} className={cls} aria-hidden="true">
            {faces}
          </g>
        )
      }

      const centre = project((x0 + x1) / 2, (y0 + y1) / 2, zt)
      const interactive = !readOnly
      return (
        <g
          key={loc.id}
          className={cls}
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          aria-label={interactive ? `Select ${loc.name}, ${loc.floor}, ${loc.building}` : undefined}
          aria-pressed={interactive ? isSelected : undefined}
          onClick={interactive ? () => pickRoom(loc) : undefined}
          onKeyDown={interactive ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              pickRoom(loc)
            }
          } : undefined}
        >
          <title>{loc.name} · {loc.floor} · {loc.code}</title>
          {faces}
          <g className="bp-room-badge" pointerEvents="none" aria-hidden="true">
            <rect x={centre.x - 11} y={centre.y - 8} width="22" height="16" />
            <text x={centre.x} y={centre.y + 3.2} textAnchor="middle">{pad2(idx + 1)}</text>
          </g>
        </g>
      )
    })

    return (
      <g key={floor.name} className={`bp-slab ${relation}`} aria-hidden="true">
        <polygon className="bp-slab-side" points={poly([[0, B_D, z], [B_W, B_D, z], [B_W, B_D, zBottom], [0, B_D, zBottom]])} />
        <polygon className="bp-slab-side" points={poly([[B_W, 0, z], [B_W, B_D, z], [B_W, B_D, zBottom], [B_W, 0, zBottom]])} />
        <polygon className="bp-slab-top" points={poly([[0, 0, z], [B_W, 0, z], [B_W, B_D, z], [0, B_D, z]])} />
        <polygon className="bp-slab-inset" points={poly([[7, 7, z], [B_W - 7, 7, z], [B_W - 7, B_D - 7, z], [7, B_D - 7, z]])} />

        {i <= selIdx && (
          <>
            <polyline className="bp-slab-guide" points={poly([[14, B_D - 19, z], [B_W - 14, B_D - 19, z]])} />
            <polyline className="bp-slab-guide" points={poly([[14, B_D - 9, z], [B_W - 14, B_D - 9, z]])} />
          </>
        )}

        {i === selIdx && (
          <>
            <polyline className="bp-slab-accent bp-slab-accent--soft" points={poly([[0, 0, z], [B_W, 0, z], [B_W, B_D, z], [0, B_D, z], [0, 0, z]])} />
            <polyline className="bp-slab-accent" points={poly([[B_W, 0, z], [B_W, B_D, z], [0, B_D, z]])} />
          </>
        )}

        {roomNodes}
      </g>
    )
  })

  /* ---- selected room geometry for halo + callout ---- */
  const selectedInView = activeFloor.rooms.find((l) => l.id === value) || null
  const selectedIdx = selectedInView ? activeFloor.rooms.findIndex((l) => l.id === value) : -1
  const selectedSlot = selectedIdx >= 0 ? roomSlots(activeFloor.rooms.length)[selectedIdx] : null
  const activeZ = zAt(selIdx)
  const selTop = selectedSlot ? activeZ + ROOM_H : null
  const selCentre = selectedSlot
    ? project((selectedSlot.x0 + selectedSlot.x1) / 2, (selectedSlot.y0 + selectedSlot.y1) / 2, selTop)
    : null

  let halo = null
  if (selectedSlot && selCentre) {
    const corners = [
      project(selectedSlot.x0, selectedSlot.y0, selTop),
      project(selectedSlot.x1, selectedSlot.y0, selTop),
      project(selectedSlot.x1, selectedSlot.y1, selTop),
      project(selectedSlot.x0, selectedSlot.y1, selTop)
    ]
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    const rx = (Math.max(...xs) - Math.min(...xs)) / 2 + 3
    const ry = (Math.max(...ys) - Math.min(...ys)) / 2 + 3
    halo = (
      <g className="bp-halo" aria-hidden="true">
        <ellipse className="bp-pulse" cx={selCentre.x} cy={selCentre.y} rx={rx} ry={ry} />
        <ellipse className="bp-pulse bp-pulse--late" cx={selCentre.x} cy={selCentre.y} rx={rx} ry={ry} />
      </g>
    )
  }

  /* ---- callout block (drawn inside the plate so it scales with the model) ---- */
  const boxX = VIEW_W - 236
  const boxW = 212
  const boxY = 58
  let callout
  if (selectedInView && selCentre) {
    const lines = wrapWords(selectedInView.name, 17, 2)
    const nameSize = lines.length > 1 ? 22 : 26
    const lineH = nameSize + 4
    const firstBaseline = boxY + 50
    const metaBaseline = firstBaseline + (lines.length - 1) * lineH + 28
    const boxH = metaBaseline - boxY + 20
    const anchorY = boxY + 50
    const elbowX = boxX - 24

    callout = (
      <>
        <path
          className="bp-callout-leader"
          d={`M ${selCentre.x} ${selCentre.y} L ${elbowX} ${selCentre.y} L ${boxX} ${anchorY}`}
        />
        <circle className="bp-callout-pin" cx={selCentre.x} cy={selCentre.y} r="4.2" />
        <g>
          <rect className="bp-callout-box" x={boxX} y={boxY} width={boxW} height={boxH} />
          <rect x={boxX} y={boxY} width="3" height={boxH} fill="#c33f1d" />
          <text className="bp-callout-kicker" x={boxX + 15} y={boxY + 21}>SELECTED SPACE</text>
          <text className="bp-callout-code" x={boxX + boxW - 13} y={boxY + 21} textAnchor="end">{selectedInView.code}</text>
          {lines.map((text, i) => (
            <text
              key={`${text}-${i}`}
              className="bp-callout-name"
              x={boxX + 15}
              y={firstBaseline + i * lineH}
              fontSize={nameSize}
            >
              {text}
            </text>
          ))}
          <text className="bp-callout-meta" x={boxX + 15} y={metaBaseline}>
            {selectedInView.floor.toUpperCase()} · {selectedInView.building.toUpperCase()}
          </text>
        </g>
      </>
    )
  } else {
    const boxH = 94
    callout = (
      <g>
        <rect className="bp-callout-box bp-callout-box--empty" x={boxX} y={boxY} width={boxW} height={boxH} />
        <rect x={boxX} y={boxY} width="3" height={boxH} fill="#c33f1d" opacity="0.7" />
        <text className="bp-callout-kicker" x={boxX + 15} y={boxY + 21}>NO SPACE SELECTED</text>
        <text className="bp-callout-empty" x={boxX + 15} y={boxY + 52}>Pick a room.</text>
        <text className="bp-callout-meta" x={boxX + 15} y={boxY + 74}>CLICK THE MODEL OR THE LIST</text>
      </g>
    )
  }

  const levelTags = activeFloors.map((floor, i) => {
    const p = project(0, B_D, zAt(i))
    const active = i === selIdx
    const label = floorShort(floor.name)
    return (
      <g key={floor.name} className="bp-level-tag" aria-hidden="true">
        {active ? (
          <>
            <line className="bp-level-line bp-level-line--active" x1={p.x - 8} y1={p.y} x2={p.x - 22} y2={p.y} />
            <rect x={p.x - 54} y={p.y - 9} width="28" height="18" fill="#c33f1d" />
            <text className="bp-level-text bp-level-text--active" x={p.x - 40} y={p.y + 3.6} textAnchor="middle">{label}</text>
          </>
        ) : (
          <>
            <line className="bp-level-line" x1={p.x - 8} y1={p.y} x2={p.x - 16} y2={p.y} />
            <text className="bp-level-text" x={p.x - 21} y={p.y + 3.5} textAnchor="end">{label}</text>
          </>
        )}
      </g>
    )
  })

  const floorTitle = activeFloor.name
  const spaces = activeBuilding.locations.length
  const codeLabel = chosen?.code || '—'

  return (
    <div className={`bp ${readOnly ? 'bp--readonly' : ''}`}>
      {!readOnly && groups.length > 1 && (
        <div className="bp-tabs" role="group" aria-label="Choose a building">
          {groups.map((group) => {
            const isActive = group.name === activeBuilding.name
            return (
              <button
                key={group.name}
                type="button"
                className="bp-tab"
                aria-pressed={isActive}
                onClick={() => selectBuilding(group)}
              >
                <span className="bp-tab-letter" aria-hidden="true">{group.letter}</span>
                <span className="bp-tab-text">
                  <b>{group.name}</b>
                  <small>{group.locations.length} {group.locations.length === 1 ? 'space' : 'spaces'}</small>
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="bp-stage" ref={stageRef}>
        {!readOnly && (
          <div className="bp-rail" role="group" aria-label={`Floors in ${activeBuilding.name}`}>
            {[...activeFloors].reverse().map((floor) => (
              <button
                key={floor.name}
                type="button"
                className="bp-floor-btn"
                aria-pressed={floor.name === activeFloor.name}
                aria-label={`${floor.name}, ${floor.rooms.length} ${floor.rooms.length === 1 ? 'space' : 'spaces'}`}
                title={floor.name}
                onClick={() => selectFloor(floor)}
              >
                {floorShort(floor.name)}
              </button>
            ))}
          </div>
        )}

        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="group"
          aria-label={`3D blueprint of ${activeBuilding.name}, ${floorTitle}. ${selectedInView ? `Selected room: ${selectedInView.name}.` : 'No room selected.'}`}
        >
          <defs>
            <pattern id={gridId} width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#efeae0" strokeOpacity="0.055" strokeWidth="1" />
            </pattern>
            <pattern id={gridMajorId} width="120" height="120" patternUnits="userSpaceOnUse">
              <path d="M 120 0 L 0 0 0 120" fill="none" stroke="#efeae0" strokeOpacity="0.075" strokeWidth="1" />
            </pattern>
            <radialGradient id={glowId} cx="46%" cy="48%" r="72%">
              <stop offset="0%" stopColor="#2a261b" />
              <stop offset="62%" stopColor="#17150f" />
              <stop offset="100%" stopColor="#0e0d09" />
            </radialGradient>
          </defs>

          {/* plate */}
          <rect width={VIEW_W} height={VIEW_H} fill={`url(#${glowId})`} />
          <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gridId})`} />
          <rect width={VIEW_W} height={VIEW_H} fill={`url(#${gridMajorId})`} />
          <rect x="12" y="12" width={VIEW_W - 24} height={VIEW_H - 24} fill="none" stroke="#efeae0" strokeOpacity="0.14" />
          <path d="M12 34V12h22M888 12h-22v22M12 466v22h22M888 466v22h-22" fill="none" stroke="#efeae0" strokeOpacity="0.34" strokeWidth="1.4" />

          {/* title */}
          <text className="bp-svg-title" x="84" y="34">BUILDING {activeBuilding.letter} / AXONOMETRIC</text>
          <text className="bp-svg-sub" x="84" y="50">
            {levels} {levels === 1 ? 'LEVEL' : 'LEVELS'} · {spaces} {spaces === 1 ? 'SPACE' : 'SPACES'} · {String(zone).toUpperCase()} ZONE
          </text>

          {/* site grid */}
          <g aria-hidden="true">
            <polygon className="bp-site-pad" points={groundPad} />
            {gridX.map((l, i) => <line key={`gx-${i}`} className="bp-site-grid" {...l} />)}
            {gridY.map((l, i) => <line key={`gy-${i}`} className="bp-site-grid" {...l} />)}
          </g>

          {/* tower wireframe */}
          <g aria-hidden="true">
            {posts.map((l, i) => <line key={`post-${i}`} className="bp-post" {...l} />)}
          </g>

          {/* levels and rooms */}
          {slabs}
          {halo}

          {/* floor tags */}
          {levelTags}

          {/* callout */}
          {callout}

          {/* legend */}
          <g className="bp-legend-svg" aria-hidden="true" transform={`translate(84 ${VIEW_H - 22})`}>
            <rect x="0" y="-7" width="10" height="8" fill="#e04a26" />
            <text x="15" y="0">SELECTED ROOM</text>
            <rect x="123" y="-7" width="10" height="8" fill="#e6dfd1" />
            <text x="138" y="0">SPACE ON THIS FLOOR</text>
            <line x1="280" y1="-3" x2="294" y2="-3" stroke="#efeae0" strokeOpacity="0.42" strokeDasharray="3 3" />
            <text x="300" y="0">LEVEL ABOVE</text>
          </g>

          {/* compass */}
          <g className="bp-compass" aria-hidden="true" transform={`translate(${VIEW_W - 40} ${VIEW_H - 52})`}>
            <circle r="18" fill="none" stroke="#efeae0" strokeOpacity="0.28" />
            <path d="M0 -13 L4.5 3 L0 0.8 L-4.5 3 Z" fill="#c33f1d" />
            <path d="M0 13 L3.2 3 L0 4.2 L-3.2 3 Z" fill="none" stroke="#efeae0" strokeOpacity="0.5" />
            <text y="31" textAnchor="middle">N</text>
          </g>
        </svg>
      </div>

      {!readOnly && (
        <div className="bp-foot">
          <div className="bp-foot-info" aria-live="polite">
            <span className="label">Selected space</span>
            {chosen ? (
              <>
                <p className="bp-foot-name">{chosen.name}</p>
                <p className="bp-foot-meta">
                  {chosen.building} · {chosen.floor} · <b>{codeLabel}</b>
                </p>
              </>
            ) : (
              <>
                <p className="bp-foot-name bp-foot-name--empty">No room selected</p>
                <p className="bp-foot-meta">Pick a room on the blueprint, or choose one from the floor list.</p>
              </>
            )}
          </div>

          <div className="bp-foot-rooms">
            <span className="label">Rooms on {floorTitle.toLowerCase()}</span>
            <div className="bp-chips" role="group" aria-label={`Rooms on ${floorTitle}, ${activeBuilding.name}`}>
              {activeFloor.rooms.map((loc, idx) => (
                <button
                  key={loc.id}
                  type="button"
                  className="bp-chip"
                  aria-pressed={loc.id === value}
                  onClick={() => pickRoom(loc)}
                >
                  <span className="bp-chip-num">{pad2(idx + 1)}</span>
                  <span>{loc.name}</span>
                  <span className="bp-chip-code">{loc.code}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
