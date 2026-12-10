import "./style.css"
import * as THREE from "three"
import { RGBELoader } from "three/addons/loaders/RGBELoader.js"
import { createHeightField, findSpawn, sampleHeight } from "./world/heightmap"
import { createTerrainMesh } from "./world/terrainMesh"
import { createEnvironment } from "./world/environment"
import { scatterFoliage } from "./world/foliage"
import { createFauna, updateFauna } from "./world/fauna"
import { Player } from "./player"

const app = document.querySelector<HTMLDivElement>("#app")!

app.innerHTML = `
  <div class="shell" id="shell">
    <canvas id="view"></canvas>
    <div class="crosshair" aria-hidden="true"></div>
    <div class="hud">
      <div class="panel">
        <div class="label">Local time</div>
        <div class="time" id="clock">06:30</div>
        <div class="meta" id="stats">Loading atmosphere…</div>
      </div>
    </div>
    <div class="top-hint" id="hint">WASD move · Mouse look · Shift sprint · Esc release</div>
    <div class="loader" id="loader">
      <div class="loader-card">
        <h2>Free World</h2>
        <p>Building terrain, light, and ocean…</p>
        <div class="bar"><span></span></div>
      </div>
    </div>
    <div class="splash" id="splash">
      <div class="splash-inner">
        <h1>Free World</h1>
        <p>Step into a first-person living planet — mountains, shore, forest, and sky rendered for immersion. Click to look around; walk wherever the land lets you.</p>
        <div class="actions">
          <button type="button" class="primary" id="enter">Enter first person</button>
          <button type="button" class="ghost" id="newWorld">New world</button>
        </div>
      </div>
    </div>
  </div>
`

const shell = document.querySelector<HTMLDivElement>("#shell")!
const canvas = document.querySelector<HTMLCanvasElement>("#view")!
const loaderEl = document.querySelector<HTMLDivElement>("#loader")!
const splashEl = document.querySelector<HTMLDivElement>("#splash")!
const enterBtn = document.querySelector<HTMLButtonElement>("#enter")!
const newWorldBtn = document.querySelector<HTMLButtonElement>("#newWorld")!
const clockEl = document.querySelector<HTMLDivElement>("#clock")!
const statsEl = document.querySelector<HTMLDivElement>("#stats")!

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputColorSpace = THREE.SRGBColorSpace

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 4000)
const player = new Player(camera, document.body)

let field = createHeightField()
let terrainMat: THREE.ShaderMaterial | null = null
let env: ReturnType<typeof createEnvironment> | null = null
let animals: ReturnType<typeof createFauna> = []
let worldRoot = new THREE.Group()
scene.add(worldRoot)

let timeOfDay = 7.2
let daySpeed = 0.35 // hours per real second (accelerated)
let elapsed = 0
let ready = false

function disposeObject(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.isMesh) {
      mesh.geometry?.dispose()
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of mats) mat?.dispose?.()
    }
  })
}

function configureTexture(tex: THREE.Texture, color = true) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  if (color) tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

async function loadTextures() {
  const loader = new THREE.TextureLoader()
  const [
    grass,
    grassNor,
    rock,
    rockNor,
    sand,
    sandNor,
    snow,
    waterNormals,
    bark,
    leaves,
  ] = await Promise.all([
    loader.loadAsync("/textures/grass_diff.jpg"),
    loader.loadAsync("/textures/grass_nor.jpg"),
    loader.loadAsync("/textures/rock_diff.jpg"),
    loader.loadAsync("/textures/rock_nor.jpg"),
    loader.loadAsync("/textures/sand_diff.jpg"),
    loader.loadAsync("/textures/sand_nor.jpg"),
    loader.loadAsync("/textures/snow_diff.jpg"),
    loader.loadAsync("/textures/waternormals.jpg"),
    loader.loadAsync("/textures/bark_diff.jpg"),
    loader.loadAsync("/textures/leaves_diff.jpg"),
  ])

  configureTexture(grass, true)
  configureTexture(grassNor, false)
  configureTexture(rock, true)
  configureTexture(rockNor, false)
  configureTexture(sand, true)
  configureTexture(sandNor, false)
  configureTexture(snow, true)
  configureTexture(waterNormals, false)
  configureTexture(bark, true)
  configureTexture(leaves, true)

  return { grass, grassNor, rock, rockNor, sand, sandNor, snow, waterNormals, bark, leaves }
}

let textures: Awaited<ReturnType<typeof loadTextures>> | null = null

async function loadEnvMap() {
  try {
    const rgbe = await new RGBELoader().loadAsync("/env/sky.hdr")
    rgbe.mapping = THREE.EquirectangularReflectionMapping
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envMap = pmrem.fromEquirectangular(rgbe).texture
    scene.environment = envMap
    rgbe.dispose()
    pmrem.dispose()
  } catch {
    // Sky shader still carries the look if HDR fails
  }
}

async function buildWorld(seed?: number) {
  ready = false
  loaderEl.classList.remove("hide")
  splashEl.classList.remove("hide")
  shell.classList.remove("playing")
  if (player.controls.isLocked) player.controls.unlock()

  disposeObject(worldRoot)
  while (worldRoot.children.length) worldRoot.remove(worldRoot.children[0])

  if (env) {
    scene.remove(env.sky)
    scene.remove(env.water)
    scene.remove(env.sun)
    scene.remove(env.hemi)
    scene.remove(env.fill)
    env = null
  }

  field = createHeightField(seed)
  if (!textures) textures = await loadTextures()

  const { mesh, material } = createTerrainMesh(field, textures)
  terrainMat = material
  worldRoot.add(mesh)

  env = createEnvironment(scene, renderer, field, textures.waterNormals)
  scatterFoliage(worldRoot, field, textures.bark, textures.leaves)
  animals = createFauna(worldRoot, field)

  const spawn = findSpawn(field)
  player.place(spawn.x, spawn.y, spawn.z, spawn.yaw)
  timeOfDay = 7.5

  await loadEnvMap()

  ready = true
  loaderEl.classList.add("hide")
  statsEl.textContent = "Click Enter first person to look around"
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

player.bind({
  onLock: () => {
    shell.classList.add("playing")
    splashEl.classList.add("hide")
  },
  onUnlock: () => {
    shell.classList.remove("playing")
    splashEl.classList.remove("hide")
  },
})

enterBtn.addEventListener("click", () => {
  if (!ready) return
  player.lock()
})

newWorldBtn.addEventListener("click", () => {
  void buildWorld((Math.random() * 1e9) | 0)
})

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

let last = performance.now()
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  elapsed += dt

  if (ready && env && terrainMat) {
    // Keep the planet alive on the splash and in-play
    timeOfDay = (timeOfDay + daySpeed * (player.controls.isLocked ? 1 : 0.45) * dt) % 24
    if (player.controls.isLocked) {
      player.update(dt, field)
      updateFauna(animals, field, dt)
    } else {
      updateFauna(animals, field, dt * 0.35)
    }

    env.update(timeOfDay, elapsed)
    terrainMat.uniforms.sunDir.value.copy(env.sunDirection)
    const elev = env.sunDirection.y
    const day = THREE.MathUtils.smoothstep(elev, 0.02, 0.35)
    terrainMat.uniforms.sunColor.value.setRGB(1.05, 0.88 + day * 0.12, 0.7 + day * 0.25)
    terrainMat.uniforms.ambientColor.value.setRGB(0.42 + day * 0.2, 0.5 + day * 0.18, 0.62 + day * 0.15)
    terrainMat.uniforms.exposure.value = 1.15 + day * 0.35

    // Keep sun shadow camera near player
    env.sun.target.position.copy(camera.position)
    env.sun.target.updateMatrixWorld()
    env.sun.position.copy(camera.position).addScaledVector(env.sunDirection, 120)

    const ground = sampleHeight(field, camera.position.x, camera.position.z)
    clockEl.textContent = formatHour(timeOfDay)
    statsEl.textContent = `${phaseName(timeOfDay)} · altitude ${ground.toFixed(1)}m`
  }

  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)
void buildWorld()
