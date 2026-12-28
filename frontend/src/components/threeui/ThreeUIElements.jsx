import React, { useRef, useState } from 'react'
import { Database, Lock, ShieldCheck, SlidersHorizontal } from 'lucide-react'

/**
 * ThreeUI-inspired Shader / Light-Field Primary Button using Hallmark tokens.
 */
export function ShaderButton({
  children,
  className = '',
  disabled = false,
  type = 'button',
  ...props
}) {
  const [spot, setSpot] = useState({ x: 50, y: 50, active: false })

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setSpot({ x, y, active: true })
  }

  return (
    <button
      type={type}
      disabled={disabled}
      onPointerMove={handleMove}
      onPointerLeave={() => setSpot((s) => ({ ...s, active: false }))}
      style={{
        backgroundImage: spot.active
          ? `radial-gradient(circle 90px at ${spot.x}% ${spot.y}%, var(--c-selection-bg), transparent 70%)`
          : undefined,
      }}
      className={`relative inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap overflow-hidden rounded-lg bg-accent px-4 text-sm font-medium text-on-accent shadow-control transition-[background-color,transform,box-shadow] duration-150 hover:bg-accent-hover hover:shadow-elevated active:bg-accent-active disabled:pointer-events-none disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

/**
 * ThreeUI-inspired Tactile 3D Perspective Card using Hallmark OKLCH tokens.
 */
export function TactileHoloCard({ children, className = '' }) {
  const cardRef = useRef(null)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50, hovered: false })

  const onMove = (e) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = cardRef.current?.getBoundingClientRect()
    if (!rect) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 4.0,
      ry: (px - 0.5) * 4.0,
      sx: px * 100,
      sy: py * 100,
      hovered: true,
    })
  }

  return (
    <div
      ref={cardRef}
      onPointerMove={onMove}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0, sx: 50, sy: 50, hovered: false })}
      style={{
        transform: tilt.hovered
          ? `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`
          : 'perspective(900px) rotateX(0deg) rotateY(0deg)',
        transition: tilt.hovered ? 'transform 80ms ease-out' : 'transform 260ms ease-out',
      }}
      className={`relative overflow-hidden rounded-xl border border-line ${
        className.includes('bg-') ? '' : 'bg-card'
      } ${className}`}
    >
      {tilt.hovered && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background: `radial-gradient(circle 220px at ${tilt.sx}% ${tilt.sy}%, var(--c-accent-soft), transparent 70%)`,
          }}
        />
      )}
      {children}
    </div>
  )
}

/**
 * Magic UI-inspired Animated 4-Stage Pipeline Beam Strip.
 */
export function PipelineFlowBeam({
  rawRows = 1891032,
  cleanRows = 1889713,
  rejectedRows = 1319,
  pseudonymizedIds = 228192,
}) {
  const nodes = [
    {
      label: '1. Ingest',
      metric: `${rawRows.toLocaleString()} raw`,
      sub: '4 CSVs, string-first',
      icon: Database,
    },
    {
      label: '2. Normalize',
      metric: `${rejectedRows.toLocaleString()} logged`,
      sub: 'ISO dates, 5 labs fixed',
      icon: SlidersHorizontal,
    },
    {
      label: '3. Privacy',
      metric: `${pseudonymizedIds.toLocaleString()} IDs`,
      sub: 'HMAC, ±180d shift',
      icon: Lock,
    },
    {
      label: '4. Query Gate',
      metric: `${cleanRows.toLocaleString()} clean`,
      sub: 'k = 10 aggregate only',
      icon: ShieldCheck,
      highlight: true,
    },
  ]

  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-card px-5 py-4">
      <div className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1/2 hidden h-6 w-full -translate-y-1/2 lg:block"
          viewBox="0 0 1000 24"
          preserveAspectRatio="none"
        >
          <line x1="80" y1="12" x2="920" y2="12" stroke="var(--c-line)" strokeWidth="1.5" />
          <line
            x1="80"
            y1="12"
            x2="920"
            y2="12"
            stroke="var(--c-accent)"
            strokeWidth="2"
            strokeDasharray="36 220"
            strokeLinecap="round"
            className="clinical-beam-dash"
          />
        </svg>

        {nodes.map((node) => {
          const Icon = node.icon
          return (
            <div
              key={node.label}
              className={`relative z-10 flex items-center gap-3 rounded-lg border px-3.5 py-2.5 ${
                node.highlight
                  ? 'border-accent-line bg-accent-soft'
                  : 'border-line bg-subtle'
              }`}
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center ${
                  node.highlight ? 'text-accent' : 'text-accent-ink'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-mute">{node.label}</p>
                <p className="truncate font-mono text-xs font-semibold text-ink tabular-nums">
                  {node.metric}
                </p>
                <p className="truncate text-xs text-ink-mute">{node.sub}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
