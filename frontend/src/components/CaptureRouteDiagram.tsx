import { useId } from 'react'
import { useI18n } from '../i18n'

export type CaptureRoute = 'perimeter' | 'aisle' | 'object'
export type CaptureHeight = 'high' | 'mid' | 'low'

type Point = { x: number; y: number }

const routeNames = {
  perimeter: { zh: '沿四面墙行走，镜头朝向教室内侧', en: 'Follow the walls with the camera facing into the classroom' },
  aisle: { zh: '沿过道从 A 走到 B，转身后原路返回 A', en: 'Follow the aisle from A to B, turn, then return to A' },
  object: { zh: '绕课桌一圈，镜头始终对准课桌', en: 'Circle the desk with the camera facing it' },
}
const heights = {
  high: { reach: 58, spread: 22, zh: '高机位', en: 'High camera' },
  mid: { reach: 48, spread: 17, zh: '中机位', en: 'Mid-height camera' },
  low: { reach: 38, spread: 13, zh: '低机位', en: 'Low camera' },
}

const wallPath = 'M101 44 H349 Q374 44 374 69 V198 Q374 223 349 223 H101 Q76 223 76 198 V69 Q76 44 101 44Z'
const objectPath = 'M294 135 A69 69 0 1 1 156 135 A69 69 0 1 1 294 135Z'
const aislePath = 'M225 204 V65'

function interpolate(start: Point, end: Point, t: number): Point {
  return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
}

// The same straight runs and quadratic corners are used to draw and sample the wall route.
const wallSegments = [
  { end: { x: 349, y: 44 }, length: 248 },
  { control: { x: 374, y: 44 }, end: { x: 374, y: 69 }, length: 40.6 },
  { end: { x: 374, y: 198 }, length: 129 },
  { control: { x: 374, y: 223 }, end: { x: 349, y: 223 }, length: 40.6 },
  { end: { x: 101, y: 223 }, length: 248 },
  { control: { x: 76, y: 223 }, end: { x: 76, y: 198 }, length: 40.6 },
  { end: { x: 76, y: 69 }, length: 129 },
  { control: { x: 76, y: 44 }, end: { x: 101, y: 44 }, length: 40.6 },
]

function wallPosition(progress: number): Point {
  let remaining = progress * wallSegments.reduce((sum, segment) => sum + segment.length, 0)
  let start = { x: 101, y: 44 }
  for (const { control, end, length } of wallSegments) {
    if (remaining <= length) {
      const t = remaining / length
      if (!control) return interpolate(start, end, t)
      return interpolate(interpolate(start, control, t), interpolate(control, end, t), t)
    }
    remaining -= length
    start = end
  }
  return start
}

function turn(fraction: number) {
  return fraction * fraction * (3 - 2 * fraction) * 180
}

function cameraPose(route: CaptureRoute, progress: number) {
  if (route === 'aisle') {
    // Reserve time at each end to rotate in place, including across the loop boundary.
    let angle = -90
    let travelled = progress / 0.42
    if (progress >= 0.92) {
      travelled = 0
      angle = 90 + turn((progress - 0.92) / 0.08)
    } else if (progress >= 0.5) {
      travelled = 1 - (progress - 0.5) / 0.42
      angle = 90
    } else if (progress >= 0.42) {
      travelled = 1
      angle += turn((progress - 0.42) / 0.08)
    }
    return { x: 225, y: 204 - 139 * travelled, angle }
  }
  const theta = progress * 2 * Math.PI
  const point = route === 'perimeter'
    ? wallPosition(progress)
    : { x: 225 + 69 * Math.cos(theta), y: 135 + 69 * Math.sin(theta) }
  return { ...point, angle: Math.atan2(135 - point.y, 225 - point.x) * 180 / Math.PI }
}

function Desk({ x, y }: Point) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-9" y="5" width="18" height="13" rx="4" fill="var(--surface-alt)" />
      <path d="M-7 15H7" />
      <rect x="-18" y="-10" width="36" height="20" rx="3" fill="var(--surface)" />
      <path d="M-14 6H14" opacity=".35" />
    </g>
  )
}

const deskRows = [84, 133, 182]
const deskColumns = [122, 176, 274, 328]

export function CaptureRouteDiagram({ route, height, progress }: {
  route: CaptureRoute
  height: CaptureHeight
  progress: number
}) {
  const { lang } = useI18n()
  const id = useId()
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0
  const { x, y, angle } = cameraPose(route, p)
  const { reach, spread } = heights[height]
  const path = { perimeter: wallPath, aisle: aislePath, object: objectPath }[route]
  const view = { perimeter: '0 0 450 265', aisle: '63 23 324 215', object: '82 41 286 188' }[route]
  const completed = route === 'aisle' ? Math.min(1, p / 0.42) : p
  const returning = Math.max(0, Math.min(1, (p - 0.5) / 0.42))
  const arrows = {
    perimeter: [[190, 44, 0], [374, 138, 90], [248, 223, 180], [76, 134, -90]],
    aisle: [[225, 111, p >= 0.5 && p < 0.92 ? 90 : -90]],
    object: [[225, 66, 0], [225, 204, 180]],
  }[route]

  return (
    <svg viewBox={view} preserveAspectRatio="xMidYMid meet" width="450" height="265"
      className="capture-route-diagram" style={{ display: 'block', width: '100%', height: 'auto', aspectRatio: '450 / 265', background: 'var(--surface-alt)' }}
      role="img" aria-labelledby={id} data-route={route} data-height={height}>
      <title id={id}>{routeNames[route][lang]} · {heights[height][lang]}</title>
      <defs>
        <pattern id={id + '-floor'} width="19" height="19" patternUnits="userSpaceOnUse">
          <path d="M19 0H0V19" fill="none" stroke="var(--line)" strokeWidth=".55" />
        </pattern>
        <linearGradient id={id + '-view'} x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="var(--accent-ink)" stopOpacity=".38" />
          <stop offset="1" stopColor="var(--accent-ink)" stopOpacity=".09" />
        </linearGradient>
      </defs>
      <g strokeLinecap="round" strokeLinejoin="round">
        <rect x="42" y="16" width="366" height="231" rx="4" fill="var(--surface)" />
        <rect x="42" y="16" width="366" height="231" rx="4" fill={`url(#${id}-floor)`} />
        <g fill="none" stroke="var(--muted)">
          <path d="M95 246H43V17H407V246H129" strokeWidth="4" />
          <path d="M96 246v-32a32 32 0 0 1 32 32" strokeWidth="1.1" />
          {[72, 156].map((top) => (
            <g key={top} strokeWidth="1">
              <rect x="39" y={top} width="8" height="36" fill="var(--surface)" />
              <rect x="403" y={top} width="8" height="36" fill="var(--surface)" />
              <path d={`M43 ${top}v36 M407 ${top}v36`} />
            </g>
          ))}
          <rect x="181" y="18" width="88" height="5" rx="1" fill="var(--muted)" />
          <rect x="188" y="28" width="74" height="9" rx="2" fill="var(--surface-alt)" />
        </g>
        <g fill="none" stroke="var(--muted)" strokeWidth="1.2" opacity={route === 'object' ? 0.48 : 0.8}>
          {deskRows.flatMap(row => deskColumns.map(column => (
            (route !== 'object' || column === 122 || column === 328) &&
            <Desk key={row + ':' + column} x={column} y={row} />
          )))}
        </g>
        {route === 'object' && (
          <g stroke="var(--accent-ink)" strokeWidth="1.5">
            <Desk x={225} y={135} />
          </g>
        )}
        <g fill="none" stroke="var(--accent-ink)">
          <path d={path} strokeWidth="1.8" strokeDasharray="4 5" opacity=".6" />
          <path d={path} pathLength="1" strokeWidth="3.2" strokeDasharray={`${completed} 2`} opacity=".85" />
          {route === 'aisle' && returning > 0 && (
            <path d="M225 65V204" pathLength="1" strokeWidth="4.2" stroke="var(--text)" strokeDasharray={`${returning} 2`} />
          )}
          {arrows.map(([ax, ay, a]) => (
            <path key={ax + ':' + ay} d="m-4-4 5 4-5 4" transform={`translate(${ax} ${ay}) rotate(${a})`} strokeWidth="2.8" />
          ))}
        </g>
        {route === 'aisle' && (
          <g textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)">
            <text x="210" y="208">A</text>
            <text x="210" y="68">B</text>
          </g>
        )}
        <g data-camera="phone" data-x={x.toFixed(2)} data-y={y.toFixed(2)} data-angle={angle.toFixed(2)}
          transform={`translate(${x} ${y}) rotate(${angle})`}>
          <path d={`M3 0 L${reach} ${-spread} Q${reach + 5} 0 ${reach} ${spread}Z`}
            fill={`url(#${id}-view)`} stroke="var(--accent-ink)" strokeWidth="1" />
          <circle r="11" fill="var(--surface)" stroke="var(--accent-ink)" strokeWidth="1.5" />
          <rect x="-4.5" y="-8" width="9" height="16" rx="2.2" fill="var(--text)" />
          <circle cx="1" cy="-4.7" r="1.35" fill="var(--surface)" />
          <path d="m6-2 2.5 2L6 2" fill="none" stroke="var(--accent-ink)" strokeWidth="1.3" />
        </g>
      </g>
    </svg>
  )
}
