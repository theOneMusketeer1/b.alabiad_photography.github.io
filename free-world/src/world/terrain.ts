import { createNoise2D } from "simplex-noise"
import type { Biome, Cell, WorldConfig } from "./types"

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fbm(
  noise: (x: number, y: number) => number,
  x: number,
  y: number,
  octaves = 5,
) {
  let value = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    value += noise(x * freq, y * freq) * amp
    norm += amp
    amp *= 0.5
    freq *= 2
  }
  return value / norm
}

export function biomeFor(height: number, moisture: number, temp: number): Biome {
  if (height < 0.28) return height < 0.18 ? "deep" : "ocean"
  if (height < 0.34) return "shore"
  if (height > 0.78) return temp < 0.38 ? "snow" : "rock"
  if (temp < 0.28 && height > 0.55) return "snow"
  if (moisture < 0.28) return "desert"
  if (moisture > 0.62 && height < 0.68) return "forest"
  return "grass"
}

export function generateWorld(config: WorldConfig): Cell[] {
  const rand = mulberry32(config.seed)
  const heightNoise = createNoise2D(rand)
  const moistNoise = createNoise2D(rand)
  const tempNoise = createNoise2D(rand)
  const { width, height } = config
  const cells: Cell[] = new Array(width * height)

  const cx = width / 2
  const cy = height / 2
  const maxDist = Math.hypot(cx, cy)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x / width
      const ny = y / height
      const island = 1 - Math.pow(Math.hypot(x - cx, y - cy) / maxDist, 1.35)
      let h =
        fbm(heightNoise, nx * 2.4 + 10, ny * 2.4 + 10) * 0.55 +
        fbm(heightNoise, nx * 6.5, ny * 6.5) * 0.2 +
        island * 0.45
      h = Math.min(1, Math.max(0, h * 0.92 + 0.04))

      let moisture =
        fbm(moistNoise, nx * 3.2 + 40, ny * 3.2 + 12) * 0.55 +
        (1 - Math.abs(h - 0.45)) * 0.25 +
        0.2
      moisture = Math.min(1, Math.max(0, moisture))

      let temp =
        0.58 -
        (h - 0.35) * 0.7 +
        fbm(tempNoise, nx * 2.1 + 70, ny * 2.1) * 0.18 +
        (1 - Math.abs(ny - 0.5) * 1.4) * 0.12
      temp = Math.min(1, Math.max(0, temp))

      const fertility =
        h > 0.34 && h < 0.72
          ? Math.min(1, moisture * 0.7 + (1 - Math.abs(temp - 0.55)) * 0.4)
          : 0

      const biome = biomeFor(h, moisture, temp)
      cells[y * width + x] = {
        height: h,
        moisture,
        temp,
        fertility,
        biome,
      }
    }
  }

  return cells
}

export const BIOME_COLORS: Record<Biome, [number, number, number]> = {
  deep: [8, 42, 58],
  ocean: [18, 84, 102],
  shore: [194, 170, 118],
  grass: [74, 132, 72],
  forest: [28, 92, 62],
  desert: [196, 156, 92],
  rock: [96, 102, 98],
  snow: [220, 230, 232],
}
