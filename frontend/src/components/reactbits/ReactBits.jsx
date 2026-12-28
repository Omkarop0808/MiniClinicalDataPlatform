import React, { useEffect, useRef, useState } from 'react'
import {
  Calendar,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FlaskConical,
  Link2,
  Pill,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react'

const CIPHER_GLYPHS = '0123456789ABCDEF'

/**
 * React Bits-inspired DecryptedText reveal for HIPAA proofs and query hashes.
 * Runs a brief deterministic hex-to-clear settle (320ms, zero layout shift)
 * and snaps immediately when prefers-reduced-motion is enabled.
 */
export function DecryptedText({ text, className = '' }) {
  const target = String(text ?? '')
  const [display, setDisplay] = useState(target)

  useEffect(() => {
    if (!target) {
      setDisplay('')
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplay(target)
      return
    }
    let frame = 0
    const totalFrames = 10
    const interval = window.setInterval(() => {
      frame += 1
      const revealCount = Math.floor((frame / totalFrames) * target.length)
      if (frame >= totalFrames) {
        setDisplay(target)
        window.clearInterval(interval)
        return
      }
      const next = target
        .split('')
        .map((ch, idx) => {
          if (idx < revealCount || ch === ' ' || ch === '=' || ch === ':' || ch === ',') {
            return ch
          }
          return CIPHER_GLYPHS[(idx * 7 + frame * 3) % CIPHER_GLYPHS.length]
        })
        .join('')
      setDisplay(next)
    }, 32)
    return () => window.clearInterval(interval)
  }, [target])

  return <span className={className}>{display}</span>
}

/**
 * React Bits-inspired SpotlightCard bound to Hallmark OKLCH tokens.
 * Uses CSS custom properties (--spot-x / --spot-y) on DOM ref to avoid
 * React re-renders on pointermove.
 */
export function SpotlightCard({ children, className = '' }) {
  const cardRef = useRef(null)
  const [active, setActive] = useState(false)

  const handleMove = (e) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`)
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`)
    if (!active) setActive(true)
  }

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={() => setActive(false)}
      className={`relative overflow-hidden rounded-xl border border-line bg-card transition-colors duration-150 hover:border-line-strong ${className}`}
    >
      <div
        aria-hidden="true"
        className={`spotlight-surface pointer-events-none absolute inset-0 transition-opacity duration-200 ${
          active ? 'opacity-65' : 'opacity-0'
        }`}
      />
      <div className="relative z-10">{children}</div>
    </div>
  )
}

/**
 * Segmented filter bar (React Bits + shadcn TabsList) with GPU-only sliding pill indicator.
 */
export function SegmentedControl({ options, value, onChange }) {
  const containerRef = useRef(null)
  const tabRefs = useRef({})
  const [pill, setPill] = useState(null)

  useEffect(() => {
    const container = containerRef.current
    const activeEl = tabRefs.current[value]
    if (!container || !activeEl) return
    const cRect = container.getBoundingClientRect()
    const aRect = activeEl.getBoundingClientRect()
    setPill({
      x: aRect.left - cRect.left,
      y: aRect.top - cRect.top,
      w: aRect.width,
      h: aRect.height,
    })
  }, [value, options])

  return (
    <div
      ref={containerRef}
      role="tablist"
      className="relative inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-subtle p-1"
    >
      {pill && (
        <div
          aria-hidden="true"
          style={{
            width: `${pill.w}px`,
            height: `${pill.h}px`,
            transform: `translate3d(${pill.x}px, ${pill.y}px, 0)`,
          }}
          className="pointer-events-none absolute left-0 top-0 rounded-md bg-card shadow-control transition-transform duration-150 ease-out"
        />
      )}
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            ref={(node) => {
              if (node) tabRefs.current[opt.value] = node
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
              active ? 'text-ink' : 'text-ink-mute hover:text-ink'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                  active ? 'bg-accent-soft text-accent-ink' : 'bg-hover text-ink-mute'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Semantic CSV / Clinical Table Pill with consistent domain icon.
 */
export function ClinicalTablePill({ tableName }) {
  const key = String(tableName || '').replace('.csv', '').toLowerCase()
  const map = {
    patients: {
      icon: Users,
      cls: 'border-info-line bg-info-soft text-info-ink',
    },
    conditions: {
      icon: Stethoscope,
      cls: 'border-line-strong bg-subtle text-ink',
    },
    medications: {
      icon: Pill,
      cls: 'border-accent-line bg-accent-soft text-accent-ink',
    },
    observations: {
      icon: FlaskConical,
      cls: 'border-warn-line bg-warn-soft text-warn-ink',
    },
    all_tables: {
      icon: ShieldCheck,
      cls: 'border-line-strong bg-subtle text-ink-2',
    },
  }
  const cfg = map[key] || {
    icon: FileSpreadsheet,
    cls: 'border-line bg-subtle text-ink-2',
  }
  const Icon = cfg.icon

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${cfg.cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {tableName}
    </span>
  )
}

/**
 * Semantic Normalization Rule Tag with domain-specific icon & OKLCH color meaning.
 */
export function NormalizationRuleBadge({ ruleName }) {
  const map = {
    UNIFY_DATE_FORMAT: {
      icon: Calendar,
      label: 'Unify Date Format',
      cls: 'border-info-line bg-info-soft text-info-ink',
    },
    REMOVE_DUPLICATES: {
      icon: Copy,
      label: 'Remove Duplicates',
      cls: 'border-warn-line bg-warn-soft text-warn-ink',
    },
    NORMALIZE_GENERIC_DRUGS: {
      icon: Pill,
      label: 'Generic Drug Names',
      cls: 'border-accent-line bg-accent-soft text-accent-ink',
    },
    STANDARDIZE_LAB_UNITS: {
      icon: FlaskConical,
      label: 'Standardize Lab Units',
      cls: 'border-info-line bg-info-soft text-info-ink',
    },
    CHECK_REFERENTIAL_INTEGRITY: {
      icon: Link2,
      label: 'Referential Integrity',
      cls: 'border-line-strong bg-subtle text-ink-2',
    },
    PRESERVE_CLINICAL_NULLS: {
      icon: CheckCircle2,
      label: 'Preserve Valid NULLs',
      cls: 'border-ok-line bg-ok-soft text-ok-ink',
    },
  }
  const cfg = map[ruleName] || {
    icon: ShieldCheck,
    label: ruleName,
    cls: 'border-line bg-subtle text-ink-2',
  }
  const Icon = cfg.icon

  return (
    <div className="flex flex-col gap-0.5">
      <span
        className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${cfg.cls}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        {cfg.label}
      </span>
      <span className="pl-0.5 font-mono text-xs text-ink-mute">{ruleName}</span>
    </div>
  )
}
