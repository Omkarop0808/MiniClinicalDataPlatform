import React, { useEffect, useId, useRef } from 'react'
import gsap from 'gsap'
import { Database, Lock, ShieldCheck, SlidersHorizontal } from 'lucide-react'

/**
 * Magic UI-inspired BorderBeam adapted to Hallmark OKLCH tokens.
 * Uses CSS @property --beam-angle + mask-composite so only a crisp 1.5px light
 * beam glides along the container perimeter (zero purple/neon gradients, respects
 * prefers-reduced-motion).
 */
export function BorderBeam({ tone = 'accent', className = '' }) {
  const toneClass =
    tone === 'ok'
      ? 'magic-border-beam-ok'
      : tone === 'danger'
        ? 'magic-border-beam-danger'
        : 'magic-border-beam-accent'

  return (
    <div
      aria-hidden="true"
      className={`magic-border-beam pointer-events-none absolute inset-0 rounded-[inherit] ${toneClass} ${className}`}
    />
  )
}

/**
 * Magic UI-inspired architectural DotPattern SVG backdrop.
 * Uses semantic --c-grid-dot token with a soft radial mask fade.
 */
export function DotPattern({
  width = 18,
  height = 18,
  cx = 1,
  cy = 1,
  cr = 0.9,
  className = '',
}) {
  const patternId = useId()
  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    >
      <defs>
        <pattern
          id={patternId}
          width={width}
          height={height}
          patternUnits="userSpaceOnUse"
          patternContentUnits="userSpaceOnUse"
        >
          <circle cx={cx} cy={cy} r={cr} fill="var(--c-grid-dot)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" strokeWidth={0} fill={`url(#${patternId})`} />
    </svg>
  )
}

/**
 * Magic UI-inspired NumberTicker with GSAP easing, tabular-nums,
 * decimal precision support, and instant snap on prefers-reduced-motion.
 */
export function NumberTicker({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}) {
  const numRef = useRef(null)

  useEffect(() => {
    const el = numRef.current
    if (!el || typeof value !== 'number' || Number.isNaN(value)) return

    const format = (n) =>
      `${prefix}${n.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}${suffix}`

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      el.textContent = format(value)
      return
    }

    const obj = { current: 0 }
    const tween = gsap.to(obj, {
      current: value,
      duration: 0.45,
      ease: 'power3.out',
      onUpdate: () => {
        el.textContent = format(decimals > 0 ? obj.current : Math.round(obj.current))
      },
    })
    return () => tween.kill()
  }, [value, decimals, prefix, suffix])

  if (typeof value !== 'number' || Number.isNaN(value)) {
    return <span className={className}>{value}</span>
  }

  return (
    <span ref={numRef} className={`tabular-nums ${className}`}>
      {prefix}
      {value.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  )
}

/**
 * Magic UI-inspired AnimatedPipelineBeam across Stages 1 to 4.
 * Renders a dual-layer SVG cubic-bezier conduit with animated clinical petrol
 * shuttle beam and directional stage anchors.
 */
export function AnimatedPipelineBeam({
  rawRows = 1891032,
  cleanRows = 1889713,
  rejectedRows = 1319,
  pseudonymizedIds = 228192,
}) {
  const gradId = useId()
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
          className="pointer-events-none absolute left-0 top-1/2 hidden h-10 w-full -translate-y-1/2 lg:block"
          viewBox="0 0 1000 40"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--c-accent)" stopOpacity="0.25" />
              <stop offset="50%" stopColor="var(--c-accent)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--c-ok)" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <path
            d="M 80 20 C 210 6, 290 34, 420 20 C 550 6, 650 34, 780 20 L 920 20"
            fill="none"
            stroke="var(--c-line)"
            strokeWidth="1.5"
          />
          <path
            d="M 80 20 C 210 6, 290 34, 420 20 C 550 6, 650 34, 780 20 L 920 20"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2.25"
            strokeDasharray="48 208"
            strokeLinecap="round"
            className="clinical-beam-dash"
          />
        </svg>

        {nodes.map((node) => {
          const Icon = node.icon
          return (
            <div
              key={node.label}
              className={`relative z-10 flex items-center gap-3 rounded-lg border px-3.5 py-2.5 transition-colors duration-150 ${
                node.highlight
                  ? 'border-accent-line bg-accent-soft'
                  : 'border-line bg-subtle hover:border-line-strong'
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
