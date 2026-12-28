import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

/**
 * Custom searchable combobox matching the warm alabaster & surgical petrol design system.
 * Replaces native browser <datalist> (which renders an unstyled dark popup in Chromium)
 * while preserving both free-text typing and clean dropdown selection.
 */
export function DrugCombobox({
  id,
  value,
  onChange,
  options = [],
  placeholder = 'e.g. metformin, lisinopril, warfarin',
}) {
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const filtered = useMemo(() => {
    const q = (value || '').trim().toLowerCase()
    if (!q) return options
    return options.filter((opt) => opt.generic_name.toLowerCase().includes(q))
  }, [options, value])

  useEffect(() => {
    setHighlightedIndex(0)
  }, [value, open])

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const selectOption = (name) => {
    onChange(name)
    setOpen(false)
    inputRef.current?.focus()
  }

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      setHighlightedIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightedIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && open && filtered[highlightedIndex]) {
      e.preventDefault()
      selectOption(filtered[highlightedIndex].generic_name)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          className="h-10 w-full rounded-lg border border-line bg-card pl-3 pr-14 text-sm text-ink placeholder:text-ink-mute transition-colors duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              aria-label="Clear drug filter"
              onClick={() => {
                onChange('')
                setOpen(false)
                inputRef.current?.focus()
              }}
              className="flex h-7 w-7 items-center justify-center rounded-md text-ink-mute transition-colors hover:bg-hover hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Toggle drug dropdown"
            tabIndex={-1}
            onClick={() => {
              setOpen((prev) => !prev)
              inputRef.current?.focus()
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-mute transition-colors hover:bg-hover hover:text-ink"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-60 overflow-y-auto rounded-xl border border-line bg-card p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-xs text-ink-mute">
              No catalog match for &ldquo;{value}&rdquo; — press Run Query to search directly.
            </li>
          ) : (
            filtered.slice(0, 60).map((opt, idx) => {
              const isSelected =
                (value || '').trim().toLowerCase() === opt.generic_name.toLowerCase()
              const isHighlighted = idx === highlightedIndex
              return (
                <li
                  key={opt.generic_name}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    selectOption(opt.generic_name)
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    isSelected
                      ? 'bg-accent-soft font-medium text-accent-ink'
                      : isHighlighted
                      ? 'bg-hover text-ink'
                      : 'text-ink-2'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-accent opacity-100' : 'opacity-0'
                      }`}
                    />
                    <span className="truncate">{opt.generic_name}</span>
                  </span>
                  {typeof opt.patient_count === 'number' && (
                    <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-mute tabular-nums">
                      {opt.patient_count.toLocaleString()}
                    </span>
                  )}
                </li>
              )
            })
          )}
        </ul>
      )}
    </div>
  )
}
