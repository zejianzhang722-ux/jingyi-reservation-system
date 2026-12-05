<template>
  <div ref="host" class="space-scene" :class="`space-scene--${variant}`" role="img" aria-label="柔光玻璃空间模型：阅览、研讨与活动空间，由预约路线相连">
    <div class="space-scene__grid" aria-hidden="true"></div>
    <div class="space-scene__topline" aria-hidden="true"><span class="space-scene__live-dot"></span>JINGYI / SPACES <span>空间灵感集</span></div>
    <div v-if="failed" class="space-scene__fallback" aria-hidden="true">
      <span>阅览室</span><span>研讨室</span><span>活动室</span>
    </div>
    <div class="space-scene__room-labels" aria-hidden="true"><span>01 / 阅览</span><span>02 / 研讨</span><span>03 / 活动</span></div>
    <div class="space-scene__caption" aria-hidden="true">
      <span>为下一次相聚，留一处空间</span>
      <strong>让灵感有处发生</strong>
      <small>阅览 · 讨论 · 相聚，让时间恰好相遇</small>
    </div>
    <div class="space-scene__coordinates" aria-hidden="true">EXPLORE YOUR SPACE <span>● ● ●</span></div>
  </div>
</template>

<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { getSceneMotion } from './sceneMotion'

const props = defineProps({ variant: { type: String, default: 'full' } })

const host = ref(null)
const failed = ref(false)
let disposeScene = () => {}

onMounted(async () => {
  try {
    const THREE = await import('three')
    const { RoundedBoxGeometry } = await import('three/addons/geometries/RoundedBoxGeometry.js')
    if (!host.value) return
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 100)
    camera.position.set(6.3, 5.8, 8.4)
    camera.lookAt(0, 0.48, 0)
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.domElement.setAttribute('aria-hidden', 'true')
    host.value.prepend(renderer.domElement)

    // 大气透视：远处轻微雾化，拉开景深
    scene.fog = new THREE.FogExp2(0xeaf4f1, 0.009)
    scene.add(new THREE.AmbientLight(0xf2faf6, 2.6))
    // 主光固定左上 45°，与 fill 拉开强度差，形成顶面/受光面/背光面三档明暗
    const key = new THREE.DirectionalLight(0xfff3df, 3.4)
    key.position.set(-4, 8, 6)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xc2e6e5, 1.6)
    fill.position.set(5, 5, -4)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xd0e9e3, 1.8)
    rim.position.set(0, 4, -9)
    scene.add(rim)

    const model = new THREE.Group()
    scene.add(model)
    const materials = {
      base: new THREE.MeshStandardMaterial({ color: 0xb7d3d1, metalness: 0.12, roughness: 0.38 }),
      edge: new THREE.MeshStandardMaterial({ color: 0x86b7bb, metalness: 0.24, roughness: 0.3, emissive: 0x0c4679, emissiveIntensity: 0.06 }),
      floor: new THREE.MeshStandardMaterial({ color: 0xf2f0e7, roughness: 0.62, metalness: 0.07 }),
      wall: new THREE.MeshPhysicalMaterial({ color: 0xc7e9e3, metalness: 0.18, roughness: 0.1, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd8b47c, metalness: 0.62, roughness: 0.22, emissive: 0xba690b, emissiveIntensity: 0.04 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x67a8b4, metalness: 0.24, roughness: 0.25, emissive: 0x0876b6, emissiveIntensity: 0.04 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x4e7c86, metalness: 0.22, roughness: 0.47 }),
      mint: new THREE.MeshStandardMaterial({ color: 0x9ecdb7, metalness: 0.18, roughness: 0.32, emissive: 0x136b61, emissiveIntensity: 0.03 }),
      route: new THREE.MeshBasicMaterial({ color: 0x89b9b6 }),
      pulse: new THREE.MeshBasicMaterial({ color: 0xe2bc7f, transparent: true, opacity: 0.9 }),
      neon: new THREE.MeshBasicMaterial({ color: 0xb6e0d8, transparent: true, opacity: 0.86, side: THREE.DoubleSide }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0xdaf1ed, transparent: true, opacity: 0.2, metalness: 0.05, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false }),
      white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0x225c70, emissiveIntensity: 0.18 })
    }
    materials.skin = new THREE.MeshStandardMaterial({ color: 0xe7c6ab, roughness: 0.82 })
    materials.fabric = new THREE.MeshStandardMaterial({ color: 0x6a9eae, roughness: 0.78 })
    materials.wood = new THREE.MeshStandardMaterial({ color: 0xc0a47e, roughness: 0.68 })
    const box = (parent, w, h, d, x, y, z, material) => {
      const radius = Math.min(w, h, d) * 0.14
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material)
      mesh.position.set(x, y, z)
      parent.add(mesh)
      return mesh
    }
    const cylinder = (parent, radius, height, x, y, z, material, sides = 24) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, sides), material)
      mesh.position.set(x, y, z)
      parent.add(mesh)
      return mesh
    }

    box(model, 8.5, 0.34, 4.5, 0, -0.23, 0, materials.base)
    box(model, 8.34, 0.06, 4.34, 0, -0.02, 0, materials.edge)
    box(model, 8.1, 0.035, 4.05, 0, 0.02, 0, materials.dark)
    for (const side of [-1, 1]) {
      box(model, 0.08, 0.09, 3.88, side * 4.06, 0.07, 0, materials.neon)
      box(model, 0.1, 0.14, 0.74, side * 4.03, 0.1, 1.46, materials.gold)
    }
    box(model, 7.92, 0.09, 0.08, 0, 0.07, 1.98, materials.neon)
    const rooms = [-2.62, 0, 2.62]
    const roomGroups = []
    rooms.forEach((x, index) => {
      const room = new THREE.Group()
      room.position.x = x
      model.add(room)
      roomGroups.push(room)
      // 室内灯向地面外溢的光，让房间"落"在地面上而不是漂浮
      const spill = new THREE.PointLight(0x8fd8ff, 0.85, 2.4)
      spill.position.set(0, 0.45, -0.7)
      room.add(spill)
      box(room, 2.32, 0.07, 2.16, 0, 0.09, -0.72, materials.floor)
      for (const tileX of [-0.58, 0, 0.58]) box(room, 0.017, 0.014, 2.08, tileX, 0.135, -0.72, materials.wood)
      for (const tileZ of [-1.27, -0.72, -0.17]) box(room, 2.24, 0.014, 0.017, 0, 0.135, tileZ, materials.wood)
      box(room, 1.92, 0.011, 0.028, 0, 0.14, 0.15, index === 1 ? materials.gold : materials.blue)
      box(room, 2.32, 0.82, 0.055, 0, 0.52, -1.79, materials.wall)
      box(room, 0.055, 0.82, 2.16, -1.16, 0.52, -0.72, materials.wall)
      box(room, 0.055, 0.82, 2.16, 1.16, 0.52, -0.72, materials.wall)
      box(room, 2.36, 0.065, 0.065, 0, 0.94, -1.79, materials.gold)
      for (const side of [-1, 1]) {
        box(room, 0.055, 0.87, 0.055, side * 1.16, 0.54, 0.33, materials.neon)
        box(room, 0.19, 0.13, 0.19, side * 0.95, 0.2, 0.16, materials.dark)
        const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), materials.mint)
        leaves.position.set(side * 0.95, 0.39, 0.16)
        room.add(leaves)
      }
      const light = cylinder(room, 0.1, 0.035, 0, 0.87, -0.77, materials.gold)
      light.rotation.x = Math.PI / 2
      if (index === 0) {
        // 阅览室：一排书架与阅读桌。
        box(room, 1.74, 0.75, 0.28, 0, 0.49, -1.51, materials.dark)
        for (let i = 0; i < 8; i++) box(room, 0.1, 0.38 + (i % 3) * 0.08, 0.18, -0.76 + i * 0.21, 0.56, -1.32, i % 2 ? materials.gold : materials.mint)
        box(room, 0.98, 0.07, 0.52, 0, 0.38, -0.24, materials.gold)
        for (const leg of [-0.38, 0.38]) box(room, 0.06, 0.26, 0.06, leg, 0.23, -0.24, materials.dark)
        box(room, 0.35, 0.025, 0.2, -0.08, 0.43, -0.2, materials.white)
        box(room, 0.12, 0.025, 0.2, 0.18, 0.43, -0.2, materials.blue)
        box(room, 0.32, 0.1, 0.24, -0.62, 0.22, -0.33, materials.wood)
        box(room, 0.32, 0.1, 0.24, 0.62, 0.22, -0.33, materials.wood)
      } else if (index === 1) {
        // 研讨室：圆桌和四张座椅。
        cylinder(room, 0.55, 0.07, 0, 0.42, -0.8, materials.gold)
        cylinder(room, 0.07, 0.3, 0, 0.24, -0.8, materials.dark)
        for (const [cx, cz] of [[-0.8, -0.8], [0.8, -0.8], [0, -0.06], [0, -1.52]]) {
          box(room, 0.31, 0.07, 0.28, cx, 0.28, cz, materials.blue)
          box(room, 0.29, 0.28, 0.045, cx, 0.42, cz - 0.15, materials.blue)
        }
        cylinder(room, 0.18, 0.025, 0, 0.47, -0.8, materials.white)
        for (const [cx, cz] of [[-0.27, -0.8], [0.18, -0.58]]) box(room, 0.22, 0.012, 0.15, cx, 0.49, cz, materials.white)
      } else {
        // 活动室：低台、座椅和演示屏。
        box(room, 1.63, 0.14, 0.52, 0, 0.2, -1.28, materials.gold)
        box(room, 1.28, 0.63, 0.06, 0, 0.63, -1.74, materials.dark)
        box(room, 0.93, 0.38, 0.07, 0, 0.63, -1.69, materials.blue)
        box(room, 0.48, 0.035, 0.08, 0, 0.62, -1.63, materials.neon)
        for (const cx of [-0.67, 0, 0.67]) box(room, 0.33, 0.16, 0.33, cx, 0.18, -0.23, materials.mint)
        for (const cx of [-0.75, 0, 0.75]) cylinder(room, 0.05, 0.2, cx, 0.3, -1.14, materials.gold)
      }
      const beacon = cylinder(room, 0.07, 0.24, 0, 0.2, 1.46, materials.gold)
      beacon.userData.isBeacon = true
    })
    const shadowCanvas = document.createElement('canvas')
    shadowCanvas.width = 256; shadowCanvas.height = 256
    const context = shadowCanvas.getContext('2d')
    const gradient = context.createRadialGradient(128, 128, 12, 128, 128, 128)
    gradient.addColorStop(0, 'rgba(39,84,91,.26)')
    gradient.addColorStop(1, 'rgba(39,84,91,0)')
    context.fillStyle = gradient; context.fillRect(0, 0, 256, 256)
    const shadowTexture = new THREE.CanvasTexture(shadowCanvas)
    const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false })
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), shadowMaterial)
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.55
    scene.add(shadow)
    const people = []
    const makePerson = (x, z, shirtMaterial, heading) => {
      const figure = new THREE.Group()
      figure.position.set(x, 0.11, z)
      figure.rotation.y = heading
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), materials.skin)
      head.position.y = 0.69
      figure.add(head)
      box(figure, 0.22, 0.31, 0.15, 0, 0.43, 0, shirtMaterial)
      box(figure, 0.22, 0.18, 0.14, 0, 0.2, 0, materials.dark)
      for (const side of [-1, 1]) {
        const arm = cylinder(figure, 0.035, 0.24, side * 0.16, 0.42, 0, shirtMaterial, 10)
        arm.rotation.z = side * 0.24
        box(figure, 0.065, 0.2, 0.07, side * 0.065, 0.07, 0, materials.dark)
      }
      model.add(figure)
      people.push(figure)
    }
    makePerson(-3.08, 0.19, materials.fabric, -0.32)
    makePerson(-0.81, 0.08, materials.wood, 0.34)
    makePerson(0.82, -0.1, materials.fabric, -0.55)
    makePerson(3.12, 0.15, materials.wood, 0.4)
    const pathPoints = [[-3.2, 1.15], [-1.8, 1.15], [-1.8, 0], [0, 0], [1.8, 0], [1.8, 1.15], [3.2, 1.15]]
    for (let i = 0; i < pathPoints.length - 1; i++) {
      const [ax, az] = pathPoints[i]
      const [bx, bz] = pathPoints[i + 1]
      if (ax !== bx) box(model, Math.abs(bx - ax), 0.02, 0.035, (ax + bx) / 2, 0.08, az, materials.route)
      else box(model, 0.035, 0.02, Math.abs(bz - az), ax, 0.08, (az + bz) / 2, materials.route)
    }
    // 多层光轨把预约状态从平面路径带到空间中。
    const outerOrbit = new THREE.Mesh(new THREE.TorusGeometry(4.08, 0.022, 8, 120), materials.neon)
    outerOrbit.rotation.x = Math.PI / 2
    outerOrbit.scale.y = 0.57
    outerOrbit.position.y = 0.28
    // 外圈仅作为动画状态保留，不遮挡空间。
    const orbitGroup = new THREE.Group()
    orbitGroup.position.set(0, 1.75, -2.36)
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.032, 10, 80), materials.gold)
    ringA.rotation.y = 0.38
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.015, 8, 90), materials.neon)
    ringB.rotation.y = -0.58
    orbitGroup.add(ringA, ringB)
    // 减少悬空装饰，将焦点留给室内模型。
    const orbitNode = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), materials.pulse)
    orbitNode.position.set(1.08, 0, 0)
    orbitGroup.add(orbitNode)

    const beamMaterial = new THREE.MeshBasicMaterial({ color: 0x70d9ff, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })
    const beams = rooms.map((x, index) => {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.82, 3.5, 24, 1, true), beamMaterial)
      beam.position.set(x, 1.83, -0.72)
      // 柔光照明无需可见光柱。
      const top = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 32), index === 1 ? materials.gold : materials.neon)
      top.rotation.x = Math.PI / 2
      top.position.set(x, 3.43, -0.72)
      // 不显示顶部光环。
      return { beam, top }
    })
    const sparks = new THREE.Group()
    scene.add(sparks)
    for (let index = 0; index < 9; index++) {
      const spark = new THREE.Mesh(new THREE.SphereGeometry(index % 5 === 0 ? 0.048 : 0.025, 8, 6), index % 4 === 0 ? materials.gold : materials.neon)
      const angle = index * 2.39996
      const radius = 3.6 + (index % 5) * 0.4
      spark.position.set(Math.cos(angle) * radius, 0.7 + (index % 7) * 0.42, Math.sin(angle) * radius * 0.56)
      spark.userData.baseY = spark.position.y
      spark.userData.phase = index * 0.7
      sparks.add(spark)
    }
    const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), materials.pulse)
    model.add(pulse)
    const halo = new THREE.PointLight(0xffc770, 3.5, 3)
    model.add(halo)

    let frame = 0
    let lastFrame = 0
    const startedAt = performance.now()
    // 指针视差：幅度控制在约 2.5°，缓动收敛，避免眩晕
    const parallax = { x: 0, y: 0, targetX: 0, targetY: 0 }
    const onPointerMove = event => {
      if (!host.value) return
      const rect = host.value.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      parallax.targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2
      parallax.targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2
    }
    const onPointerLeave = () => { parallax.targetX = 0; parallax.targetY = 0 }
    host.value.addEventListener('pointermove', onPointerMove)
    host.value.addEventListener('pointerleave', onPointerLeave)
    const resize = () => {
      if (!host.value) return
      const width = host.value.clientWidth
      const height = host.value.clientHeight
      if (!width || !height) return
      camera.aspect = width / height
      camera.fov = camera.aspect < 1.15 ? 49 : props.variant === 'compact' ? 42 : 39
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      renderer.render(scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host.value)
    const render = timestamp => {
      if (document.hidden) { frame = 0; return }
      if (timestamp - lastFrame < 32) { frame = requestAnimationFrame(render); return }
      lastFrame = timestamp
      const elapsed = (timestamp - startedAt) / 1000
      const motion = getSceneMotion(elapsed, reduceQuery.matches)
      parallax.x += (parallax.targetX - parallax.x) * 0.06
      parallax.y += (parallax.targetY - parallax.y) * 0.06
      // 三间房错峰呼吸，避免整体同步"抽搐"
      if (!reduceQuery.matches) {
        roomGroups.forEach((group, index) => {
          group.position.y = Math.sin(elapsed * 1.6 + index * 0.9) * 0.012
        })
        sparks.children.forEach(child => {
          child.position.y = child.userData.baseY + Math.sin(elapsed * 0.5 + child.userData.phase) * 0.05
        })
      }
      pulse.position.set(motion.pulseX, 0.2 + motion.float, motion.pulseZ)
      pulse.scale.setScalar(0.85 + motion.glow * 0.32)
      halo.position.copy(pulse.position)
      halo.intensity = 0.4 + motion.glow * 0.3
      model.rotation.y = motion.turn
      model.position.y = motion.float
      model.scale.setScalar(reduceQuery.matches ? 1 : 0.78 + Math.min(1, (timestamp - startedAt) / 1100) * 0.22)
      orbitGroup.rotation.y = motion.orbitAngle
      orbitGroup.rotation.x = Math.sin(motion.orbitAngle * 0.7) * 0.18
      outerOrbit.rotation.z = motion.orbitAngle * 0.16
      sparks.rotation.y = motion.orbitAngle * 0.18
      beams.forEach(({ beam, top }, index) => {
        beam.scale.y = motion.beamHeight + index * 0.06
        top.position.y = 3.42 + Math.sin(motion.orbitAngle * 2 + index) * 0.12
      })
      people.forEach((figure, index) => {
        figure.position.y = 0.11 + (reduceQuery.matches ? 0 : Math.sin(motion.orbitAngle * 4 + index * 1.2) * 0.018)
      })
      beamMaterial.opacity = 0.035
      camera.position.x = 6.3 + motion.cameraSweep + parallax.x * 0.35
      camera.position.y = 5.8 + motion.float * 1.8 - parallax.y * 0.22
      camera.lookAt(0, 0.5, 0)
      renderer.render(scene, camera)
      frame = reduceQuery.matches ? 0 : requestAnimationFrame(render)
    }
    const resume = () => {
      resize()
      if (!frame && !document.hidden) frame = requestAnimationFrame(render)
    }
    const pauseForMotion = () => resume()
    reduceQuery.addEventListener?.('change', pauseForMotion)
    document.addEventListener('visibilitychange', resume)
    resize()
    frame = requestAnimationFrame(render)
    disposeScene = () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      reduceQuery.removeEventListener?.('change', pauseForMotion)
      document.removeEventListener('visibilitychange', resume)
      host.value?.removeEventListener('pointermove', onPointerMove)
      host.value?.removeEventListener('pointerleave', onPointerLeave)
      scene.traverse(object => object.geometry?.dispose())
      Object.values(materials).forEach(material => material.dispose())
      shadowTexture.dispose()
      shadowMaterial.dispose()
      beamMaterial.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  } catch (error) {
    failed.value = true
    console.warn('Space scene unavailable:', error)
  }
})

onBeforeUnmount(() => disposeScene())
</script>

<style scoped>
.space-scene { position: relative; isolation: isolate; width: 100%; height: 410px; overflow: hidden; border: 1px solid rgba(255,255,255,.9); border-radius: 28px; background: linear-gradient(135deg,#f5faf6,#e3f0ec 52%,#ede7db); box-shadow: inset 0 2px 0 #fff, 0 24px 64px rgba(12,45,54,.18); }
.space-scene::before { content: ''; position: absolute; inset: 0; background: radial-gradient(ellipse at 24% 16%,#fff 0%,transparent 52%),radial-gradient(ellipse at 88% 75%,rgba(227,200,156,.42),transparent 47%); pointer-events: none; }
.space-scene::after { content: ''; position: absolute; inset: 0; z-index: 2; pointer-events: none; border-radius: inherit; box-shadow: inset 0 0 0 7px rgba(255,255,255,.18); background: linear-gradient(0deg,rgba(239,246,240,.95),transparent 26%); }
.space-scene :deep(canvas) { position: absolute; inset: -2% 0 0; z-index: 1; display: block; width: 100%; height: 100%; }
.space-scene__grid { position: absolute; inset: 24% 0 0; opacity: .19; transform: perspective(600px) rotateX(55deg) scale(1.4); background-image: linear-gradient(90deg,#9abcb9 1px,transparent 1px),linear-gradient(#9abcb9 1px,transparent 1px); background-size: 38px 38px; mask-image: radial-gradient(ellipse,black,transparent 68%); }
.space-scene__topline { position: absolute; z-index: 3; top: 24px; left: 25px; right: 25px; display: flex; align-items: center; gap: 9px; color: #285560; font-size: 10px; font-weight: 800; letter-spacing: .19em; }
.space-scene__topline > span:last-child { margin-left: auto; color: #6d8b8b; font-size: 11px; font-weight: 500; letter-spacing: .12em; }
.space-scene__live-dot { width: 7px; height: 7px; border-radius: 50%; background: #4c9c8f; box-shadow: 0 0 0 5px rgba(94,167,153,.12); }
.space-scene__room-labels { position: absolute; z-index: 3; top: 66px; left: 9%; right: 9%; display: flex; justify-content: space-between; pointer-events: none; }
.space-scene__room-labels span { padding: 8px 13px; border: 1px solid rgba(255,255,255,.95); border-radius: 20px; background: rgba(255,255,255,.65); color: #416973; box-shadow: 0 6px 20px rgba(43,91,98,.08),inset 0 1px #fff; font-size: 11px; font-weight: 600; letter-spacing: .08em; backdrop-filter: blur(12px); }
.space-scene__room-labels span:nth-child(2) { background: rgba(255,247,229,.8); color: #947341; }
.space-scene__caption { position: absolute; z-index: 3; left: 26px; bottom: 26px; display: grid; gap: 7px; pointer-events: none; color: #234d58; }
.space-scene__caption span { color: #97794f; font-size: 10px; font-weight: 600; letter-spacing: .16em; }
.space-scene__caption strong { font-family: 'STSong','Songti SC',serif; font-size: 27px; font-weight: 600; letter-spacing: .06em; line-height: 1.1; }
.space-scene__caption small { color: #6d8587; font-size: 11px; }
.space-scene__coordinates { position: absolute; z-index: 3; right: 24px; bottom: 26px; color: #829693; font-size: 8px; letter-spacing: .12em; }
.space-scene__coordinates span { display: block; margin-top: 9px; text-align: right; letter-spacing: 5px; color: #bc9a67; }
.space-scene__fallback { position: absolute; z-index: 2; inset: 0; display: flex; align-items: center; justify-content: center; gap: 16px; }
.space-scene__fallback span { padding: 28px 18px; border: 1px solid white; border-radius: 18px; background: rgba(255,255,255,.65); color: #416973; box-shadow: 0 15px 28px rgba(43,91,98,.12); }
.space-scene--compact { height: 330px; }
.space-scene--compact .space-scene__caption strong { font-size: 21px; }
.space-scene--compact .space-scene__caption small { display: none; }
@media (max-width:600px) {
 .space-scene { height: 300px; border-radius: 22px; }
 .space-scene__topline { top: 20px; left: 20px; right: 20px; font-size: 9px; }
 .space-scene__room-labels { top: 52px; left: 6%; right: 6%; }
 .space-scene__room-labels span { font-size: 9px; padding: 6px 10px; }
 .space-scene__caption { left: 20px; bottom: 21px; }
 .space-scene__caption strong { font-size: 22px; }
 .space-scene__caption small,.space-scene__coordinates { display: none; }
}
</style>
