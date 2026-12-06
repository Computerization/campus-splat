import { useEffect, useRef } from 'react'

type Point = [number, number]

function project(x: number, y: number, z = 0): Point {
  return [(x - y) * 0.91, (x + y) * 0.39 - z]
}

// The illustration is independent of the school's private captures.
function drawCourtyard(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  const scale = dpr * Math.min(width / 324, height / 229)
  ctx.setTransform(scale, 0, 0, scale, width * dpr * 0.51, height * dpr * 0.58)
  const style = getComputedStyle(canvas)
  const paper = style.backgroundColor
  const ink = style.color
  ctx.strokeStyle = ink
  ctx.fillStyle = ink
  ctx.lineWidth = 0.55

  // A fixed seed keeps dots in place when resizing or changing palette.
  let seed = 312
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function line(a: Point, b: Point, opacity: number) {
    ctx.globalAlpha = opacity
    ctx.beginPath()
    ctx.moveTo(...a)
    ctx.lineTo(...b)
    ctx.stroke()
  }

  function face(points: Point[]) {
    ctx.globalAlpha = 1
    ctx.fillStyle = paper
    ctx.beginPath()
    ctx.moveTo(...points[0])
    for (const p of points.slice(1)) ctx.lineTo(...p)
    ctx.closePath()
    ctx.fill()
    ctx.globalAlpha = 0.66
    ctx.stroke()
    ctx.fillStyle = ink
  }

  function building(x: number, y: number, w: number, d: number, h: number) {
    const roof = [project(x, y, h), project(x + w, y, h), project(x + w, y + d, h), project(x, y + d, h)]
    face([roof[3], roof[2], project(x + w, y + d), project(x, y + d)])
    face([roof[2], roof[1], project(x + w, y), project(x + w, y + d)])

    for (const side of ['front', 'right'] as const) {
      const length = side === 'front' ? w : d
      const facade = (a: number, z: number) => side === 'front' ? project(x + a, y + d, z) : project(x + w, y + a, z)
      for (let floor = 13; floor < h; floor += 13) line(facade(0, floor), facade(length, floor), 0.35)
      for (let a = 1; a < length; a += 1.5) {
        for (let z = 1; z < h; z += 1.5) {
          const pane = a % 10 > 2.5 && a % 10 < 8 && z % 13 > 3 && z % 13 < 10
          const density = pane ? 0.94 : side === 'front' ? 0.2 : 0.38
          if (random() > density) continue
          const [u, v] = facade(a, z)
          ctx.globalAlpha = pane ? 0.86 : 0.46
          ctx.fillRect(u + random() * 0.6, v + random() * 0.6, 1, 1)
        }
      }
    }

    face(roof)
    ctx.globalAlpha = 0.45
    for (let a = 2; a < w; a += 2) {
      for (let b = 2; b < d; b += 2) {
        if (random() > 0.33) continue
        const [u, v] = project(x + a, y + b, h)
        ctx.fillRect(u, v, 0.9, 0.9)
      }
    }
    for (let b = 4; b < d; b += 6) line(project(x + 3, y + b, h), project(x + w - 3, y + b, h), 0.24)
  }

  for (let i = -144; i <= 144; i += 16) {
    line(project(-144, i), project(144, i), 0.14)
    line(project(i, -144), project(i, 144), 0.14)
  }
  building(-82, -61, 141, 27, 56)
  building(-81, -33, 28, 77, 43)
  building(34, -33, 25, 77, 43)
  building(-82, 48, 143, 20, 17)
}

export function CampusStudy() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const draw = () => drawCourtyard(el, ctx)
    const resize = new ResizeObserver(draw)
    const theme = new MutationObserver(draw)
    resize.observe(el)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    draw()
    return () => {
      resize.disconnect()
      theme.disconnect()
    }
  }, [])
  return <canvas className="campus-study" ref={canvas} aria-hidden="true" />
}
