import * as THREE from "three"
import { sampleHeight, type HeightField } from "./heightmap"

export function createTreeMaterials(bark: THREE.Texture, leaves: THREE.Texture) {
  bark.wrapS = bark.wrapT = THREE.RepeatWrapping
  bark.colorSpace = THREE.SRGBColorSpace
  leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping
  leaves.colorSpace = THREE.SRGBColorSpace

  const barkMat = new THREE.MeshStandardMaterial({
    map: bark,
    roughness: 0.92,
    metalness: 0.02,
  })
  const leafMat = new THREE.MeshStandardMaterial({
    map: leaves,
    color: new THREE.Color(0x7fbf68),
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  return { barkMat, leafMat }
}

function makePine(barkMat: THREE.Material, leafMat: THREE.MeshStandardMaterial) {
  const group = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 3.4, 8), barkMat)
  trunk.position.y = 1.65
  trunk.castShadow = true
  trunk.receiveShadow = true
  group.add(trunk)

  const greens = [0x3f8a4a, 0x4f9a55, 0x2f6f3c]
  for (let i = 0; i < 4; i++) {
    const mat = leafMat.clone()
    mat.color = new THREE.Color(greens[i % greens.length])
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.35 - i * 0.18, 12, 10), mat)
    canopy.position.y = 2.5 + i * 0.72
    canopy.scale.set(1.15 - i * 0.08, 0.72, 1.15 - i * 0.08)
    canopy.castShadow = true
    group.add(canopy)
  }
  return group
}

function makeOak(barkMat: THREE.Material, leafMat: THREE.MeshStandardMaterial) {
  const group = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 2.8, 8), barkMat)
  trunk.position.y = 1.35
  trunk.castShadow = true
  group.add(trunk)

  for (let i = 0; i < 8; i++) {
    const mat = leafMat.clone()
    mat.color = new THREE.Color().setHSL(0.28 + Math.random() * 0.06, 0.45, 0.38 + Math.random() * 0.1)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.95 + Math.random() * 0.4, 12, 10), mat)
    ball.position.set((Math.random() - 0.5) * 1.8, 2.7 + Math.random() * 1.5, (Math.random() - 0.5) * 1.8)
    ball.castShadow = true
    group.add(ball)
  }
  return group
}

function makeRock() {
  const geo = new THREE.DodecahedronGeometry(0.8, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.7 + Math.random() * 0.55),
      pos.getY(i) * (0.4 + Math.random() * 0.45),
      pos.getZ(i) * (0.7 + Math.random() * 0.55),
    )
  }
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: 0x7a7d76,
      roughness: 0.95,
      metalness: 0.04,
    }),
  )
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function scatterFoliage(
  scene: THREE.Object3D,
  field: HeightField,
  bark: THREE.Texture,
  leaves: THREE.Texture,
) {
  const { barkMat, leafMat } = createTreeMaterials(bark, leaves)
  const trees = new THREE.Group()
  const rocks = new THREE.Group()
  const pine = makePine(barkMat, leafMat)
  const oak = makeOak(barkMat, leafMat)
  const rockProto = makeRock()

  let treeCount = 0
  let rockCount = 0

  for (let i = 0; i < 2600; i++) {
    const wx = (Math.random() - 0.5) * field.worldSize * 0.9
    const wz = (Math.random() - 0.5) * field.worldSize * 0.9
    const h = sampleHeight(field, wx, wz)
    if (h <= field.waterLevel + 1.5 || h > field.maxHeight * 0.55) continue

    const ix = Math.floor(((wx + field.worldSize / 2) / field.worldSize) * (field.size - 1))
    const iz = Math.floor(((wz + field.worldSize / 2) / field.worldSize) * (field.size - 1))
    const moist = field.moisture[iz * field.size + ix] ?? 0.5

    if (moist > 0.4 && treeCount < 480 && Math.random() < 0.48) {
      const tree = (moist > 0.58 ? oak : pine).clone(true)
      const scale = 0.9 + Math.random() * 1.25
      tree.position.set(wx, h, wz)
      tree.rotation.y = Math.random() * Math.PI * 2
      tree.scale.setScalar(scale)
      trees.add(tree)
      treeCount++
    } else if (rockCount < 180 && Math.random() < 0.18) {
      const rock = rockProto.clone(true)
      const scale = 0.6 + Math.random() * 2.0
      rock.position.set(wx, h + 0.05, wz)
      rock.rotation.set(Math.random() * 0.4, Math.random() * Math.PI, Math.random() * 0.4)
      rock.scale.set(scale, scale * (0.45 + Math.random() * 0.4), scale)
      rocks.add(rock)
      rockCount++
    }
  }

  scene.add(trees)
  scene.add(rocks)
  return { trees, rocks, treeCount, rockCount }
}
