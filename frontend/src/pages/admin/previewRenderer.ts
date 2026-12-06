import { SparkRenderer, SplatFileType, SplatMesh } from '@sparkjsdev/spark'
import * as THREE from 'three'

interface Cloud {
  controller: AbortController
  matrix: THREE.Matrix4
  opacity: number
  visible: boolean
  error?: string
  mesh?: SplatMesh
}

export class PreviewRenderer {
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10000)
  private scene = new THREE.Scene()
  private renderer = new THREE.WebGLRenderer({ antialias: false })
  private spark = new SparkRenderer({ renderer: this.renderer, preBlurAmount: 0.3, blurAmount: 0,
    maxStdDev: Math.sqrt(8), enableLod: false })
  private clouds = new Map<string, Cloud>()
  private observer: ResizeObserver

  constructor(container: HTMLElement, private notify: (ready: number, pending: boolean) => void,
    private reportError: (message: string | null) => void, captureFov?: { vertical: number, horizontal?: number }) {
    this.scene.add(this.spark)
    this.camera.position.set(0, -3, 9)
    this.camera.up.set(0, -1, 0)
    this.camera.lookAt(0, 0, 0)
    // Three's FOV is vertical. Start at the recorded vertical framing;
    // a wider canvas then reveals more to the sides instead of cropping the floor and ceiling.
    if (captureFov && captureFov.vertical > 0 && captureFov.vertical < 180) {
      this.camera.fov = captureFov.vertical
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(this.renderer.domElement)
    const resize = () => {
      const width = Math.max(1, container.clientWidth)
      const height = Math.max(1, container.clientHeight)
      this.camera.aspect = width / height
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(width, height)
    }
    resize()
    this.observer = new ResizeObserver(resize)
    this.observer.observe(container)
    this.renderer.setAnimationLoop(() => this.renderer.render(this.scene, this.camera))
  }

  setScene(key: string, url: string, visible: boolean, matrix: THREE.Matrix4, opacity: number) {
    let cloud = this.clouds.get(key)
    if (!cloud) {
      if (!visible) return
      cloud = { controller: new AbortController(), matrix, visible, opacity }
      this.clouds.set(key, cloud)
      void this.load(key, url, cloud)
    }
    cloud.visible = visible
    cloud.matrix = matrix
    cloud.opacity = opacity
    if (cloud.mesh) {
      this.apply(cloud.mesh, cloud)
    } else if (!visible) {
      cloud.controller.abort()
      this.clouds.delete(key)
    }
  }

  private apply(mesh: SplatMesh, cloud: Cloud) {
    mesh.visible = cloud.visible
    mesh.opacity = cloud.opacity
    cloud.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
    mesh.updateMatrixWorld()
  }

  private async load(key: string, url: string, cloud: Cloud) {
    let mesh: SplatMesh | undefined
    try {
      const response = await fetch(url, { signal: cloud.controller.signal })
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
      mesh = new SplatMesh({ stream: response.body, streamLength: Number(response.headers.get('content-length')) || undefined,
        fileType: SplatFileType.PLY, extSplats: true, lod: false, enableLod: false })
      await mesh.initialized
      if (cloud.controller.signal.aborted) {
        mesh.dispose()
        return
      }
      mesh.maxSh = 3
      mesh.updateGenerator()
      this.apply(mesh, cloud)
      this.scene.add(mesh)
      cloud.mesh = mesh
    } catch (err) {
      mesh?.dispose()
      if (cloud.controller.signal.aborted) return
      cloud.error = err instanceof Error ? err.message : String(err)
    } finally {
      if (this.clouds.get(key) === cloud) this.publishCounts()
    }
  }

  publishCounts() {
    const visible = [...this.clouds.values()].filter(c => c.visible)
    this.reportError(visible.find(c => c.error)?.error ?? null)
    this.notify(visible.filter(c => c.mesh).length, visible.some(c => !c.mesh && !c.error))
  }

  dispose() {
    this.observer.disconnect()
    this.renderer.setAnimationLoop(null)
    for (const cloud of this.clouds.values()) {
      cloud.controller.abort()
      cloud.mesh?.removeFromParent()
      cloud.mesh?.dispose()
    }
    this.clouds.clear()
    this.spark.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
