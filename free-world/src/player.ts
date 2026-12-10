import * as THREE from "three"
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js"
import { sampleHeight, type HeightField } from "./world/heightmap"

export class Player {
  camera: THREE.PerspectiveCamera
  controls: PointerLockControls
  velocity = new THREE.Vector3()
  direction = new THREE.Vector3()
  keys = { forward: false, back: false, left: false, right: false, sprint: false, jump: false }
  onGround = false
  eyeHeight = 1.7
  private bob = 0

  constructor(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    this.camera = camera
    this.controls = new PointerLockControls(camera, dom)
  }

  bind(ui: {
    onLock: () => void
    onUnlock: () => void
  }) {
    this.controls.addEventListener("lock", ui.onLock)
    this.controls.addEventListener("unlock", ui.onUnlock)

    const set = (code: string, pressed: boolean) => {
      if (code === "KeyW" || code === "ArrowUp") this.keys.forward = pressed
      if (code === "KeyS" || code === "ArrowDown") this.keys.back = pressed
      if (code === "KeyA" || code === "ArrowLeft") this.keys.left = pressed
      if (code === "KeyD" || code === "ArrowRight") this.keys.right = pressed
      if (code === "ShiftLeft" || code === "ShiftRight") this.keys.sprint = pressed
      if (code === "Space") this.keys.jump = pressed
    }
    window.addEventListener("keydown", (e) => set(e.code, true))
    window.addEventListener("keyup", (e) => set(e.code, false))
  }

  lock() {
    this.controls.lock()
  }

  place(x: number, y: number, z: number, lookYaw = 0) {
    this.camera.rotation.order = "YXZ"
    this.camera.position.set(x, y, z)
    // lookYaw: world angle where 0 = +X, π/2 = +Z → convert to Three camera yaw
    const lookX = Math.cos(lookYaw)
    const lookZ = Math.sin(lookYaw)
    this.camera.rotation.set(-0.08, Math.atan2(-lookX, -lookZ), 0)
  }

  update(dt: number, field: HeightField) {
    if (!this.controls.isLocked) return

    // Prevent camera flip / roll
    this.camera.rotation.x = THREE.MathUtils.clamp(this.camera.rotation.x, -1.25, 1.25)
    this.camera.rotation.z = 0

    const speed = this.keys.sprint ? 14 : 7.5
    this.velocity.x -= this.velocity.x * 8 * dt
    this.velocity.z -= this.velocity.z * 8 * dt
    this.velocity.y -= 22 * dt

    this.direction.set(0, 0, 0)
    if (this.keys.forward) this.direction.z += 1
    if (this.keys.back) this.direction.z -= 1
    if (this.keys.left) this.direction.x -= 1
    if (this.keys.right) this.direction.x += 1
    if (this.direction.lengthSq() > 0) this.direction.normalize()

    this.controls.moveRight(this.direction.x * speed * dt)
    this.controls.moveForward(this.direction.z * speed * dt)

    if (this.keys.jump && this.onGround) {
      this.velocity.y = 8.5
      this.onGround = false
    }

    this.camera.position.y += this.velocity.y * dt

    const ground = sampleHeight(field, this.camera.position.x, this.camera.position.z)
    const targetY = ground + this.eyeHeight
    if (this.camera.position.y < targetY) {
      this.camera.position.y = targetY
      this.velocity.y = 0
      this.onGround = true
    }

    const half = field.worldSize * 0.49
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -half, half)
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -half, half)

    const moving = this.direction.lengthSq() > 0 && this.onGround
    if (moving) {
      this.bob += dt * (this.keys.sprint ? 14 : 9)
      this.camera.position.y += Math.sin(this.bob) * 0.035
    }
  }
}
