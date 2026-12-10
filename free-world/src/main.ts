import "./style.css"
import { applyTool, createSimulation, dayBrightness, recount, stepSimulation } from "./world/simulation"
import {
  createTerrainBitmap,
  renderFrame,
  screenToWorld,
  type Camera,
} from "./world/render"
import type { Tool } from "./world/types"

const WORLD_W = 160
const WORLD_H = 100

const TOOLS: { id: Tool; label: string }[] = [
  { id: "observe", label: "Observe" },
  { id: "seed", label: "Seed" },
  { id: "rain", label: "Rain" },
  { id: "warm", label: "Warm" },
  { id: "cool", label: "Cool" },
  { id: "grazer", label: "Grazer" },
  { id: "hunter", label: "Hunter" },
]

const app = document.querySelector<HTMLDivElement>("#app")!

app.innerHTML = `
  <div class="shell">
    <canvas id="world" aria-label="Free World simulation"></canvas>
    <div class="brand">
      <h1>Free World</h1>
      <p>A living planet that runs on its own. Drag to wander, scroll to zoom, and nudge weather or life when you want.</p>
    </div>
    <div class="hint" id="hint">Drag to explore · Scroll to zoom</div>
    <div class="hud">
      <div class="panel clock">
        <div class="label">Local time</div>
        <div class="time" id="clock">12:00</div>
        <div class="meta" id="stats">Life waking up…</div>
      </div>
      <div class="panel tools" id="tools"></div>
      <div class="panel transport" id="transport"></div>
    </div>
    <div class="splash" id="splash">
      <div class="splash-card">
        <h2>Free World</h2>
        <p>Watch biomes breathe, herds wander, and night fall. You are a visitor with a few gentle tools — not a god with a checklist.</p>
        <button type="button" id="enter">Enter the world</button>
      </div>
    </div>
  </div>
`

const canvas = document.querySelector<HTMLCanvasElement>("#world")!
const ctx = canvas.getContext("2d")!
const toolsEl = document.querySelector<HTMLDivElement>("#tools")!
const transportEl = document.querySelector<HTMLDivElement>("#transport")!
const clockEl = document.querySelector<HTMLDivElement>("#clock")!
const statsEl = document.querySelector<HTMLDivElement>("#stats")!
const hintEl = document.querySelector<HTMLDivElement>("#hint")!
const splashEl = document.querySelector<HTMLDivElement>("#splash")!
const enterBtn = document.querySelector<HTMLButtonElement>("#enter")!

let seed = (Math.random() * 1e9) | 0
let state = createSimulation({ width: WORLD_W, height: WORLD_H, seed })
let tool: Tool = "observe"
let started = false

const camera: Camera = {
  x: WORLD_W / 2,
  y: WORLD_H / 2,
  zoom: 8,
}

const terrainCanvas = document.createElement("canvas")
terrainCanvas.width = WORLD_W
terrainCanvas.height = WORLD_H
const terrainCtx = terrainCanvas.getContext("2d")!
let terrainImage = createTerrainBitmap(state, WORLD_W, WORLD_H)
terrainCtx.putImageData(terrainImage, 0, 0)
let terrainDirtyTimer = 0

function rebuildWorld(nextSeed = (Math.random() * 1e9) | 0) {
  seed = nextSeed
  state = createSimulation({ width: WORLD_W, height: WORLD_H, seed })
  terrainImage = createTerrainBitmap(state, WORLD_W, WORLD_H)
  terrainCtx.putImageData(terrainImage, 0, 0)
  camera.x = WORLD_W / 2
  camera.y = WORLD_H / 2
  camera.zoom = fitZoom(1.12)
}

function fitZoom(fill = 1.08) {
  return Math.max(canvas.width / WORLD_W, canvas.height / WORLD_H) * fill
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.floor(window.innerWidth * dpr)
  canvas.height = Math.floor(window.innerHeight * dpr)
  camera.zoom = Math.max(camera.zoom, fitZoom(0.95))
}

resize()
window.addEventListener("resize", resize)

toolsEl.innerHTML = TOOLS.map(
  (t) => `<button type="button" data-tool="${t.id}" ${t.id === tool ? "class=\"active\"" : ""}>${t.label}</button>`,
).join("")

transportEl.innerHTML = `
  <button type="button" data-act="pause">Pause</button>
  <button type="button" data-act="speed">1×</button>
  <button type="button" data-act="new">New world</button>
`

const toolHints: Record<Tool, string> = {
  observe: "Drag to explore · Scroll to zoom",
  seed: "Click land to grow green cover",
  rain: "Click to soak a region",
  warm: "Click to raise temperature",
  cool: "Click to cool a region",
  grazer: "Click land to release a grazer",
  hunter: "Click land to release a hunter",
}

function setTool(next: Tool) {
  tool = next
  for (const btn of toolsEl.querySelectorAll("button")) {
    btn.classList.toggle("active", btn.getAttribute("data-tool") === tool)
  }
  hintEl.textContent = toolHints[tool]
  canvas.classList.toggle("tool-active", tool !== "observe")
}

toolsEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("button")
  if (!btn) return
  const id = btn.getAttribute("data-tool") as Tool | null
  if (id) setTool(id)
})

transportEl.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("button")
  if (!btn) return
  const act = btn.getAttribute("data-act")
  if (act === "pause") {
    state.paused = !state.paused
    btn.textContent = state.paused ? "Resume" : "Pause"
  }
  if (act === "speed") {
    state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 4 : 1
    btn.textContent = `${state.speed}×`
  }
  if (act === "new") rebuildWorld()
})

enterBtn.addEventListener("click", () => {
  started = true
  splashEl.classList.add("hide")
})

let panning = false
let lastX = 0
let lastY = 0
let painting = false

canvas.addEventListener("pointerdown", (e) => {
  if (!started) return
  canvas.setPointerCapture(e.pointerId)
  lastX = e.clientX
  lastY = e.clientY

  if (tool === "observe" || e.button === 1 || e.button === 2) {
    panning = true
    canvas.classList.add("is-panning")
    return
  }

  painting = true
  const world = screenToWorld(camera, canvas, e.clientX, e.clientY)
  applyTool(state, WORLD_W, WORLD_H, tool, world.x, world.y)
  refreshTerrain()
})

canvas.addEventListener("pointermove", (e) => {
  if (!started) return
  if (panning) {
    const dx = e.clientX - lastX
    const dy = e.clientY - lastY
    camera.x -= dx / camera.zoom
    camera.y -= dy / camera.zoom
    lastX = e.clientX
    lastY = e.clientY
    return
  }
  if (painting && (tool === "seed" || tool === "rain" || tool === "warm" || tool === "cool")) {
    const world = screenToWorld(camera, canvas, e.clientX, e.clientY)
    applyTool(state, WORLD_W, WORLD_H, tool, world.x, world.y)
    refreshTerrain()
  }
})

canvas.addEventListener("pointerup", (e) => {
  if (panning) {
    panning = false
    canvas.classList.remove("is-panning")
  }
  painting = false
  canvas.releasePointerCapture(e.pointerId)
})

canvas.addEventListener("contextmenu", (e) => e.preventDefault())

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault()
    const before = screenToWorld(camera, canvas, e.clientX, e.clientY)
    const factor = Math.exp(-e.deltaY * 0.0015)
    camera.zoom = Math.min(28, Math.max(3.5, camera.zoom * factor))
    const after = screenToWorld(camera, canvas, e.clientX, e.clientY)
    camera.x += before.x - after.x
    camera.y += before.y - after.y
  },
  { passive: false },
)

function refreshTerrain() {
  terrainImage = createTerrainBitmap(state, WORLD_W, WORLD_H)
  terrainCtx.putImageData(terrainImage, 0, 0)
}

function formatHour(t: number) {
  const h = Math.floor(t) % 24
  const m = Math.floor((t % 1) * 60)
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

function phaseName(t: number) {
  if (t < 5 || t >= 21) return "Night"
  if (t < 7) return "Dawn"
  if (t < 17) return "Day"
  if (t < 19) return "Golden hour"
  return "Dusk"
}

let last = performance.now()
let uiTimer = 0

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now

  if (started) {
    stepSimulation(state, WORLD_W, WORLD_H, dt)
    terrainDirtyTimer += dt
    if (terrainDirtyTimer > 0.75) {
      terrainDirtyTimer = 0
      refreshTerrain()
    }
  }

  renderFrame(ctx, terrainCanvas, state, camera, WORLD_W, WORLD_H, now)

  uiTimer += dt
  if (uiTimer > 0.25) {
    uiTimer = 0
    const counts = recount(state)
    clockEl.textContent = formatHour(state.time)
    const light = Math.round(dayBrightness(state.time) * 100)
    statsEl.textContent = `${phaseName(state.time)} · ${light}% light · ${counts.grazers} grazers · ${counts.hunters} hunters · ${counts.fish} fish`
  }

  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)

// Fill the first viewport with the living map
camera.zoom = fitZoom(1.12)
