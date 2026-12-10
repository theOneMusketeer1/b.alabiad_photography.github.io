import { BIOME_COLORS } from "./terrain"
import { dayBrightness } from "./simulation"
import type { SimState } from "./types"

export interface Camera {
  x: number
  y: number
  zoom: number
}

export function createTerrainBitmap(
  state: SimState,
  width: number,
  height: number,
): ImageData {
  const image = new ImageData(width, height)
  const data = image.data
  for (let i = 0; i < state.cells.length; i++) {
    const cell = state.cells[i]
    const [r0, g0, b0] = BIOME_COLORS[cell.biome]
    const shade = 0.75 + cell.height * 0.35 + cell.fertility * 0.08
    const noise = ((i * 1103515245 + 12345) >>> 16) & 15
    const r = Math.min(255, Math.max(0, r0 * shade + (noise - 7)))
    const g = Math.min(255, Math.max(0, g0 * shade + (noise - 7) * 0.6))
    const b = Math.min(255, Math.max(0, b0 * shade + (noise - 8) * 0.4))
    const o = i * 4
    data[o] = r
    data[o + 1] = g
    data[o + 2] = b
    data[o + 3] = 255
  }
  return image
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  terrainCanvas: HTMLCanvasElement,
  state: SimState,
  camera: Camera,
  worldW: number,
  worldH: number,
  now: number,
) {
  const { canvas } = ctx
  const w = canvas.width
  const h = canvas.height
  // Deep-water field so the planet reads edge-to-edge, not as a floating tile.
  ctx.fillStyle = "#061820"
  ctx.fillRect(0, 0, w, h)

  const scale = camera.zoom
  const offsetX = w / 2 - camera.x * scale
  const offsetY = h / 2 - camera.y * scale

  ctx.imageSmoothingEnabled = false
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)
  // Soft abyss beyond the generated shore
  ctx.fillStyle = "#0a2a38"
  ctx.fillRect(-worldW, -worldH, worldW * 3, worldH * 3)
  ctx.drawImage(terrainCanvas, 0, 0, worldW, worldH)

  // Fertility shimmer on rich land
  const pulse = 0.5 + Math.sin(now * 0.002) * 0.5
  for (let i = 0; i < state.cells.length; i += 7) {
    const cell = state.cells[i]
    if (cell.fertility < 0.55) continue
    if (cell.biome !== "grass" && cell.biome !== "forest") continue
    const x = i % worldW
    const y = Math.floor(i / worldW)
    ctx.fillStyle = `rgba(170, 230, 150, ${0.05 + cell.fertility * 0.08 * pulse})`
    ctx.fillRect(x, y, 1, 1)
  }

  for (const c of state.creatures) {
    if (c.kind === "fish") {
      ctx.fillStyle = `rgba(120, 210, 220, ${0.55 + c.energy * 0.3})`
      ctx.beginPath()
      ctx.ellipse(c.x, c.y, 0.35, 0.18, c.heading, 0, Math.PI * 2)
      ctx.fill()
    } else if (c.kind === "grazer") {
      ctx.fillStyle = "#f0e2b0"
      ctx.beginPath()
      ctx.arc(c.x, c.y, 0.32, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = "rgba(40, 30, 10, 0.35)"
      ctx.beginPath()
      ctx.arc(c.x + Math.cos(c.heading) * 0.15, c.y + Math.sin(c.heading) * 0.15, 0.1, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillStyle = "#d87a5c"
      ctx.beginPath()
      ctx.moveTo(c.x + Math.cos(c.heading) * 0.45, c.y + Math.sin(c.heading) * 0.45)
      ctx.lineTo(
        c.x + Math.cos(c.heading + 2.4) * 0.32,
        c.y + Math.sin(c.heading + 2.4) * 0.32,
      )
      ctx.lineTo(
        c.x + Math.cos(c.heading - 2.4) * 0.32,
        c.y + Math.sin(c.heading - 2.4) * 0.32,
      )
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.restore()

  // Atmosphere / day-night veil
  const bright = dayBrightness(state.time)
  const night = 1 - bright
  if (night > 0.05) {
    const gradient = ctx.createRadialGradient(
      w * 0.5,
      h * 0.35,
      w * 0.05,
      w * 0.5,
      h * 0.5,
      w * 0.85,
    )
    gradient.addColorStop(0, `rgba(30, 55, 80, ${night * 0.15})`)
    gradient.addColorStop(0.55, `rgba(8, 16, 28, ${night * 0.42})`)
    gradient.addColorStop(1, `rgba(2, 6, 12, ${night * 0.62})`)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, w, h)

    // Soft stars at night
    if (night > 0.45) {
      ctx.fillStyle = `rgba(232, 242, 238, ${(night - 0.45) * 0.7})`
      for (let i = 0; i < 40; i++) {
        const sx = ((i * 97 + 13) % 1000) / 1000 * w
        const sy = ((i * 57 + 29) % 1000) / 1000 * h * 0.7
        const twinkle = 0.5 + Math.sin(now * 0.001 + i) * 0.5
        ctx.globalAlpha = twinkle * (night - 0.45)
        ctx.fillRect(sx, sy, 1.5, 1.5)
      }
      ctx.globalAlpha = 1
    }
  } else {
    // Warm daylight wash
    ctx.fillStyle = `rgba(255, 220, 140, ${(bright - 0.7) * 0.08})`
    ctx.fillRect(0, 0, w, h)
  }

  // Vignette for composition
  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.85)
  vignette.addColorStop(0, "rgba(0,0,0,0)")
  vignette.addColorStop(1, "rgba(4, 12, 10, 0.45)")
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, w, h)
}

export function screenToWorld(
  camera: Camera,
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
) {
  const rect = canvas.getBoundingClientRect()
  const sx = ((clientX - rect.left) / rect.width) * canvas.width
  const sy = ((clientY - rect.top) / rect.height) * canvas.height
  return {
    x: (sx - canvas.width / 2) / camera.zoom + camera.x,
    y: (sy - canvas.height / 2) / camera.zoom + camera.y,
  }
}
