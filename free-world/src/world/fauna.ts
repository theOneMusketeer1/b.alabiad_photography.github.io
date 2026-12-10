import * as THREE from "three"
import { sampleHeight, type HeightField } from "./heightmap"

export interface Animal {
  mesh: THREE.Group
  kind: "deer" | "bird"
  heading: number
  speed: number
  bob: number
}

function makeDeer() {
  const g = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8b6846, roughness: 0.75 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 })
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 8), bodyMat)
  body.rotation.z = Math.PI / 2
  body.position.y = 0.75
  body.castShadow = true
  g.add(body)
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.35, 4, 6), bodyMat)
  neck.position.set(0.38, 1.05, 0)
  neck.rotation.z = -0.6
  neck.castShadow = true
  g.add(neck)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), bodyMat)
  head.position.set(0.55, 1.25, 0)
  head.castShadow = true
  g.add(head)
  for (const z of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 5), darkMat)
    leg.position.set(-0.2, 0.35, z)
    leg.castShadow = true
    g.add(leg)
    const leg2 = leg.clone()
    leg2.position.x = 0.22
    g.add(leg2)
  }
  g.scale.setScalar(1.15)
  return g
}

function makeBird() {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.55 })
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), mat)
  body.scale.set(1.4, 0.8, 1)
  g.add(body)
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.03, 0.18), mat)
  wing.name = "wing"
  wing.position.y = 0.02
  g.add(wing)
  return g
}

export function createFauna(scene: THREE.Object3D, field: HeightField) {
  const animals: Animal[] = []
  for (let i = 0; i < 18; i++) {
    const mesh = makeDeer()
    let wx = 0
    let wz = 0
    let h = 0
    for (let t = 0; t < 40; t++) {
      wx = (Math.random() - 0.5) * field.worldSize * 0.55
      wz = (Math.random() - 0.5) * field.worldSize * 0.55
      h = sampleHeight(field, wx, wz)
      if (h > field.waterLevel + 1.5 && h < field.maxHeight * 0.4) break
    }
    mesh.position.set(wx, h, wz)
    scene.add(mesh)
    animals.push({
      mesh,
      kind: "deer",
      heading: Math.random() * Math.PI * 2,
      speed: 1.2 + Math.random() * 1.4,
      bob: Math.random() * Math.PI * 2,
    })
  }
  for (let i = 0; i < 12; i++) {
    const mesh = makeBird()
    const wx = (Math.random() - 0.5) * field.worldSize * 0.6
    const wz = (Math.random() - 0.5) * field.worldSize * 0.6
    const h = sampleHeight(field, wx, wz) + 8 + Math.random() * 10
    mesh.position.set(wx, h, wz)
    scene.add(mesh)
    animals.push({
      mesh,
      kind: "bird",
      heading: Math.random() * Math.PI * 2,
      speed: 4 + Math.random() * 3,
      bob: Math.random() * Math.PI * 2,
    })
  }
  return animals
}

export function updateFauna(animals: Animal[], field: HeightField, dt: number) {
  for (const a of animals) {
    a.bob += dt
    a.heading += (Math.random() - 0.5) * 0.6 * dt
    if (a.kind === "deer") {
      a.mesh.position.x += Math.cos(a.heading) * a.speed * dt
      a.mesh.position.z += Math.sin(a.heading) * a.speed * dt
      const h = sampleHeight(field, a.mesh.position.x, a.mesh.position.z)
      if (h < field.waterLevel + 0.8) a.heading += Math.PI * 0.6
      a.mesh.position.y = h
      a.mesh.rotation.y = -a.heading + Math.PI / 2
      a.mesh.position.y += Math.sin(a.bob * 6) * 0.02
    } else {
      a.mesh.position.x += Math.cos(a.heading) * a.speed * dt
      a.mesh.position.z += Math.sin(a.heading) * a.speed * dt
      a.mesh.position.y += Math.sin(a.bob * 1.5) * 0.4 * dt
      a.mesh.rotation.y = -a.heading
      const wing = a.mesh.getObjectByName("wing")
      if (wing) wing.rotation.z = Math.sin(a.bob * 10) * 0.5
    }
    const half = field.worldSize * 0.48
    a.mesh.position.x = THREE.MathUtils.clamp(a.mesh.position.x, -half, half)
    a.mesh.position.z = THREE.MathUtils.clamp(a.mesh.position.z, -half, half)
  }
}
