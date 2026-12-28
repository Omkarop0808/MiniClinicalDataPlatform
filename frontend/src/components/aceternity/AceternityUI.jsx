import React, { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'

/**
 * Aceternity UI-inspired BentoGrid container for asymmetric 12-column clinical workbenches.
 */
export function BentoGrid({ children, className = '' }) {
  return <div className={`grid gap-5 ${className}`}>{children}</div>
}

/**
 * Aceternity UI-inspired BentoCard with flat Hallmark hairline discipline (no border+shadow stacking).
 */
export function BentoCard({ children, className = '' }) {
  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-line bg-card transition-colors duration-150 hover:border-line-strong ${className}`}
    >
      {children}
    </div>
  )
}

/**
 * Aceternity UI-inspired TracingBeam vertical progress rail.
 * Draws a crisp vertical clinical track with a GSAP-animated petrol beam
 * tracing down through multi-step clinical funnels.
 */
export function TracingBeam({ children, className = '' }) {
  const beamRef = useRef(null)

  useEffect(() => {
    const el = beamRef.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      gsap.set(el, { scaleY: 1 })
      return
    }
    const tween = gsap.fromTo(
      el,
      { scaleY: 0 },
      { scaleY: 1, duration: 0.7, ease: 'power3.out' }
    )
    return () => tween.kill()
  }, [])

  return (
    <div className={`relative pl-6 ${className}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-2 top-3 w-0.5 bg-line"
      >
        <div
          ref={beamRef}
          className="h-full w-full origin-top bg-accent"
        />
      </div>
      {children}
    </div>
  )
}

/**
 * Aceternity UI-inspired CardHoverEffect for the Recommended Clinical Questions strip.
 * Glides a quiet petrol/hover pill behind the hovered preset using GPU transform only
 * (zero width/height/left/top CSS transitions, compliant with Hallmark Floor Rule #2).
 */
export function CardHoverEffect({ items, activeId, onSelect, className = '' }) {
  const containerRef = useRef(null)
  const itemRefs = useRef({})
  const [hoverRect, setHoverRect] = useState(null)

  const handleEnter = (id) => {
    const container = containerRef.current
    const el = itemRefs.current[id]
    if (!container || !el) return
    const cRect = container.getBoundingClientRect()
    const eRect = el.getBoundingClientRect()
    setHoverRect({
      x: eRect.left - cRect.left,
      y: eRect.top - cRect.top,
      w: eRect.width,
      h: eRect.height,
    })
  }

  return (
    <div
      ref={containerRef}
      onPointerLeave={() => setHoverRect(null)}
      className={`relative flex flex-wrap gap-2 ${className}`}
    >
      {hoverRect && (
        <div
          aria-hidden="true"
          style={{
            width: `${hoverRect.w}px`,
            height: `${hoverRect.h}px`,
            transform: `translate3d(${hoverRect.x}px, ${hoverRect.y}px, 0)`,
          }}
          className="pointer-events-none absolute left-0 top-0 rounded-lg bg-hover transition-transform duration-150 ease-out"
        />
      )}
      {items.map((preset) => {
        const isActive = activeId === preset.id
        const toneCls =
          preset.tone === 'rose'
            ? isActive
              ? 'border-danger-line bg-danger-soft text-danger-ink'
              : 'border-danger-line/70 bg-transparent text-danger-ink hover:border-danger-line'
            : isActive
              ? 'border-accent bg-accent-soft text-accent-ink'
              : 'border-line bg-transparent text-ink-2 hover:border-line-strong hover:text-ink'

        return (
          <button
            key={preset.id}
            ref={(node) => {
              if (node) itemRefs.current[preset.id] = node
            }}
            type="button"
            onPointerEnter={() => handleEnter(preset.id)}
            onFocus={() => handleEnter(preset.id)}
            onClick={() => onSelect(preset)}
            className={`relative z-10 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${toneCls}`}
          >
            {preset.label}
          </button>
        )
      })}
    </div>
  )
}
