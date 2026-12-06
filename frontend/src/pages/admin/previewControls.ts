import { MathUtils, PerspectiveCamera, Vector2, Vector3 } from 'three'

type Drag = 'look' | 'pan' | 'zoom' | 'moveCloud' | 'rotateCloud'

interface PlacementControls {
  wantsEdit(event: MouseEvent): boolean
  setEditing(active: boolean): void
  move(dx: number, dy: number): void
  rotate(dx: number): void
  scale(deltaY: number): void
}

const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD'])
const moveSpeed = 3 // world units per second
const pitchLimit = MathUtils.degToRad(89)

export function bindPreviewControls(surface: HTMLElement, camera: PerspectiveCamera, edit: PlacementControls,
  onFovChange?: (degrees: number) => void) {
  const pressed = new Set<string>()
  const pointers = new Map<number, Vector2>()
  const forward = new Vector3()
  const right = new Vector3()
  const offset = new Vector3()
  const up = camera.up.clone().normalize()
  const minFov = Math.min(10, camera.fov)
  const maxFov = Math.max(115, camera.fov)
  let drag: Drag | null = null
  let pinchPanScale = 0
  let frame = 0
  let lastTime = 0

  function advance(time: number) {
    const dt = MathUtils.clamp((time - lastTime) / 1000, 0, 0.1)
    lastTime = time
    camera.getWorldDirection(forward)
    right.crossVectors(forward, up).normalize()
    const along = Number(pressed.has('KeyW')) - Number(pressed.has('KeyS'))
    const across = Number(pressed.has('KeyD')) - Number(pressed.has('KeyA'))
    offset.copy(forward).multiplyScalar(along).addScaledVector(right, across).normalize()
    camera.position.addScaledVector(offset, moveSpeed * dt)
    camera.updateMatrixWorld()
    frame = requestAnimationFrame(advance)
  }

  function stopMoving() {
    pressed.clear()
    cancelAnimationFrame(frame)
    frame = 0
  }

  function focalPixels() {
    return Math.max(1, surface.clientHeight) / (2 * Math.tan(MathUtils.degToRad(camera.getEffectiveFOV() / 2)))
  }

  function dragImage(dx: number, dy: number) {
    camera.getWorldDirection(forward)
    const pitch = Math.asin(MathUtils.clamp(forward.dot(up), -1, 1))
    const focal = focalPixels()
    // A level turn follows a shorter arc when looking down. Bound the correction near the poles.
    const yawDelta = Math.atan(dx / focal) / Math.max(0.25, Math.cos(pitch))
    camera.rotateOnWorldAxis(up, yawDelta)
    right.crossVectors(forward.applyAxisAngle(up, yawDelta), up)
    if (right.lengthSq() < 1e-10) right.set(1, 0, 0).applyQuaternion(camera.quaternion).projectOnPlane(up)
    // Preserve the calibrated opening roll. Rebuilding with lookAt here
    // would snap the horizon on the first drag.
    const next = MathUtils.clamp(pitch + Math.atan(dy / focal), Math.min(-pitchLimit, pitch), Math.max(pitchLimit, pitch))
    camera.rotateOnWorldAxis(right.normalize(), next - pitch)
    camera.quaternion.normalize()
    camera.updateMatrixWorld()
  }

  function zoomLens(tangentRatio: number) {
    const halfAngle = MathUtils.degToRad(camera.fov / 2)
    const degrees = 2 * MathUtils.radToDeg(Math.atan(Math.tan(halfAngle) * tangentRatio))
    const next = MathUtils.clamp(degrees, minFov, maxFov)
    if (next === camera.fov) return
    camera.fov = next
    camera.updateProjectionMatrix()
    onFovChange?.(next)
  }

  function pan(dx: number, dy: number, scale = 4 / focalPixels()) {
    camera.translateX(-dx * scale)
    camera.translateY(dy * scale)
    camera.updateMatrixWorld()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.target !== surface || event.ctrlKey || event.metaKey || event.altKey ||
        !movementKeys.has(event.code) || drag === 'moveCloud' || drag === 'rotateCloud') return
    event.preventDefault()
    pressed.add(event.code)
    if (!frame) {
      lastTime = performance.now()
      frame = requestAnimationFrame(advance)
    }
  }

  function onKeyUp(event: KeyboardEvent) {
    if (pressed.delete(event.code) && !pressed.size) stopMoving()
  }

  function onPointerDown(event: PointerEvent) {
    if (pointers.has(event.pointerId) || event.button < 0 || event.button > 2) return
    if (pointers.size) {
      // Pan the two-finger midpoint at a fixed scale for the whole pinch.
      if (pointers.size !== 1 || event.pointerType !== 'touch' || drag !== 'look') return
      pinchPanScale = 4 / focalPixels()
    } else if (event.button === 1) {
      drag = 'zoom'
    } else if (edit.wantsEdit(event)) {
      drag = event.button === 2 ? 'rotateCloud' : 'moveCloud'
      stopMoving()
      edit.setEditing(true)
    } else {
      drag = event.button === 2 ? 'pan' : 'look'
    }
    event.preventDefault()
    surface.focus({ preventScroll: true })
    surface.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, new Vector2(event.clientX, event.clientY))
  }

  function onPointerMove(event: PointerEvent) {
    const point = pointers.get(event.pointerId)
    if (!point) return
    const button = drag === 'zoom' ? 4 : drag === 'pan' || drag === 'rotateCloud' ? 2 : 1
    if (event.pointerType === 'mouse' && !(event.buttons & button)) {
      endPointer(event.pointerId)
      return
    }
    const dx = event.clientX - point.x
    const dy = event.clientY - point.y
    if (pointers.size === 2) {
      const [first, second] = pointers.values()
      const other = point === first ? second : first
      const before = point.distanceTo(other)
      point.set(event.clientX, event.clientY)
      const after = point.distanceTo(other)
      pan(dx / 2, dy / 2, pinchPanScale)
      if (before > 1 && after > 1) zoomLens(before / after)
      return
    }
    point.set(event.clientX, event.clientY)
    switch (drag) {
      case 'look': {
        // The mouse steers the camera. Touch drags the image under the fingertip.
        const imageDirection = event.pointerType === 'mouse' ? -1 : 1
        dragImage(imageDirection * dx, imageDirection * dy)
        break
      }
      case 'pan': pan(dx, dy); break
      case 'zoom': zoomLens(Math.exp(dy * 0.006)); break
      case 'moveCloud': edit.move(dx, dy); break
      case 'rotateCloud': edit.rotate(dx); break
    }
  }

  function endPointer(id: number) {
    if (!pointers.delete(id)) return
    if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id)
    if (!pointers.size) {
      if (drag === 'moveCloud' || drag === 'rotateCloud') edit.setEditing(false)
      drag = null
    }
  }

  function onPointerEnd(event: PointerEvent) {
    endPointer(event.pointerId)
  }

  function reset() {
    stopMoving()
    for (const id of pointers.keys()) endPointer(id)
  }

  const controller = new AbortController()
  const options = { signal: controller.signal }
  surface.addEventListener('keydown', onKeyDown, options)
  window.addEventListener('keyup', onKeyUp, options)
  surface.addEventListener('pointerdown', onPointerDown, options)
  surface.addEventListener('pointermove', onPointerMove, options)
  surface.addEventListener('pointerup', onPointerEnd, options)
  surface.addEventListener('pointercancel', onPointerEnd, options)
  surface.addEventListener('lostpointercapture', onPointerEnd, options)
  surface.addEventListener('contextmenu', (event) => event.preventDefault(), options)
  surface.addEventListener('wheel', (event) => {
    event.preventDefault()
    if (edit.wantsEdit(event)) {
      edit.scale(event.deltaY)
    } else {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1
      zoomLens(Math.exp(MathUtils.clamp(event.deltaY * unit, -400, 400) * 0.0015))
    }
  }, { ...options, passive: false })
  surface.addEventListener('blur', reset, options)
  window.addEventListener('blur', reset, options)
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() }, options)
  if (document.activeElement === document.body) surface.focus({ preventScroll: true })
  return () => {
    controller.abort()
    reset()
  }
}
