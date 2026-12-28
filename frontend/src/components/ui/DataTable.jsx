import React from 'react'

/**
 * shadcn/ui-pattern bordered Table primitives using Hallmark OKLCH tokens.
 * Sentence-case untracked headers per Hallmark Floor Rule 9.
 */
export function TableFrame({ children, className = '' }) {
  return (
    <div className={`overflow-x-auto rounded-lg border border-line bg-card ${className}`}>
      {children}
    </div>
  )
}

export function Table({ children, className = '' }) {
  return <table className={`w-full border-collapse text-left text-sm ${className}`}>{children}</table>
}

export function TableHeader({ children, className = '' }) {
  return (
    <thead className={`border-b border-line bg-subtle text-xs font-semibold text-ink-mute ${className}`}>
      {children}
    </thead>
  )
}

export function TableBody({ children, className = '' }) {
  return <tbody className={`divide-y divide-line bg-card ${className}`}>{children}</tbody>
}

export function TableRow({ children, className = '' }) {
  return (
    <tr className={`transition-colors duration-100 hover:bg-subtle ${className}`}>
      {children}
    </tr>
  )
}

export function TableHead({ children, align = 'left', className = '' }) {
  const alignCls = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
  return <th className={`px-4 py-3 font-semibold ${alignCls} ${className}`}>{children}</th>
}

export function TableCell({ children, align = 'left', className = '' }) {
  const alignCls = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
  return <td className={`px-4 py-3 align-middle ${alignCls} ${className}`}>{children}</td>
}
