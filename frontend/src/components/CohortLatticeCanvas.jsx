import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

/**
 * ThreeUI-style WebGL + Custom GLSL Shader Cohort Privacy Lattice.
 *
 * Combines:
 * 1. Fibonacci population sphere (de-identified patients).
 * 2. Surgical-teal inner matched cohort cluster.
 * 3. Geodesic k=10 wireframe shield.
 * 4. Custom GLSL ShaderMaterial volumetric orbital scan ring.
 *
 * Respects `prefers-reduced-motion` and degrades gracefully if WebGL is unavailable.
 */
export default function CohortLatticeCanvas({ totalCount = 3539, matchedCount = 66 }) {
  const containerRef = useRef(null)
  const [webglFailed, setWebglFailed] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let renderer
    let frameId
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      })
    } catch {
      setWebglFailed(true)
      return
    }

    const isMobile = window.innerWidth < 768
    const width = container.clientWidth || 300
    const height = container.clientHeight || 240
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2))
    renderer.setSize(width, height)
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100)
    camera.position.z = 4.6

    const group = new THREE.Group()
    scene.add(group)

    // 1. Outer population lattice (muted slate points on Fibonacci sphere)
    const outerPointsCount = isMobile ? 180 : 280
    const outerPos = new Float32Array(outerPointsCount * 3)
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    for (let i = 0; i < outerPointsCount; i++) {
      const y = 1 - (i / (outerPointsCount - 1)) * 2
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = goldenAngle * i
      const radius = 1.62
      outerPos[i * 3] = Math.cos(theta) * r * radius
      outerPos[i * 3 + 1] = y * radius
      outerPos[i * 3 + 2] = Math.sin(theta) * r * radius
    }
    const outerGeo = new THREE.BufferGeometry()
    outerGeo.setAttribute('position', new THREE.BufferAttribute(outerPos, 3))
    const outerMat = new THREE.PointsMaterial({
      color: 0x64748b,
      size: 0.044,
      transparent: true,
      opacity: 0.48,
    })
    group.add(new THREE.Points(outerGeo, outerMat))

    // 2. Matched cohort core (surgical teal cluster)
    const ratio = totalCount > 0 ? Math.min(1, Math.max(0.08, matchedCount / totalCount)) : 0.1
    const innerPointsCount = Math.max(42, Math.min(140, Math.round(ratio * 620)))
    const innerPos = new Float32Array(innerPointsCount * 3)
    for (let i = 0; i < innerPointsCount; i++) {
      const y = 1 - (i / (innerPointsCount - 1)) * 2
      const r = Math.sqrt(Math.max(0, 1 - y * y))
      const theta = goldenAngle * i * 1.7
      const radius = 0.68 + (i % 5) * 0.055
      innerPos[i * 3] = Math.cos(theta) * r * radius
      innerPos[i * 3 + 1] = y * radius
      innerPos[i * 3 + 2] = Math.sin(theta) * r * radius
    }
    const innerGeo = new THREE.BufferGeometry()
    innerGeo.setAttribute('position', new THREE.BufferAttribute(innerPos, 3))
    const innerMat = new THREE.PointsMaterial({
      color: 0x0d6e6e,
      size: 0.078,
      transparent: true,
      opacity: 0.96,
    })
    group.add(new THREE.Points(innerGeo, innerMat))

    // 3. Delicate geodesic k=10 privacy shield wireframe
    const icosaGeo = new THREE.IcosahedronGeometry(1.16, 1)
    const wireGeo = new THREE.WireframeGeometry(icosaGeo)
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x0d6e6e,
      transparent: true,
      opacity: 0.24,
    })
    const shield = new THREE.LineSegments(wireGeo, wireMat)
    group.add(shield)

    // 4. Custom GLSL ShaderMaterial orbital privacy-scan ring (ThreeUI signature)
    const ringGeo = new THREE.RingGeometry(1.36, 1.43, 96)
    const ringMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x0d6e6e) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float angle = atan(p.y, p.x);
          float pulse = 0.45 + 0.55 * sin(angle * 2.0 - uTime * 1.6);
          float alpha = smoothstep(0.15, 0.95, pulse) * 0.36;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = Math.PI * 0.38
    ring.rotation.y = Math.PI * 0.14
    group.add(ring)

    let targetX = 0
    let targetY = 0
    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect()
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
      targetY = nx * 0.38
      targetX = ny * 0.28
    }
    container.addEventListener('pointermove', onPointerMove)

    const onResize = () => {
      if (!container) return
      const w = container.clientWidth || 300
      const h = container.clientHeight || 240
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const startTime = performance.now()
    let isVisible = true

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting
      },
      { threshold: 0.05 }
    )
    observer.observe(container)

    // Render initial frame immediately so offscreen/mobile full-page views are never blank
    renderer.render(scene, camera)

    const animate = () => {
      if (!reducedMotion && isVisible) {
        const t = (performance.now() - startTime) * 0.001
        ringMat.uniforms.uTime.value = t
        group.rotation.y += 0.0026
        shield.rotation.x -= 0.0014
        ring.rotation.z = t * 0.22
        group.rotation.x += (targetX - group.rotation.x) * 0.045
        group.rotation.z += (-targetY * 0.25 - group.rotation.z) * 0.045
        renderer.render(scene, camera)
      }
      if (!reducedMotion) {
        frameId = requestAnimationFrame(animate)
      }
    }
    if (!reducedMotion) {
      frameId = requestAnimationFrame(animate)
    }

    return () => {
      observer.disconnect()
      if (frameId) cancelAnimationFrame(frameId)
      container.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('resize', onResize)
      outerGeo.dispose()
      outerMat.dispose()
      innerGeo.dispose()
      innerMat.dispose()
      icosaGeo.dispose()
      wireGeo.dispose()
      wireMat.dispose()
      ringGeo.dispose()
      ringMat.dispose()
      renderer.dispose()
    }
  }, [totalCount, matchedCount])

  if (webglFailed) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-lg bg-subtle text-xs text-ink-mute">
        Cohort Privacy Shield ({matchedCount} / {totalCount.toLocaleString()})
      </div>
    )
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        aria-label={`Interactive 3D GLSL privacy lattice visualizing ${matchedCount} matched cohort patients inside ${totalCount} anonymized records`}
      />
      <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-ink-mute">
        <span>GLSL k=10 shield</span>
        <span className="tabular-nums">
          <span className="font-mono">
            {matchedCount} / {totalCount.toLocaleString()}
          </span>{' '}
          nodes
        </span>
      </div>
    </div>
  )
}
