import React, { useState } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'

/**
 * Interactive k = 10 Privacy Gate Simulator.
 * Lets judges drag a true cohort size (1 to maxCount) and watch the 66-patient
 * dot matrix flip between safe disclosure (>= 10) and k = 10 suppression (< 10).
 */
export default function PrivacyGateSimulator({ maxCount = 66, minThreshold = 10 }) {
  const [cohortSize, setCohortSize] = useState(maxCount)
  const isSuppressed = cohortSize < minThreshold
  const totalDots = Math.min(66, Math.max(11, maxCount))

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="privacy-gate-slider" className="font-medium text-ink-2">
            True cohort size
          </label>
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${
              isSuppressed ? 'text-danger-ink' : 'text-accent'
            }`}
          >
            {cohortSize} {cohortSize === 1 ? 'patient' : 'patients'}
          </span>
        </div>

        <input
          id="privacy-gate-slider"
          type="range"
          min={1}
          max={totalDots}
          value={cohortSize}
          onChange={(e) => setCohortSize(Number(e.target.value))}
          className="h-8 w-full cursor-pointer accent-accent"
        />

        <div className="flex justify-between font-mono text-xs text-ink-mute tabular-nums">
          <span>1 (unsafe)</span>
          <span>k = {minThreshold} threshold</span>
          <span>{totalDots}</span>
        </div>
      </div>

      {/* 11 x 6 patient dot matrix */}
      <div
        aria-hidden="true"
        className="grid grid-cols-11 gap-1.5 rounded-lg border border-line bg-subtle p-3"
      >
        {Array.from({ length: totalDots }, (_, idx) => {
          const active = idx < cohortSize
          const dotColor = !active
            ? 'bg-line'
            : isSuppressed
              ? 'bg-danger'
              : 'bg-accent'
          return (
            <span
              key={idx}
              className={`aspect-square rounded-full transition-colors duration-150 ${dotColor}`}
            />
          )
        })}
      </div>

      {/* Live API Verdict */}
      <div
        role="status"
        className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs ${
          isSuppressed
            ? 'border-danger-line bg-danger-soft text-danger-ink'
            : 'border-ok-line bg-ok-soft text-ok-ink'
        }`}
      >
        {isSuppressed ? (
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        ) : (
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="font-semibold">
            {isSuppressed
              ? `Suppressed: API returns "< ${minThreshold}"`
              : `Disclosed: API returns ${cohortSize} patients`}
          </p>
          <p className="mt-0.5 font-mono text-xs opacity-90">
            {isSuppressed ? 'patient_count = null' : `patient_count = ${cohortSize}`}
          </p>
        </div>
      </div>
    </div>
  )
}
