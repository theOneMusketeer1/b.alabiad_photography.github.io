import { biomeFor, generateWorld } from "./terrain"
import type {
  Cell,
  Creature,
  CreatureKind,
  SimState,
  Tool,
  WorldConfig,
} from "./types"

const LAND_BIOMES = new Set(["shore", "grass", "forest", "desert", "rock", "snow"])

function idx(width: number, x: number, y: number) {
  return y * width + x
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v))
}

function randRange(min: number, max: number) {
  return min + Math.random() * (max - min)
}

export function createSimulation(config: WorldConfig): SimState {
  const cells = generateWorld(config)
  const creatures: Creature[] = []
  let nextId = 1

  const spawn = (kind: CreatureKind, x: number, y: number, energy = 1) => {
    creatures.push({
      id: nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      energy,
      age: 0,
      heading: Math.random() * Math.PI * 2,
    })
  }

  for (let i = 0; i < config.width * config.height; i++) {
    const cell = cells[i]
    const x = i % config.width
    const y = Math.floor(i / config.width)
    if (cell.biome === "grass" || cell.biome === "forest") {
      if (Math.random() < 0.018) spawn("grazer", x + 0.5, y + 0.5, randRange(0.6, 1))
      if (Math.random() < 0.004) spawn("hunter", x + 0.5, y + 0.5, randRange(0.7, 1))
    }
    if ((cell.biome === "ocean" || cell.biome === "deep") && Math.random() < 0.01) {
      spawn("fish", x + 0.5, y + 0.5, randRange(0.5, 1))
    }
  }

  return {
    cells,
    creatures,
    time: Math.random() * 24,
    dayLength: 90,
    paused: false,
    speed: 1,
    seed: config.seed,
    nextId,
  }
}

function cellAt(state: SimState, width: number, height: number, x: number, y: number): Cell | null {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return null
  return state.cells[idx(width, ix, iy)]
}

function nearestPrey(
  hunters: Creature[],
  prey: Creature[],
  maxDist: number,
): Map<number, Creature> {
  const map = new Map<number, Creature>()
  for (const h of hunters) {
    let best: Creature | null = null
    let bestD = maxDist * maxDist
    for (const p of prey) {
      const dx = p.x - h.x
      const dy = p.y - h.y
      const d = dx * dx + dy * dy
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    if (best) map.set(h.id, best)
  }
  return map
}

export function stepSimulation(
  state: SimState,
  width: number,
  height: number,
  dt: number,
) {
  if (state.paused) return

  const scaled = dt * state.speed
  state.time = (state.time + (scaled / state.dayLength) * 24) % 24

  // Slow climate drift and plant growth
  for (let i = 0; i < state.cells.length; i++) {
    const cell = state.cells[i]
    if (LAND_BIOMES.has(cell.biome)) {
      cell.moisture = clamp(cell.moisture + (Math.random() - 0.48) * 0.002 * scaled, 0, 1)
      cell.temp = clamp(cell.temp + (Math.random() - 0.5) * 0.0015 * scaled, 0, 1)
      if (cell.biome === "grass" || cell.biome === "forest" || cell.biome === "shore") {
        cell.fertility = clamp(
          cell.fertility + cell.moisture * 0.004 * scaled - 0.0008 * scaled,
          0,
          1,
        )
      }
      cell.biome = biomeFor(cell.height, cell.moisture, cell.temp)
    }
  }

  const grazers = state.creatures.filter((c) => c.kind === "grazer")
  const hunters = state.creatures.filter((c) => c.kind === "hunter")
  const fish = state.creatures.filter((c) => c.kind === "fish")
  const preyMap = nearestPrey(hunters, grazers, 10)

  const dayFactor = dayBrightness(state.time)
  const alive: Creature[] = []
  const births: Creature[] = []

  for (const c of state.creatures) {
    c.age += scaled
    const cell = cellAt(state, width, height, c.x, c.y)
    if (!cell) continue

    if (c.kind === "fish") {
      if (cell.biome !== "ocean" && cell.biome !== "deep" && cell.biome !== "shore") {
        c.energy -= 0.3 * scaled
      } else {
        c.energy = clamp(c.energy + 0.02 * scaled, 0, 1.4)
      }
      c.heading += randRange(-1.2, 1.2) * scaled
      const speed = 1.4 + Math.sin(c.age * 2) * 0.2
      c.vx = Math.cos(c.heading) * speed
      c.vy = Math.sin(c.heading) * speed
    } else if (c.kind === "grazer") {
      if (!LAND_BIOMES.has(cell.biome) || cell.biome === "deep" || cell.biome === "ocean") {
        c.energy -= 0.25 * scaled
      } else {
        const bite = Math.min(0.05 * scaled, cell.fertility)
        cell.fertility = clamp(cell.fertility - bite * 1.4, 0, 1)
        c.energy = clamp(c.energy + bite * 2.2 - 0.018 * scaled, 0, 1.6)
        if (dayFactor < 0.25) c.energy -= 0.01 * scaled
      }
      c.heading += randRange(-0.9, 0.9) * scaled
      const speed = 1.1 + (1 - c.energy) * 0.4
      c.vx = Math.cos(c.heading) * speed
      c.vy = Math.sin(c.heading) * speed
      if (c.energy > 1.25 && Math.random() < 0.01 * scaled) {
        births.push(makeCreature(state, "grazer", c.x + randRange(-1, 1), c.y + randRange(-1, 1), 0.55))
        c.energy -= 0.45
      }
    } else {
      const prey = preyMap.get(c.id)
      if (prey) {
        const dx = prey.x - c.x
        const dy = prey.y - c.y
        const dist = Math.hypot(dx, dy) || 1
        c.heading = Math.atan2(dy, dx)
        c.vx = (dx / dist) * 2.1
        c.vy = (dy / dist) * 2.1
        if (dist < 0.85) {
          c.energy = clamp(c.energy + 0.55, 0, 1.8)
          prey.energy = -1
        }
      } else {
        c.heading += randRange(-1, 1) * scaled
        c.vx = Math.cos(c.heading) * 1.5
        c.vy = Math.sin(c.heading) * 1.5
      }
      c.energy -= 0.03 * scaled
      if (!LAND_BIOMES.has(cell.biome)) c.energy -= 0.15 * scaled
      if (c.energy > 1.35 && Math.random() < 0.006 * scaled) {
        births.push(makeCreature(state, "hunter", c.x, c.y, 0.6))
        c.energy -= 0.55
      }
    }

    c.x = clamp(c.x + c.vx * scaled, 0.2, width - 0.2)
    c.y = clamp(c.y + c.vy * scaled, 0.2, height - 0.2)

    // Soft terrain steering: keep fish wet, land animals dry
    const next = cellAt(state, width, height, c.x, c.y)
    if (next) {
      if (c.kind === "fish" && next.biome !== "ocean" && next.biome !== "deep") {
        c.heading += Math.PI * 0.6
      }
      if (c.kind !== "fish" && (next.biome === "ocean" || next.biome === "deep")) {
        c.heading += Math.PI * 0.7
        c.x = clamp(c.x - c.vx * scaled * 1.5, 0.2, width - 0.2)
        c.y = clamp(c.y - c.vy * scaled * 1.5, 0.2, height - 0.2)
      }
    }

    if (c.energy > 0 && c.age < 420) alive.push(c)
  }

  // Cap population for performance
  const capped = alive.concat(births)
  if (capped.length > 900) {
    capped.sort((a, b) => b.energy - a.energy)
    state.creatures = capped.slice(0, 900)
  } else {
    state.creatures = capped
  }

  // Keep some baseline life
  if (grazers.length < 8 && Math.random() < 0.02 * scaled) {
    const spot = randomLand(state, width, height)
    if (spot) state.creatures.push(makeCreature(state, "grazer", spot.x, spot.y, 0.8))
  }
  if (fish.length < 12 && Math.random() < 0.02 * scaled) {
    const spot = randomWater(state, width, height)
    if (spot) state.creatures.push(makeCreature(state, "fish", spot.x, spot.y, 0.7))
  }
}

function makeCreature(
  state: SimState,
  kind: CreatureKind,
  x: number,
  y: number,
  energy: number,
): Creature {
  return {
    id: state.nextId++,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    energy,
    age: 0,
    heading: Math.random() * Math.PI * 2,
  }
}

function randomLand(state: SimState, width: number, height: number) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * width)
    const y = Math.floor(Math.random() * height)
    const cell = state.cells[idx(width, x, y)]
    if (cell.biome === "grass" || cell.biome === "forest") {
      return { x: x + 0.5, y: y + 0.5 }
    }
  }
  return null
}

function randomWater(state: SimState, width: number, height: number) {
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(Math.random() * width)
    const y = Math.floor(Math.random() * height)
    const cell = state.cells[idx(width, x, y)]
    if (cell.biome === "ocean" || cell.biome === "deep") {
      return { x: x + 0.5, y: y + 0.5 }
    }
  }
  return null
}

export function dayBrightness(hour: number) {
  // Soft day curve: peak at noon, dim at night
  const angle = ((hour - 6) / 24) * Math.PI * 2
  return clamp(0.18 + Math.sin(angle) * 0.55 + 0.27, 0.12, 1)
}

export function applyTool(
  state: SimState,
  width: number,
  height: number,
  tool: Tool,
  wx: number,
  wy: number,
) {
  const ix = Math.floor(wx)
  const iy = Math.floor(wy)
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return

  const radius = tool === "rain" || tool === "warm" || tool === "cool" ? 4 : 2

  for (let y = iy - radius; y <= iy + radius; y++) {
    for (let x = ix - radius; x <= ix + radius; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const d = Math.hypot(x - ix, y - iy)
      if (d > radius) continue
      const cell = state.cells[idx(width, x, y)]
      const falloff = 1 - d / (radius + 0.01)

      if (tool === "seed" && LAND_BIOMES.has(cell.biome)) {
        cell.moisture = clamp(cell.moisture + 0.08 * falloff, 0, 1)
        cell.fertility = clamp(cell.fertility + 0.25 * falloff, 0, 1)
        cell.biome = biomeFor(cell.height, cell.moisture, cell.temp)
      }
      if (tool === "rain") {
        cell.moisture = clamp(cell.moisture + 0.12 * falloff, 0, 1)
        cell.temp = clamp(cell.temp - 0.02 * falloff, 0, 1)
        cell.biome = biomeFor(cell.height, cell.moisture, cell.temp)
      }
      if (tool === "warm") {
        cell.temp = clamp(cell.temp + 0.1 * falloff, 0, 1)
        cell.moisture = clamp(cell.moisture - 0.04 * falloff, 0, 1)
        cell.biome = biomeFor(cell.height, cell.moisture, cell.temp)
      }
      if (tool === "cool") {
        cell.temp = clamp(cell.temp - 0.1 * falloff, 0, 1)
        cell.biome = biomeFor(cell.height, cell.moisture, cell.temp)
      }
    }
  }

  if (tool === "grazer") {
    const cell = state.cells[idx(width, ix, iy)]
    if (LAND_BIOMES.has(cell.biome)) {
      state.creatures.push(makeCreature(state, "grazer", wx, wy, 1))
    }
  }
  if (tool === "hunter") {
    const cell = state.cells[idx(width, ix, iy)]
    if (LAND_BIOMES.has(cell.biome)) {
      state.creatures.push(makeCreature(state, "hunter", wx, wy, 1))
    }
  }
}

export function recount(state: SimState) {
  let grazers = 0
  let hunters = 0
  let fish = 0
  for (const c of state.creatures) {
    if (c.kind === "grazer") grazers++
    else if (c.kind === "hunter") hunters++
    else fish++
  }
  return { grazers, hunters, fish, total: state.creatures.length }
}
