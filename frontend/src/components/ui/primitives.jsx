import React from 'react'

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}) {
  const base =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50'
  const variants = {
    primary: 'bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-active',
    secondary:
      'border border-line bg-card text-ink-2 hover:border-line-strong hover:bg-subtle active:bg-hover',
    ghost: 'text-ink-mute hover:bg-hover hover:text-ink',
    danger:
      'border border-danger-line bg-danger-soft text-danger-ink hover:bg-danger-line/40',
  }
  const sizes = {
    sm: 'h-8 px-3 text-xs',
    md: 'h-9 px-4 text-sm',
    lg: 'h-10 px-5 text-sm',
  }
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  )
}

export function Badge({ children, tone = 'neutral', className = '' }) {
  const tones = {
    neutral: 'border-line bg-subtle text-ink-2',
    teal: 'border-accent-line bg-accent-soft text-accent-ink',
    emerald: 'border-ok-line bg-ok-soft text-ok-ink',
    rose: 'border-danger-line bg-danger-soft text-danger-ink',
    amber: 'border-warn-line bg-warn-soft text-warn-ink',
    info: 'border-info-line bg-info-soft text-info-ink',
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function Panel({ children, className = '' }) {
  return <section className={`rounded-xl border border-line bg-card ${className}`}>{children}</section>
}

export function FieldLabel({ htmlFor, children, hint }) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <label htmlFor={htmlFor} className="text-xs font-medium text-ink-2">
        {children}
      </label>
      {hint && <span className="text-xs text-ink-mute">{hint}</span>}
    </div>
  )
}

export function TextInput({ className = '', ...props }) {
  return (
    <input
      className={`h-9 w-full rounded-lg border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-ink-mute transition-colors duration-150 hover:border-ink-mute focus:border-accent ${className}`}
      {...props}
    />
  )
}

export function SelectInput({ className = '', children, ...props }) {
  return (
    <select
      className={`h-9 w-full rounded-lg border border-line-strong bg-card px-3 text-sm text-ink transition-colors duration-150 hover:border-ink-mute focus:border-accent ${className}`}
      {...props}
    >
      {children}
    </select>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="h-14 animate-pulse rounded-xl border border-line bg-card" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-72 animate-pulse rounded-xl border border-line bg-card lg:col-span-2" />
        <div className="h-72 animate-pulse rounded-xl border border-line bg-card" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-line bg-card" />
        ))}
      </div>
    </div>
  )
}
