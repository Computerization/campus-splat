import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { bindPreviewControls } from '../src/pages/admin/previewControls.ts'

class Surface extends EventTarget {
  clientWidth = 960
  clientHeight = 540
  captured = new Set()
  focus() { document.activeElement = this }
  setPointerCapture(id) { this.captured.add(id) }
  hasPointerCapture(id) { return this.captured.has(id) }
  releasePointerCapture(id) { this.captured.delete(id) }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }
  }
}

function fixture(t, fov = 50, calibrated = false) {
  const surface = new Surface()
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), { body: {}, activeElement: null })
  globalThis.cancelAnimationFrame = () => {}
  const camera = new PerspectiveCamera(fov, surface.clientWidth / surface.clientHeight, 0.01, 10000)
  if (calibrated) {
    camera.position.set(-0.587525, 1.510522, -3.902729)
    camera.up.set(0.048852, -0.998722, 0.012973).normalize()
    camera.lookAt(-0.486265, 1.528396, -2.908029)
    // Display the calibrated roll, then navigate relative to the reconstruction's vertical.
    camera.up.set(-0.014491, -0.852693, -0.522211).normalize()
  } else {
    camera.position.set(0, -3, 9)
    camera.up.set(0, -1, 0)
    camera.lookAt(0, 0, 0)
  }
  camera.updateMatrixWorld()
  const edits = []
  t.after(bindPreviewControls(surface, camera, {
    wantsEdit: e => !!e.altKey, setEditing() {}, move() {}, rotate() {},
    scale: delta => edits.push(delta),
  }, () => {}))
  function fire(type, fields) {
    surface.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields))
  }
  function pointer(type, x, y, overrides = {}) {
    fire(type, {
      clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse',
      button: 0, buttons: 1, ...overrides,
    })
  }
  function wheel(deltaY, altKey = false) { fire('wheel', { deltaY, deltaMode: 0, altKey }) }
  return { surface, camera, pointer, wheel, edits }
}

for (const [label, fov, calibrated] of [['fallback', 50, false], ['D202', 58.08, true], ['D202 zoomed', 20, true]]) {
  test(label + ' left drag looks toward the cursor at the current focal length', t => {
    const { camera, surface, pointer } = fixture(t, fov, calibrated)
    const eye = camera.position.clone()
    const forward = camera.getWorldDirection(new Vector3())
    const initialPitch = forward.dot(camera.up)
    const landmark = eye.clone().addScaledVector(forward, 5)
    pointer('pointerdown', 480, 270)
    for (const [dx, dy] of [[-8, 0], [-8, -6], [8, -6], [8, 6]]) {
      pointer('pointermove', 480 + dx, 270 + dy)
      const ndc = landmark.clone().project(camera)
      const screenX = ndc.x * surface.clientWidth / 2
      const screenY = -ndc.y * surface.clientHeight / 2
      assert.ok(Math.abs(screenX + dx) < 2 && Math.abs(screenY + dy) < 2,
        'drag ' + [dx, dy] + ' projected landmark to ' + [screenX, screenY])
      if (!dy) assert.ok(Math.abs(camera.getWorldDirection(new Vector3()).dot(camera.up) - initialPitch) < 1e-6)
    }
    assert.deepEqual(camera.position, eye)
  })
}

test('a one-finger drag moves the scene with the finger', t => {
  const { camera, pointer } = fixture(t)
  const landmark = camera.position.clone().add(camera.getWorldDirection(new Vector3()))
  const touch = { pointerType: 'touch' }
  pointer('pointerdown', 480, 270, touch)
  pointer('pointermove', 488, 276, touch)
  landmark.project(camera)
  assert.ok(landmark.x > 0 && landmark.y < 0)
})

test('wheel changes optical FOV reversibly and Alt-wheel scales the cloud', t => {
  const { camera, wheel, edits } = fixture(t)
  const eye = camera.position.clone()
  const lens = camera.projectionMatrix.clone()
  wheel(-80)
  assert.ok(camera.getEffectiveFOV() < 50)
  assert.ok(camera.projectionMatrix.elements[5] > lens.elements[5])
  wheel(80)
  assert.ok(Math.abs(camera.getEffectiveFOV() - 50) < 1e-6)
  const beforeEdit = camera.projectionMatrix.clone()
  wheel(-80, true)
  assert.deepEqual(edits, [-80])
  assert.deepEqual(camera.projectionMatrix, beforeEdit)
  assert.deepEqual(camera.position, eye)
})

test('middle drag adjusts the lens without moving the eye', t => {
  const { camera, pointer } = fixture(t)
  const eye = camera.position.clone()
  const middle = { button: 1, buttons: 4 }
  pointer('pointerdown', 480, 270, middle)
  pointer('pointermove', 480, 240, middle)
  assert.ok(camera.getEffectiveFOV() < 50)
  assert.deepEqual(camera.position, eye)
})

test('a symmetric spread zooms in with a stationary eye', t => {
  const { camera, pointer } = fixture(t)
  const eye = camera.position.clone()
  const a = { pointerId: 2, pointerType: 'touch' }
  const b = { pointerId: 3, pointerType: 'touch' }
  pointer('pointerdown', 420, 270, a)
  pointer('pointerdown', 540, 270, b)
  pointer('pointermove', 400, 270, a)
  pointer('pointermove', 560, 270, b)
  assert.ok(camera.getEffectiveFOV() < 50)
  assert.ok(camera.position.distanceTo(eye) < 1e-8)
})
