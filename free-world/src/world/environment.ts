import * as THREE from "three"
import { Sky } from "three/addons/objects/Sky.js"
import { Water } from "three/addons/objects/Water.js"
import type { HeightField } from "./heightmap"

export interface EnvironmentKit {
  sky: Sky
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  fill: THREE.DirectionalLight
  water: Water
  update: (timeOfDay: number, elapsed: number) => void
  sunDirection: THREE.Vector3
}

export function createEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  field: HeightField,
  waterNormals: THREE.Texture,
) {
  const sky = new Sky()
  sky.scale.setScalar(12000)
  scene.add(sky)

  const skyUniforms = sky.material.uniforms
  skyUniforms["turbidity"].value = 2.8
  skyUniforms["rayleigh"].value = 2.2
  skyUniforms["mieCoefficient"].value = 0.004
  skyUniforms["mieDirectionalG"].value = 0.85

  const sun = new THREE.DirectionalLight(0xfff1d6, 4.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 260
  sun.shadow.camera.left = -90
  sun.shadow.camera.right = 90
  sun.shadow.camera.top = 90
  sun.shadow.camera.bottom = -90
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.035
  scene.add(sun)
  scene.add(sun.target)

  const fill = new THREE.DirectionalLight(0x9ec8ff, 0.55)
  scene.add(fill)

  const hemi = new THREE.HemisphereLight(0xb9d8ff, 0x4a5a38, 0.85)
  scene.add(hemi)

  waterNormals.wrapS = waterNormals.wrapT = THREE.RepeatWrapping
  const water = new Water(
    new THREE.PlaneGeometry(field.worldSize * 2.2, field.worldSize * 2.2, 32, 32),
    {
      textureWidth: 1024,
      textureHeight: 1024,
      waterNormals,
      sunDirection: new THREE.Vector3(0.4, 0.85, 0.15),
      sunColor: 0xffffff,
      waterColor: 0x0b5a6c,
      distortionScale: 3.4,
      fog: false,
    },
  )
  water.rotation.x = -Math.PI / 2
  water.position.y = field.waterLevel
  scene.add(water)

  // Soft distance haze without painting over the sky mesh
  scene.fog = new THREE.Fog(0xc5d9e8, 90, 420)
  scene.background = null

  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const sunDirection = new THREE.Vector3()

  const update = (timeOfDay: number, elapsed: number) => {
    const angle = ((timeOfDay - 6) / 24) * Math.PI * 2
    sunDirection.set(Math.cos(angle), Math.sin(angle), Math.sin(angle * 0.25) * 0.28)
    sunDirection.y = Math.max(0.05, sunDirection.y)
    sunDirection.normalize()

    skyUniforms["sunPosition"].value.copy(sunDirection)
    sun.position.copy(sunDirection).multiplyScalar(140)
    fill.position.copy(sunDirection).multiplyScalar(-80).setY(40)

    const elevation = sunDirection.y
    const day = THREE.MathUtils.smoothstep(elevation, 0.05, 0.4)

    sun.intensity = 1.2 + day * 4.0
    sun.color.setRGB(1, 0.78 + day * 0.2, 0.55 + day * 0.35)
    hemi.intensity = 0.35 + day * 0.7
    fill.intensity = 0.25 + day * 0.4

    if (scene.fog && (scene.fog as THREE.Fog).isFog) {
      const fog = scene.fog as THREE.Fog
      fog.color.setRGB(0.55 + day * 0.25, 0.65 + day * 0.2, 0.78 + day * 0.12)
      fog.near = 70 + day * 30
      fog.far = 360 + day * 80
    }

    water.material.uniforms["time"].value = elapsed * 0.5
    water.material.uniforms["sunDirection"].value.copy(sunDirection)
    renderer.toneMappingExposure = 0.78 + day * 0.28
  }

  return { sky, sun, hemi, fill, water, update, sunDirection } satisfies EnvironmentKit
}
