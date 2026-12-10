import { createNoise2D } from "simplex-noise"

export interface HeightField {
  size: number
  worldSize: number
  heights: Float32Array
  moisture: Float32Array
  waterLevel: number
  maxHeight: number
}

function mulberry32(a: number) {
  return () => {
    let t = (a += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fbm(noise: (x: number, y: number) => number, x: number, y: number, octaves = 6) {
  let value = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    value += noise(x * freq, y * freq) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.02
  }
  return value / norm
}

export function createHeightField(seed = (Math.random() * 1e9) | 0, size = 256, worldSize = 480): HeightField {
  const rand = mulberry32(seed)
  const n1 = createNoise2D(rand)
  const n2 = createNoise2D(rand)
  const heights = new Float32Array(size * size)
  const moisture = new Float32Array(size * size)
  const maxHeight = 42
  const waterLevel = 3.6
  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const maxDist = Math.hypot(cx, cy)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1)
      const v = y / (size - 1)
      const island = Math.pow(1 - Math.min(1, Math.hypot(x - cx, y - cy) / (maxDist * 0.95)), 1.05)
      const continent =
        fbm(n1, u * 1.8 + 3.1, v * 1.8 + 1.7, 5) * 0.6 +
        fbm(n1, u * 5.5 + 20, v * 5.5, 4) * 0.2 +
        fbm(n1, u * 14, v * 14, 3) * 0.06
      let h = (continent * 0.62 + island * 0.58) * maxHeight
      // Broad beaches / shallows
      if (h < waterLevel + 4) {
        h = waterLevel - 1.2 + Math.pow(Math.max(0, h) / (waterLevel + 4), 0.85) * 6.5
      }
      const ridge = 1 - Math.abs(fbm(n2, u * 3.2, v * 3.2, 4))
      h += Math.pow(ridge, 4) * 7 * island
      // Soften overall so slopes stay grassy
      h = waterLevel + (h - waterLevel) * 0.92
      heights[y * size + x] = Math.max(0.15, h)

      moisture[y * size + x] = Math.min(
        1,
        Math.max(
          0,
          fbm(n2, u * 3.4 + 50, v * 3.4 + 12, 4) * 0.55 +
            (1 - Math.abs(h / maxHeight - 0.32)) * 0.35 +
            0.12,
        ),
      )
    }
  }

  return { size, worldSize, heights, moisture, waterLevel, maxHeight }
}

export function sampleHeight(field: HeightField, wx: number, wz: number) {
  const { size, worldSize, heights } = field
  const fx = ((wx + worldSize / 2) / worldSize) * (size - 1)
  const fz = ((wz + worldSize / 2) / worldSize) * (size - 1)
  const x0 = Math.floor(fx)
  const z0 = Math.floor(fz)
  if (x0 < 0 || z0 < 0 || x0 >= size - 1 || z0 >= size - 1) return 0
  const tx = fx - x0
  const tz = fz - z0
  const h00 = heights[z0 * size + x0]
  const h10 = heights[z0 * size + x0 + 1]
  const h01 = heights[(z0 + 1) * size + x0]
  const h11 = heights[(z0 + 1) * size + x0 + 1]
  const h0 = h00 * (1 - tx) + h10 * tx
  const h1 = h01 * (1 - tx) + h11 * tx
  return h0 * (1 - tz) + h1 * tz
}

/** Prefer a coastal overlook facing the ocean. */
export function findSpawn(field: HeightField) {
  let best: { x: number; y: number; z: number; score: number; yaw: number } | null = null
  for (let i = 0; i < 800; i++) {
    const ang = Math.random() * Math.PI * 2
    const dist = field.worldSize * (0.18 + Math.random() * 0.28)
    const wx = Math.cos(ang) * dist
    const wz = Math.sin(ang) * dist
    const h = sampleHeight(field, wx, wz)
    if (h < field.waterLevel + 1.6 || h > field.waterLevel + 8) continue
    // Face outward from island center toward deeper water
    const yaw = Math.atan2(wz, wx)
    const aheadX = wx + Math.cos(yaw) * 22
    const aheadZ = wz + Math.sin(yaw) * 22
    const aheadH = sampleHeight(field, aheadX, aheadZ)
    if (aheadH > field.waterLevel + 1.2) continue
    const score = (aheadH < field.waterLevel ? 3 : 1) + (1 - Math.abs(h - (field.waterLevel + 3)) * 0.25)
    if (!best || score > best.score) {
      best = { x: wx, y: h + 1.7, z: wz, score, yaw }
    }
  }
  if (best) return best
  return { x: 0, y: sampleHeight(field, 0, 0) + 1.7, z: 0, yaw: 0, score: 0 }
}
