import React, { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
gsap.registerPlugin(ScrollTrigger)
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Command,
  Database,
  FileWarning,
  Filter,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import PrivacyGateSimulator from './components/PrivacyGateSimulator.jsx'
import {
  BentoGrid,
  CardHoverEffect,
  TracingBeam,
} from './components/aceternity/AceternityUI.jsx'
import {
  AnimatedPipelineBeam,
  BorderBeam,
  DotPattern,
  NumberTicker,
} from './components/magicui/MagicUI.jsx'
import {
  ClinicalTablePill,
  DecryptedText,
  NormalizationRuleBadge,
  SegmentedControl,
  SpotlightCard,
} from './components/reactbits/ReactBits.jsx'
import {
  ShaderButton,
  TactileHoloCard,
} from './components/threeui/ThreeUIElements.jsx'
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from './components/ui/DataTable.jsx'
import {
  Badge,
  Button,
  DashboardSkeleton,
  FieldLabel,
  Panel,
  SelectInput,
  TextInput,
} from './components/ui/primitives.jsx'

const TABS = [
  {
    id: 'research',
    label: 'Research Question',
    subtitle: 'Benchmark cohort answer, date-shift invariance proof, and interactive k = 10 privacy shield',
    icon: Activity,
  },
  {
    id: 'query',
    label: 'Safe Cohort Query',
    subtitle: 'Aggregate-only researcher workbench with k = 10 suppression and query audit log',
    icon: Search,
  },
  {
    id: 'audit',
    label: 'Pipeline & Audit',
    subtitle: 'Ingestion counts, normalization rule impacts, and PII-free rejection ledger',
    icon: Database,
  },
  {
    id: 'break',
    label: 'Break My Pipeline',
    subtitle: 'Isolated 4-attack adversarial resilience suite verifying privacy and validation rules',
    icon: ShieldAlert,
  },
]

const EMPTY_FILTERS = {
  diagnosis_code: '',
  diagnosis_contains: '',
  generic_drug: '',
  lab_code: '',
  lab_operator: '>',
  lab_threshold: '',
  lab_after_drug: false,
  min_age_at_drug: '',
  gender: '',
  race: '',
}

const RECOMMENDED_QUESTIONS = [
  {
    id: 'benchmark',
    label: 'Benchmark: Adult T2D + Metformin + HbA1c > 5.7%',
    tone: 'teal',
    filters: {
      ...EMPTY_FILTERS,
      diagnosis_code: '44054006',
      generic_drug: 'metformin',
      lab_code: '4548-4',
      lab_operator: '>',
      lab_threshold: '5.7',
      lab_after_drug: true,
      min_age_at_drug: '18',
    },
  },
  {
    id: 'hypertension',
    label: 'Hypertension + Lisinopril + Systolic BP > 140',
    tone: 'neutral',
    filters: {
      ...EMPTY_FILTERS,
      diagnosis_code: '59621000',
      generic_drug: 'lisinopril',
      lab_code: '8480-6',
      lab_operator: '>',
      lab_threshold: '140',
    },
  },
  {
    id: 'prediabetes',
    label: 'Prediabetes with HbA1c >= 6.0%',
    tone: 'neutral',
    filters: {
      ...EMPTY_FILTERS,
      diagnosis_code: '15777000',
      lab_code: '4548-4',
      lab_operator: '>=',
      lab_threshold: '6.0',
    },
  },
  {
    id: 'afib_warfarin',
    label: 'Atrial Fibrillation on Warfarin',
    tone: 'neutral',
    filters: {
      ...EMPTY_FILTERS,
      diagnosis_code: '49436004',
      generic_drug: 'warfarin',
    },
  },
  {
    id: 'privacy_attack',
    label: 'Test Privacy Gate (< 10 Rare Cohort)',
    tone: 'rose',
    filters: {
      ...EMPTY_FILTERS,
      diagnosis_code: '427089005',
    },
  },
]

export default function App() {
  const [activeTab, setActiveTab] = useState('research')
  const [research, setResearch] = useState(null)
  const [audit, setAudit] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [cmdOpen, setCmdOpen] = useState(false)

  // Tab 1: Quick natural-language / keyword clinical question input
  const [quickQuestion, setQuickQuestion] = useState('')

  // Tab 2: Cohort Query Builder state
  const [filters, setFilters] = useState({
    ...EMPTY_FILTERS,
    diagnosis_code: '44054006',
    generic_drug: 'metformin',
    lab_code: '4548-4',
    lab_operator: '>',
    lab_threshold: '5.7',
    lab_after_drug: true,
    min_age_at_drug: '18',
  })
  const [activePresetId, setActivePresetId] = useState('benchmark')
  const [validationError, setValidationError] = useState(null)
  const [queryResult, setQueryResult] = useState(null)
  const [querying, setQuerying] = useState(false)

  // Tab 3: Interactive Audit Table filters
  const [ruleScope, setRuleScope] = useState('all')
  const [rejectionReasonFilter, setRejectionReasonFilter] = useState('ALL')
  const [rejectionSearch, setRejectionSearch] = useState('')

  // Tab 4: Break My Pipeline state
  const [breakResult, setBreakResult] = useState(null)
  const [runningBreak, setRunningBreak] = useState(false)

  const funnelRef = useRef(null)
  const resultCardRef = useRef(null)
  const mainStageRef = useRef(null)

  const loadInitialData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [rqRes, auditRes, catRes] = await Promise.all([
        fetch('/api/research-question'),
        fetch('/api/audit/summary'),
        fetch('/api/catalog'),
      ])
      if (!rqRes.ok || !auditRes.ok || !catRes.ok) {
        throw new Error('Clinical Query API returned an error. Confirm the FastAPI server is running.')
      }
      setResearch(await rqRes.json())
      setAudit(await auditRes.json())
      setCatalog(await catRes.json())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadInitialData()
  }, [])

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setCmdOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (activeTab !== 'research' || !funnelRef.current || !research) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const bars = funnelRef.current.querySelectorAll('[data-funnel-bar]')
    const ctx = gsap.context(() => {
      gsap.fromTo(
        bars,
        { scaleX: 0, transformOrigin: 'left center' },
        { scaleX: 1, duration: 0.45, stagger: 0.06, ease: 'power3.out' }
      )
    }, funnelRef)
    return () => ctx.revert()
  }, [activeTab, research])

  useEffect(() => {
    if (!mainStageRef.current || loading) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const ctx = gsap.context(() => {
      const stages = mainStageRef.current.querySelectorAll('[data-stage-reveal]')
      if (stages.length > 0) {
        gsap.fromTo(
          stages,
          { y: 10, opacity: 0.01 },
          {
            y: 0,
            opacity: 1,
            duration: 0.38,
            stagger: 0.06,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        )
      }
      const scrollPanels = mainStageRef.current.querySelectorAll('[data-scroll-panel]')
      scrollPanels.forEach((panel) => {
        gsap.fromTo(
          panel,
          { y: 12, opacity: 0.01 },
          {
            y: 0,
            opacity: 1,
            duration: 0.36,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: panel,
              start: 'top 92%',
              once: true,
            },
          }
        )
      })
    }, mainStageRef)
    return () => ctx.revert()
  }, [activeTab, loading])

  useEffect(() => {
    if (!queryResult || !resultCardRef.current) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const tween = gsap.fromTo(
      resultCardRef.current,
      { y: 4, opacity: 0.88 },
      { y: 0, opacity: 1, duration: 0.22, ease: 'power2.out' }
    )
    return () => tween.kill()
  }, [queryResult])

  const filteredRules = useMemo(() => {
    const rules = audit?.normalization?.rules || []
    if (ruleScope === 'active') return rules.filter((r) => r.rows_affected > 0)
    if (ruleScope === 'clean') return rules.filter((r) => r.rows_affected === 0)
    return rules
  }, [audit, ruleScope])

  const filteredRejections = useMemo(() => {
    const rows = audit?.sample_rejections || []
    const q = rejectionSearch.trim().toLowerCase()
    return rows.filter((r) => {
      if (rejectionReasonFilter !== 'ALL' && r.reason_code !== rejectionReasonFilter) {
        return false
      }
      if (!q) return true
      return (
        String(r.source_row_num).includes(q) ||
        r.source_table.toLowerCase().includes(q) ||
        r.reason_code.toLowerCase().includes(q) ||
        r.reason_detail.toLowerCase().includes(q)
      )
    })
  }, [audit, rejectionReasonFilter, rejectionSearch])

  const validateFilters = (f) => {
    if (f.min_age_at_drug !== '' && f.min_age_at_drug !== null) {
      const age = Number(f.min_age_at_drug)
      if (!Number.isFinite(age) || age < 0 || age > 120) {
        return 'Minimum age at first drug start must be between 0 and 120.'
      }
      if (!f.generic_drug || !f.generic_drug.trim()) {
        return 'Select or enter a generic drug name when filtering by minimum age at drug start.'
      }
    }
    if (f.lab_threshold !== '' && f.lab_threshold !== null) {
      const val = Number(f.lab_threshold)
      if (!Number.isFinite(val)) {
        return 'Lab threshold must be a valid number.'
      }
      if (!f.lab_code) {
        return 'Select a LOINC lab test before specifying a numeric lab threshold.'
      }
    }
    if (f.lab_after_drug && (!f.generic_drug?.trim() || !f.lab_code)) {
      return 'To require a lab test strictly after drug start, choose both a generic drug and a lab test.'
    }
    return null
  }

  const runCohortQuery = async (customFilters = filters) => {
    const errMsg = validateFilters(customFilters)
    if (errMsg) {
      setValidationError(errMsg)
      return
    }
    setValidationError(null)
    setQuerying(true)
    try {
      const payload = {
        diagnosis_code: customFilters.diagnosis_code || null,
        diagnosis_contains: customFilters.diagnosis_contains?.trim() || null,
        generic_drug: customFilters.generic_drug?.trim() || null,
        lab_code: customFilters.lab_code || null,
        lab_operator: customFilters.lab_operator || '>',
        lab_threshold:
          customFilters.lab_threshold !== '' && customFilters.lab_threshold !== null
            ? Number(customFilters.lab_threshold)
            : null,
        lab_after_drug: Boolean(customFilters.lab_after_drug),
        min_age_at_drug:
          customFilters.min_age_at_drug !== '' && customFilters.min_age_at_drug !== null
            ? Number(customFilters.min_age_at_drug)
            : null,
        gender: customFilters.gender || null,
        race: customFilters.race || null,
      }
      const res = await fetch('/api/query/cohort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        setValidationError(errBody.detail || 'Query request could not be completed.')
        return
      }
      const data = await res.json()
      setQueryResult(data)
      const auditRes = await fetch('/api/audit/summary')
      if (auditRes.ok) setAudit(await auditRes.json())
    } catch (err) {
      setValidationError(err.message || 'Network error while querying cohort.')
    } finally {
      setQuerying(false)
    }
  }

  const runBreakTests = async () => {
    setRunningBreak(true)
    try {
      const res = await fetch('/api/tests/break-pipeline', { method: 'POST' })
      if (!res.ok) throw new Error('Bad-input test suite failed to execute.')
      setBreakResult(await res.json())
    } finally {
      setRunningBreak(false)
    }
  }

  const applyPreset = (preset, presetId = null) => {
    setActivePresetId(presetId)
    setValidationError(null)
    setFilters(preset)
    runCohortQuery(preset)
  }

  /**
   * Deterministic clinical question parser (zero LLM/API keys).
   * Maps free-text researcher questions (e.g. "asthma", "diabetes on metformin with hba1c > 6.5")
   * into exact structured Safe Cohort Query filters against DuckDB.
   */
  const runQuickClinicalQuestion = (rawText) => {
    const text = (rawText || '').trim()
    if (!text) return
    const lower = text.toLowerCase()
    const next = { ...EMPTY_FILTERS }

    // 1. Check for known generic drugs from the live safe catalog
    const safeDrugs = (catalog?.drugs || []).map((d) => d.generic_name.toLowerCase())
    const matchedDrug = safeDrugs.find((drug) =>
      new RegExp(`\\b${drug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)
    )
    if (matchedDrug) next.generic_drug = matchedDrug

    // 2. Check for HbA1c / Systolic BP lab + comparator + threshold
    const labThresholdMatch = lower.match(
      /(hba1c|a1c|systolic|bp|blood pressure|egfr|cholesterol|glucose)\s*(>=|<=|>|<|=|above|over|under|below)?\s*(\d+(?:\.\d+)?)/
    )
    if (labThresholdMatch) {
      const labWord = labThresholdMatch[1]
      const rawOp = labThresholdMatch[2] || '>'
      const opMap = { above: '>', over: '>', under: '<', below: '<' }
      next.lab_operator = opMap[rawOp] || rawOp
      next.lab_threshold = labThresholdMatch[3]
      if (labWord.includes('a1c')) next.lab_code = '4548-4'
      else if (labWord.includes('systolic') || labWord.includes('bp') || labWord.includes('blood')) {
        next.lab_code = '8480-6'
      } else if (labWord.includes('egfr')) next.lab_code = '33914-3'
      else if (labWord.includes('cholesterol')) next.lab_code = '2093-3'
      else if (labWord.includes('glucose')) next.lab_code = '2339-0'
    }

    // 3. Check for minimum age (e.g. "aged 18+", "age >= 40", "over 50")
    const ageMatch = lower.match(/(?:aged?|over)\s*(?:>=|>)?\s*(\d{1,3})\+?/)
    if (ageMatch && next.generic_drug) {
      const parsedAge = Number(ageMatch[1])
      if (parsedAge >= 0 && parsedAge <= 120) next.min_age_at_drug = String(parsedAge)
    }

    // 4. Check for "after" temporal ordering
    if (next.generic_drug && next.lab_code && /\bafter\b/.test(lower)) {
      next.lab_after_drug = true
    }

    // 5. Extract diagnosis keyword or exact SNOMED code
    const snomedMatch = lower.match(/\b(\d{6,10})\b/)
    if (snomedMatch) {
      next.diagnosis_code = snomedMatch[1]
    } else {
      const knownConditions = [
        'type 2 diabetes',
        'prediabetes',
        'diabetes',
        'hypertension',
        'atrial fibrillation',
        'asthma',
        'anemia',
        'stroke',
        'sinusitis',
        'bronchitis',
        'osteoarthritis',
        'hyperlipidemia',
        'obesity',
      ]
      const matchedCond = knownConditions.find((c) => lower.includes(c))
      if (matchedCond) {
        next.diagnosis_contains =
          matchedCond === 'type 2 diabetes' ? 'diabetes' : matchedCond
      } else if (!matchedDrug && !next.lab_code) {
        // Fallback: treat the user's free text directly as a diagnosis keyword search
        next.diagnosis_contains = text
      }
    }

    setActiveTab('query')
    applyPreset(next, null)
  }

  const updateFilterField = (field, value) => {
    setActivePresetId(null)
    setValidationError(null)
    setFilters((prev) => ({ ...prev, [field]: value }))
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas">
        <DashboardSkeleton />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <Panel className="max-w-md p-6">
          <div className="flex items-center gap-2.5 text-danger-ink">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-semibold">Unable to reach Clinical Query API</h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{error}</p>
          <div className="mt-5">
            <Button onClick={loadInitialData}>Retry Connection</Button>
          </div>
        </Panel>
      </div>
    )
  }

  const priv = audit?.privacy
  const leakPassed = priv?.phi_leak_scan?.passed
  const shiftInvariant = priv?.date_shifting?.invariance_verified
  const totalPatients = audit?.clean_counts?.patients || 1
  const matchedBenchmarkCount = research?.answer?.patient_count ?? 66
  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0]
  const CurrentTabIcon = currentTabMeta.icon
  const totalRawRows = audit?.ingestion?.total_raw_rows || 1
  const retentionPct = ((audit.total_clean_rows / totalRawRows) * 100).toFixed(2)
  const allRules = audit?.normalization?.rules || []
  const activeRulesCount = allRules.filter((r) => r.rows_affected > 0).length
  const cleanRulesCount = allRules.length - activeRulesCount
  const maxRuleImpact = Math.max(1, ...allRules.map((r) => r.rows_affected))

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="flex min-h-screen w-full flex-col lg:flex-row">
        {/* Sticky Full-Height Left Workspace Rail (Desktop) */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-line bg-rail px-4 py-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
          <div>
            <div className="flex items-center gap-3 px-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-on-accent">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-semibold tracking-tight text-ink">
                  Clinical Data Platform
                </h1>
                <p className="truncate text-xs text-ink-mute">Pseudonymized, DuckDB</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="mt-5 flex h-9 w-full items-center justify-between whitespace-nowrap rounded-lg border border-line bg-card px-3 text-xs text-ink-mute transition-colors duration-150 hover:border-line-strong hover:text-ink"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0" />
                Quick jump
              </span>
              <kbd className="font-mono text-xs text-ink-mute">Ctrl K</kbd>
            </button>

            <nav className="mt-6 space-y-1" aria-label="Workspace sections">
              {TABS.map((tab) => {
                const Icon = tab.icon
                const isActive = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex h-9 w-full items-center justify-between whitespace-nowrap rounded-lg border px-2.5 text-sm font-medium transition-colors duration-150 ${
                      isActive
                        ? 'border-accent-line bg-accent-soft text-accent-ink'
                        : 'border-transparent text-ink-2 hover:bg-hover hover:text-ink'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    {tab.id === 'audit' && (
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink-mute tabular-nums">
                        {audit.total_rejections_all_stages.toLocaleString()}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>
          </div>

          {/* Anchored Privacy Telemetry Ledger */}
          <div className="mt-6 rounded-xl border border-line bg-card p-3.5 text-xs">
            <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-ok" />
                Privacy Telemetry
              </span>
              <span className="text-xs font-medium text-ok-ink">Active</span>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-ink-mute">PHI Leak Scan</span>
                <Badge tone={leakPassed ? 'emerald' : 'rose'}>
                  {leakPassed ? '0 Leaks' : 'Failed'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-mute">Date Shift</span>
                <span className="text-xs font-medium text-accent-ink">
                  ±{priv?.date_shifting?.max_days}d ({shiftInvariant ? 'Invariant' : 'Off'})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-mute">Privacy Gate</span>
                <span className="font-mono text-xs font-semibold text-ink">k = 10</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-mute">Clean Store</span>
                <span className="font-mono text-xs text-ink-2 tabular-nums">
                  {audit.total_clean_rows.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile / Tablet Top Header */}
        <header className="sticky top-0 z-20 border-b border-line bg-card lg:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-on-accent">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h1 className="text-sm font-semibold text-ink">Clinical Data Platform</h1>
                <p className="text-xs text-ink-mute">Pseudonymized, k = 10</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge tone={leakPassed ? 'emerald' : 'rose'}>
                {leakPassed ? '0 Leaks' : 'Failed'}
              </Badge>
              <Badge tone="teal">±{priv?.date_shifting?.max_days}d</Badge>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4" aria-label="Mobile sections">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition-colors duration-150 ${
                    isActive
                      ? 'border-accent text-accent-ink'
                      : 'border-transparent text-ink-mute hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              )
            })}
          </nav>
        </header>

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Desktop Contextual Page Header Bar (solid surface, zero glass blur) */}
          <div className="hidden items-center justify-between border-b border-line bg-card px-8 py-4 lg:flex">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-subtle text-accent-ink">
                <CurrentTabIcon className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">{currentTabMeta.label}</h2>
                <p className="text-xs text-ink-mute">{currentTabMeta.subtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone="emerald">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Zero PII Verified
              </Badge>
              <Badge tone="neutral">
                <span className="font-mono tabular-nums">
                  {audit.clean_counts.patients.toLocaleString()}
                </span>{' '}
                patients
              </Badge>
            </div>
          </div>

          <main className="flex-1 px-4 py-6 sm:px-8 lg:py-7">
            <div ref={mainStageRef} className="mx-auto max-w-5xl space-y-6">
              {/* ================= TAB 1: RESEARCH QUESTION ================= */}
              {activeTab === 'research' && research && (
                <>
                  {/* Art-Directed Editorial Hero: Monumental [Question | 66] split + Magic UI BorderBeam & DotPattern */}
                  <div data-stage-reveal>
                    <Panel className="relative overflow-hidden">
                      <BorderBeam tone="accent" />
                      <div className="relative bg-card p-6 sm:p-8 lg:p-9">
                        <DotPattern width={20} height={20} className="opacity-55" />
                        <div className="relative z-10 grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
                          <div className="min-w-0 space-y-5">
                            <h2 className="min-w-0 break-words font-display text-2xl font-medium leading-[1.22] tracking-[-0.02em] text-ink sm:text-[32px]">
                              {research.question}
                            </h2>
                            <div className="flex flex-wrap gap-2">
                              {Object.values(research.criteria).map((criterion) => (
                                <span
                                  key={criterion}
                                  className="rounded-md border border-line bg-subtle px-2.5 py-1 font-mono text-xs text-ink-2"
                                >
                                  {criterion}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                            <p className="text-xs font-medium text-ink-mute">
                              Verified Cohort Count
                            </p>
                            <p className="mt-1 font-sans text-7xl font-semibold leading-[0.95] tracking-[-0.04em] text-accent tabular-nums sm:text-8xl">
                              <NumberTicker value={research.answer.patient_count} />
                            </p>
                            <p className="mt-1.5 text-sm font-medium text-ink-2">
                              distinct patients
                            </p>
                            <div className="mt-4 border-t border-line pt-3">
                              <p className="font-mono text-xs font-semibold text-ink tabular-nums">
                                <DecryptedText
                                  text={`${priv.date_shifting.unshifted_research_count} unshifted = ${priv.date_shifting.shifted_research_count} shifted`}
                                />
                              </p>
                              <p className="mt-0.5 text-xs text-ink-mute">
                                ±{priv.date_shifting.max_days}-day shift, 0 PHI leaks
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Ask Another Clinical Question (Custom Input + Recommendations) */}
                        <div className="relative z-10 mt-6 border-t border-line pt-5">
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              runQuickClinicalQuestion(quickQuestion)
                            }}
                            className="flex flex-col gap-2.5 sm:flex-row"
                          >
                            <div className="relative flex-1">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-mute" />
                              <input
                                id="hero-custom-question"
                                type="text"
                                value={quickQuestion}
                                onChange={(e) => setQuickQuestion(e.target.value)}
                                placeholder="Ask another clinical question (e.g. hypertension with lisinopril and systolic bp > 140, or asthma)"
                                className="h-9 w-full rounded-lg border border-line-strong bg-card pl-9 pr-3 text-sm text-ink placeholder:text-ink-mute transition-colors duration-150 focus:border-accent"
                              />
                            </div>
                            <ShaderButton
                              type="submit"
                              disabled={!quickQuestion.trim()}
                              className="shrink-0"
                            >
                              Ask & Count
                            </ShaderButton>
                          </form>

                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 text-xs font-medium text-ink-mute">
                              Recommended:
                            </span>
                            {RECOMMENDED_QUESTIONS.filter((q) => q.id !== 'benchmark').map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab('query')
                                  applyPreset(q.filters, q.id)
                                }}
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                                  q.tone === 'rose'
                                    ? 'border-danger-line bg-danger-soft text-danger-ink hover:border-danger'
                                    : 'border-line bg-subtle text-ink-2 hover:border-accent hover:text-accent-ink'
                                }`}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </Panel>
                  </div>

                  {/* Magic UI Curved 4-Stage Pipeline Beam */}
                  <div data-stage-reveal>
                    <AnimatedPipelineBeam
                      rawRows={audit.ingestion.total_raw_rows}
                      cleanRows={audit.total_clean_rows}
                      rejectedRows={audit.total_rejections_all_stages}
                      pseudonymizedIds={
                        priv.pseudonymized_ids.patients +
                        priv.pseudonymized_ids.encounters +
                        priv.pseudonymized_ids.payers
                      }
                    />
                  </div>

                  {/* Asymmetric Aceternity Bento Split: TracingBeam Cohort Funnel + ThreeUI GLSL Lattice */}
                  <div data-stage-reveal>
                    <BentoGrid className="lg:grid-cols-12">
                    <Panel className="p-6 lg:col-span-7">
                      <div ref={funnelRef}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-ink">
                            Cohort Narrowing Funnel
                          </h3>
                          <span className="text-xs text-ink-mute">
                            Aggregate counts only, zero row-level records
                          </span>
                        </div>
                        <TracingBeam className="mt-5">
                          <div className="space-y-4">
                            {research.cohort_funnel.map((row, idx) => {
                              const countVal = row.patient_count ?? 0
                              const prevCount =
                                idx > 0
                                  ? research.cohort_funnel[idx - 1].patient_count ?? countVal
                                  : null
                              const delta = prevCount !== null ? countVal - prevCount : null
                              const pct = Math.max(3, Math.round((countVal / totalPatients) * 100))
                              const isFinal = idx === research.cohort_funnel.length - 1
                              return (
                                <div key={row.step} className="relative space-y-1.5">
                                  <span
                                    aria-hidden="true"
                                    className={`absolute -left-5 top-1 h-2.5 w-2.5 rounded-full border ${
                                      isFinal
                                        ? 'border-accent bg-accent'
                                        : 'border-line-strong bg-card'
                                    }`}
                                  />
                                  <div className="flex items-center justify-between gap-3 text-xs">
                                    <span
                                      className={
                                        isFinal
                                          ? 'font-semibold text-ink'
                                          : 'font-medium text-ink-2'
                                      }
                                    >
                                      {idx + 1}. {row.step}
                                    </span>
                                    <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
                                      {delta !== null && (
                                        <span className="text-xs text-ink-mute">
                                          {delta === 0
                                            ? '0 drop'
                                            : delta.toLocaleString()}
                                        </span>
                                      )}
                                      <span
                                        className={`w-14 text-right font-semibold ${
                                          isFinal ? 'text-accent' : 'text-ink'
                                        }`}
                                      >
                                        {row.display}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-hover">
                                    <div
                                      data-funnel-bar
                                      className={`h-full rounded-full ${
                                        isFinal ? 'bg-accent' : 'bg-ink-mute'
                                      }`}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </TracingBeam>
                      </div>
                    </Panel>

                    <TactileHoloCard className="flex flex-col justify-between p-5 lg:col-span-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-ink">
                            Privacy Shield Simulator
                          </h3>
                          <p className="text-xs text-ink-mute">
                            Drag cohort size below 10 to see k-anonymity suppression in action
                          </p>
                        </div>
                        <Badge tone="teal">k = 10</Badge>
                      </div>

                      <div className="mt-4 flex-1">
                        <PrivacyGateSimulator
                          maxCount={matchedBenchmarkCount}
                          minThreshold={10}
                        />
                      </div>
                    </TactileHoloCard>
                  </BentoGrid>
                  </div>

                  {/* Clean Divided Metrics Strip */}
                  <div data-stage-reveal>
                    <Panel className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                    <div className="p-5">
                      <p className="text-xs font-medium text-ink-mute">Total Clean Records</p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums">
                        {audit.total_clean_rows.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        Built in {audit.timings_seconds.total}s via DuckDB
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-ink-mute">IDs Pseudonymized</p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-accent tabular-nums">
                        {(
                          priv.pseudonymized_ids.patients +
                          priv.pseudonymized_ids.encounters +
                          priv.pseudonymized_ids.payers
                        ).toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">Patients, encounters, and payers</p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-ink-mute">PII Columns Dropped</p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums">
                        {priv.pii_columns_dropped.length}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        Names, SSN, address, ZIP, LAT/LON
                      </p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs font-medium text-ink-mute">Logged Rejections</p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums">
                        {audit.total_rejections_all_stages.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        Zero silent drops, PII-free ledger
                      </p>
                    </div>
                  </Panel>
                  </div>
                </>
              )}

              {/* ================= TAB 2: SAFE COHORT QUERY ================= */}
              {activeTab === 'query' && catalog && (
                <div className="grid gap-6 lg:grid-cols-12">
                  <Panel className="lg:col-span-8">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-6">
                      <div className="max-w-md">
                        <h2 className="text-base font-semibold text-ink">
                          Safe Cohort Query Builder
                        </h2>
                        <p className="mt-1 text-xs text-ink-mute">
                          Choose a recommended clinical question or combine your own filters. Cohorts under 10 patients are strictly suppressed.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setActivePresetId(null)
                          setValidationError(null)
                          setFilters(EMPTY_FILTERS)
                          setQueryResult(null)
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Filters
                      </Button>
                    </div>

                    <div className="border-b border-line bg-subtle px-6 py-4">
                      <p className="text-xs font-semibold text-ink-2">
                        Recommended Clinical Questions
                      </p>
                      <CardHoverEffect
                        items={RECOMMENDED_QUESTIONS}
                        activeId={activePresetId}
                        onSelect={(q) => applyPreset(q.filters, q.id)}
                        className="mt-2.5"
                      />
                    </div>

                    <div className="space-y-5 p-6">
                      {validationError && (
                        <div
                          role="alert"
                          className="flex items-start gap-2.5 rounded-lg border border-warn-line bg-warn-soft px-3.5 py-2.5 text-xs text-warn-ink"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                          <span>{validationError}</span>
                        </div>
                      )}

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <FieldLabel htmlFor="diag-keyword" hint="Free-text">
                            Custom Diagnosis Keyword Search
                          </FieldLabel>
                          <TextInput
                            id="diag-keyword"
                            type="text"
                            placeholder="e.g. diabetes, stroke, asthma, anemia"
                            value={filters.diagnosis_contains}
                            onChange={(e) => updateFilterField('diagnosis_contains', e.target.value)}
                          />
                        </div>

                        <div>
                          <FieldLabel htmlFor="diag-select" hint="Min 10 patients">
                            Diagnosis (Safe SNOMED Catalog)
                          </FieldLabel>
                          <SelectInput
                            id="diag-select"
                            value={filters.diagnosis_code}
                            onChange={(e) => updateFilterField('diagnosis_code', e.target.value)}
                          >
                            <option value="">Any diagnosis</option>
                            {filters.diagnosis_code &&
                              !catalog.conditions.some((c) => c.code === filters.diagnosis_code) && (
                                <option value={filters.diagnosis_code}>
                                  Manual / Rare SNOMED ({filters.diagnosis_code}, hidden from catalog)
                                </option>
                              )}
                            {catalog.conditions.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.description} ({c.code})
                              </option>
                            ))}
                          </SelectInput>
                        </div>

                        <div>
                          <FieldLabel htmlFor="drug-input" hint="Type or pick">
                            Generic Drug Name
                          </FieldLabel>
                          <TextInput
                            id="drug-input"
                            type="text"
                            list="safe-drugs-list"
                            placeholder="e.g. metformin, lisinopril, warfarin"
                            value={filters.generic_drug}
                            onChange={(e) => updateFilterField('generic_drug', e.target.value)}
                          />
                          <datalist id="safe-drugs-list">
                            {catalog.drugs.map((d) => (
                              <option key={d.generic_name} value={d.generic_name} />
                            ))}
                          </datalist>
                        </div>

                        <div>
                          <FieldLabel htmlFor="lab-select" hint="Standardized units">
                            Lab Test (LOINC)
                          </FieldLabel>
                          <SelectInput
                            id="lab-select"
                            value={filters.lab_code}
                            onChange={(e) => updateFilterField('lab_code', e.target.value)}
                          >
                            <option value="">Any lab test</option>
                            {catalog.labs.map((l) => (
                              <option key={l.code} value={l.code}>
                                {l.description} ({l.code}, {l.unit || 'unitless'})
                              </option>
                            ))}
                          </SelectInput>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <FieldLabel htmlFor="lab-op">Operator</FieldLabel>
                            <SelectInput
                              id="lab-op"
                              value={filters.lab_operator}
                              onChange={(e) => updateFilterField('lab_operator', e.target.value)}
                            >
                              {['>', '>=', '<', '<=', '='].map((op) => (
                                <option key={op} value={op}>
                                  {op}
                                </option>
                              ))}
                            </SelectInput>
                          </div>
                          <div className="col-span-2">
                            <FieldLabel htmlFor="lab-threshold">Lab Threshold</FieldLabel>
                            <TextInput
                              id="lab-threshold"
                              type="number"
                              step="0.1"
                              placeholder="e.g. 5.7"
                              className="tabular-nums"
                              value={filters.lab_threshold}
                              onChange={(e) => updateFilterField('lab_threshold', e.target.value)}
                            />
                          </div>
                        </div>

                        <div>
                          <FieldLabel htmlFor="min-age" hint="0 to 120 years">
                            Min Age at First Drug Start
                          </FieldLabel>
                          <TextInput
                            id="min-age"
                            type="number"
                            min="0"
                            max="120"
                            placeholder="e.g. 18"
                            className="tabular-nums"
                            value={filters.min_age_at_drug}
                            onChange={(e) => updateFilterField('min_age_at_drug', e.target.value)}
                          />
                        </div>

                        <div>
                          <FieldLabel htmlFor="gender-select">Gender</FieldLabel>
                          <SelectInput
                            id="gender-select"
                            value={filters.gender}
                            onChange={(e) => updateFilterField('gender', e.target.value)}
                          >
                            <option value="">All genders</option>
                            {catalog.genders.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </SelectInput>
                        </div>

                        <div>
                          <FieldLabel htmlFor="race-select">Race</FieldLabel>
                          <SelectInput
                            id="race-select"
                            value={filters.race}
                            onChange={(e) => updateFilterField('race', e.target.value)}
                          >
                            <option value="">All races</option>
                            {catalog.races.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </SelectInput>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-2">
                          <input
                            type="checkbox"
                            checked={filters.lab_after_drug}
                            onChange={(e) => updateFilterField('lab_after_drug', e.target.checked)}
                            className="h-4 w-4 rounded border-line-strong accent-accent"
                          />
                          Require lab test strictly after earliest drug start date
                        </label>

                        <ShaderButton
                          type="button"
                          disabled={querying}
                          onClick={() => runCohortQuery(filters)}
                        >
                          <Filter className="h-4 w-4" />
                          {querying ? 'Counting Cohort...' : 'Run Safe Cohort Query'}
                        </ShaderButton>
                      </div>
                    </div>
                  </Panel>

                  <div className="space-y-6 lg:col-span-4">
                    <TactileHoloCard
                      className={`p-6 ${
                        !queryResult
                          ? 'border-dashed border-line-strong bg-subtle'
                          : queryResult.result.suppressed
                          ? 'border-danger-line bg-danger-soft'
                          : 'border-accent bg-accent text-on-accent'
                      }`}
                    >
                      {queryResult && (
                        <BorderBeam tone={queryResult.result.suppressed ? 'danger' : 'ok'} />
                      )}
                      <div ref={resultCardRef}>
                        <h3
                          className={`text-xs font-semibold ${
                            queryResult && !queryResult.result.suppressed
                              ? 'text-on-accent/80'
                              : 'text-ink-mute'
                          }`}
                        >
                          Query API Response
                        </h3>

                        {!queryResult ? (
                          <p className="mt-3 text-sm leading-relaxed text-ink-mute">
                            Select a recommended question or configure custom filters to run an aggregate-only count against DuckDB.
                          </p>
                        ) : queryResult.result.suppressed ? (
                          <div className="mt-3 space-y-3">
                            <Badge tone="rose">
                              <Lock className="h-3.5 w-3.5" />k = 10 Privacy Gate Triggered
                            </Badge>
                            <p className="text-3xl font-semibold tracking-tight text-danger-ink tabular-nums">
                              {queryResult.result.display}
                            </p>
                            <p className="text-xs leading-relaxed text-danger-ink">
                              {queryResult.result.reason}
                            </p>
                            <div className="rounded-md border border-danger-line bg-card px-2.5 py-1.5 font-mono text-xs text-danger-ink">
                              <DecryptedText text="API payload: patient_count = null" />
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 space-y-2">
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-on-accent/25 bg-card/15 px-2 py-0.5 text-xs font-medium text-on-accent">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Safe Aggregate Disclosed
                            </span>
                            <p className="text-5xl font-semibold leading-none tracking-[-0.03em] text-on-accent tabular-nums">
                              <NumberTicker value={queryResult.result.patient_count} />
                            </p>
                            <p className="text-xs text-on-accent/85">matching distinct patients</p>
                          </div>
                        )}

                        {queryResult?.filters && Object.keys(queryResult.filters).length > 0 && (
                          <div
                            className={`mt-4 flex flex-wrap gap-1.5 border-t pt-3 ${
                              queryResult && !queryResult.result.suppressed
                                ? 'border-on-accent/20'
                                : 'border-line'
                            }`}
                          >
                            {Object.entries(queryResult.filters).map(([k, v]) => (
                              <span
                                key={k}
                                className={`rounded border px-2 py-0.5 font-mono text-xs ${
                                  queryResult && !queryResult.result.suppressed
                                    ? 'border-on-accent/25 bg-card/10 text-on-accent'
                                    : 'border-line bg-card text-ink-2'
                                }`}
                              >
                                {k}: {String(v)}
                              </span>
                            ))}
                          </div>
                        )}

                        {queryResult?.privacy_warning && (
                          <div className="mt-4 rounded-lg border border-warn-line bg-warn-soft p-3 text-xs leading-relaxed text-warn-ink">
                            {queryResult.privacy_warning}
                          </div>
                        )}
                      </div>
                    </TactileHoloCard>

                    <Panel className="p-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-ink-mute">
                          Recent Query Audit Log
                        </h3>
                        <span className="text-xs text-ink-mute tabular-nums">
                          {(audit?.recent_queries || []).length} logged
                        </span>
                      </div>
                      <div className="mt-3 max-h-64 divide-y divide-line overflow-y-auto">
                        {(audit?.recent_queries || []).slice(0, 8).map((q) => (
                          <div
                            key={q.query_id}
                            className="flex items-center justify-between gap-2 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-mono text-xs font-medium text-ink">
                                {q.query_id} ({q.query_type})
                              </p>
                              <p className="truncate text-xs text-ink-mute">
                                {JSON.stringify(q.filters)}
                              </p>
                            </div>
                            <Badge
                              tone={q.suppressed ? 'rose' : 'emerald'}
                              className="shrink-0 font-mono"
                            >
                              {q.suppressed ? '< 10' : q.disclosed_count}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  </div>
                </div>
              )}

              {/* ================= TAB 3: PIPELINE & AUDIT ================= */}
              {activeTab === 'audit' && audit && (
                <div className="space-y-6">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-ink">
                      {audit.total_rejections_all_stages.toLocaleString()} rows removed, every one logged
                    </h2>
                    <p className="font-mono text-xs text-ink-2 tabular-nums">
                      {totalRawRows.toLocaleString()} raw - {audit.total_rejections_all_stages.toLocaleString()} removed ={' '}
                      <strong className="font-semibold text-accent">
                        {audit.total_clean_rows.toLocaleString()} clean private rows
                      </strong>{' '}
                      ({retentionPct}% retention)
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <SpotlightCard className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-ink-mute">Raw Input Rows</span>
                        <Database className="h-4 w-4 text-ink-mute" />
                      </div>
                      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums">
                        {totalRawRows.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">Across 4 Coherent CSVs</p>
                    </SpotlightCard>

                    <SpotlightCard className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-ink-mute">
                          Clean Private Rows
                        </span>
                        <ShieldCheck className="h-4 w-4 text-accent" />
                      </div>
                      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-accent tabular-nums">
                        {audit.total_clean_rows.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        {retentionPct}% clinical retention
                      </p>
                    </SpotlightCard>

                    <SpotlightCard className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-ink-mute">
                          Logged Rejections
                        </span>
                        <FileWarning className="h-4 w-4 text-warn" />
                      </div>
                      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-warn-ink tabular-nums">
                        {audit.total_rejections_all_stages.toLocaleString()}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">Zero silent drops, PII-free</p>
                    </SpotlightCard>

                    <SpotlightCard className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-ink-mute">
                          Active Rules Applied
                        </span>
                        <SlidersHorizontal className="h-4 w-4 text-accent" />
                      </div>
                      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-ink tabular-nums">
                        {activeRulesCount} / {allRules.length}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        {cleanRulesCount} safety guards passed with 0 hits
                      </p>
                    </SpotlightCard>
                  </div>

                  {/* Table 1: Ingestion & Retention DataTable */}
                  <div data-scroll-panel>
                  <Panel className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-ink">
                          Ingestion & De-identified Store Summary
                        </h3>
                        <p className="mt-1 text-xs text-ink-mute">
                          Row-level reconciliation from raw CSV intake to the final pseudonymized DuckDB store.
                        </p>
                      </div>
                      <Badge tone="teal">
                        Retention:{' '}
                        <span className="font-mono tabular-nums">{retentionPct}%</span>
                      </Badge>
                    </div>

                    <TableFrame className="mt-4">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-subtle">
                            <TableHead>Source Table</TableHead>
                            <TableHead align="right">Raw Rows</TableHead>
                            <TableHead align="right">Clean Private Rows</TableHead>
                            <TableHead>Retention</TableHead>
                            <TableHead align="right">Removed (Logged)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody className="tabular-nums">
                          {['patients', 'conditions', 'medications', 'observations'].map((tbl) => {
                            const raw = audit.ingestion.raw_counts[tbl]
                            const clean = audit.clean_counts[tbl]
                            const removed = raw - clean
                            const rowPct = raw > 0 ? ((clean / raw) * 100).toFixed(2) : '100.00'
                            return (
                              <TableRow key={tbl}>
                                <TableCell>
                                  <ClinicalTablePill tableName={`${tbl}.csv`} />
                                </TableCell>
                                <TableCell align="right" className="font-mono text-xs text-ink-2">
                                  {raw.toLocaleString()}
                                </TableCell>
                                <TableCell
                                  align="right"
                                  className="font-mono text-xs font-semibold text-accent"
                                >
                                  {clean.toLocaleString()}
                                </TableCell>
                                <TableCell>
                                  <div className="flex items-center gap-2.5">
                                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-hover">
                                      <div
                                        className="h-full rounded-full bg-accent"
                                        style={{ width: `${rowPct}%` }}
                                      />
                                    </div>
                                    <span className="font-mono text-xs text-ink-mute">
                                      {rowPct}%
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell align="right">
                                  {removed === 0 ? (
                                    <Badge tone="emerald">
                                      <CheckCircle2 className="h-3 w-3" />0 Clean
                                    </Badge>
                                  ) : (
                                    <Badge tone={tbl === 'medications' ? 'rose' : 'amber'}>
                                      <span className="font-mono">
                                        -{removed.toLocaleString()}
                                      </span>{' '}
                                      logged
                                    </Badge>
                                  )}
                                </TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </TableFrame>
                  </Panel>
                  </div>

                  {/* Table 2: Normalization Rules */}
                  <div data-scroll-panel>
                  <Panel className="p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h3 className="text-base font-semibold text-ink">
                          Normalization Rules & Affected Row Counts
                        </h3>
                        <p className="mt-1 text-xs text-ink-mute">
                          Distinguishes active data transformations from zero-hit referential integrity guards.
                        </p>
                      </div>

                      <SegmentedControl
                        value={ruleScope}
                        onChange={setRuleScope}
                        options={[
                          { value: 'all', label: 'All Rules', count: allRules.length },
                          { value: 'active', label: 'Active Changes', count: activeRulesCount },
                          { value: 'clean', label: 'Zero-Hit Guards', count: cleanRulesCount },
                        ]}
                      />
                    </div>

                    <TableFrame className="mt-4">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-subtle">
                            <TableHead>Rule Category</TableHead>
                            <TableHead>Target Table</TableHead>
                            <TableHead align="right">Rows Affected</TableHead>
                            <TableHead>Rule Specification</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredRules.map((r, i) => {
                            const hasImpact = r.rows_affected > 0
                            const barPct = hasImpact
                              ? Math.max(
                                  8,
                                  Math.round(
                                    (Math.log10(r.rows_affected + 1) /
                                      Math.log10(maxRuleImpact + 1)) *
                                      100
                                  )
                                )
                              : 0
                            return (
                              <TableRow key={`${r.rule_name}-${r.table_name}-${i}`}>
                                <TableCell>
                                  <NormalizationRuleBadge ruleName={r.rule_name} />
                                </TableCell>
                                <TableCell>
                                  <ClinicalTablePill tableName={r.table_name} />
                                </TableCell>
                                <TableCell align="right">
                                  {hasImpact ? (
                                    <div className="inline-flex flex-col items-end gap-1">
                                      <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                                        {r.rows_affected.toLocaleString()}
                                      </span>
                                      <div className="h-1 w-16 overflow-hidden rounded-full bg-hover">
                                        <div
                                          className="h-full rounded-full bg-accent"
                                          style={{ width: `${barPct}%` }}
                                        />
                                      </div>
                                    </div>
                                  ) : (
                                    <Badge tone="neutral">0 Passed</Badge>
                                  )}
                                </TableCell>
                                <TableCell className="max-w-md text-xs leading-relaxed text-ink-2">
                                  {r.explanation}
                                </TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </TableFrame>
                  </Panel>
                  </div>

                  {/* Table 3: Interactive PII-Free Rejection Ledger */}
                  <div data-scroll-panel>
                  <Panel className="p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <FileWarning className="h-4 w-4 text-warn" />
                          <h3 className="text-base font-semibold text-ink">
                            PII-Free Rejection Ledger
                          </h3>
                          <Badge tone="amber">
                            <span className="font-mono tabular-nums">
                              {audit.total_rejections_all_stages.toLocaleString()}
                            </span>{' '}
                            total
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-ink-mute">
                          Balanced sample showing original CSV row numbers and exact rejection reasons (zero patient names, SSNs, or addresses stored).
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <SegmentedControl
                          value={rejectionReasonFilter}
                          onChange={setRejectionReasonFilter}
                          options={[
                            {
                              value: 'ALL',
                              label: 'All Samples',
                              count: audit.sample_rejections.length,
                            },
                            ...audit.rejection_breakdown.map((b) => ({
                              value: b.reason_code,
                              label: b.reason_code,
                              count: b.count.toLocaleString(),
                            })),
                          ]}
                        />
                        <div className="w-48">
                          <TextInput
                            type="text"
                            placeholder="Filter row # or detail"
                            value={rejectionSearch}
                            onChange={(e) => setRejectionSearch(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    <TableFrame className="mt-4 max-h-96 overflow-y-auto">
                      <Table>
                        <TableHeader className="sticky top-0 z-10">
                          <TableRow className="hover:bg-subtle">
                            <TableHead>Stage</TableHead>
                            <TableHead>Source Table</TableHead>
                            <TableHead align="right">CSV Row #</TableHead>
                            <TableHead>Reason Code</TableHead>
                            <TableHead>Detail (Zero PII)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredRejections.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} align="center" className="py-8 text-xs text-ink-mute">
                                No rejection samples match the current filter.
                              </TableCell>
                            </TableRow>
                          ) : (
                            filteredRejections.map((r, idx) => (
                              <TableRow key={`${r.source_table}-${r.source_row_num}-${idx}`}>
                                <TableCell>
                                  <Badge tone="neutral" className="capitalize">
                                    {r.stage}
                                  </Badge>
                                </TableCell>
                                <TableCell>
                                  <ClinicalTablePill tableName={r.source_table} />
                                </TableCell>
                                <TableCell
                                  align="right"
                                  className="font-mono text-xs font-medium text-ink tabular-nums"
                                >
                                  #{r.source_row_num.toLocaleString()}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    tone={r.reason_code === 'IMPOSSIBLE_DATE' ? 'rose' : 'amber'}
                                    className="font-mono"
                                  >
                                    {r.reason_code}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs text-ink-2">
                                  {r.reason_detail}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </TableFrame>
                  </Panel>
                  </div>
                </div>
              )}

              {/* ================= TAB 4: BREAK MY PIPELINE ================= */}
              {activeTab === 'break' && (
                <div className="space-y-6">
                  <Panel className="relative overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-4 p-6">
                      <div className="max-w-2xl">
                        <h2 className="text-base font-semibold text-ink">
                          Break My Pipeline: Live Adversarial Test Harness
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-ink-mute">
                          Builds an isolated 4-CSV synthetic dataset containing 4 deliberate attacks (wrong lab unit, impossible dates, orphan patient UUID, and a single-patient privacy probe) and executes the real pipeline against it.
                        </p>
                      </div>
                      <ShaderButton type="button" disabled={runningBreak} onClick={runBreakTests}>
                        <Play className="h-4 w-4" />
                        {runningBreak ? 'Running Attacks...' : 'Run All 4 Bad-Input Tests'}
                      </ShaderButton>
                    </div>

                    {!breakResult && (
                      <div className="relative border-t border-line bg-subtle p-10 text-center">
                        <DotPattern width={18} height={18} />
                        <div className="relative z-10">
                          <p className="text-sm font-medium text-ink-2">
                            Ready to test pipeline resilience in an isolated temporary DuckDB store.
                          </p>
                          <p className="mt-1 text-xs text-ink-mute">
                            Your main de-identified dataset is never modified when running this harness.
                          </p>
                        </div>
                      </div>
                    )}
                  </Panel>

                  {breakResult && (
                    <>
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                          breakResult.all_passed
                            ? 'border-ok-line bg-ok-soft text-ok-ink'
                            : 'border-danger-line bg-danger-soft text-danger-ink'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          {breakResult.all_passed
                            ? 'All 4 adversarial tests passed: 15-patient baseline intact and 0 PHI leaks.'
                            : 'One or more adversarial tests failed.'}
                        </span>
                        <span className="text-xs font-semibold tabular-nums">
                          {breakResult.tests.filter((t) => t.passed).length} of{' '}
                          {breakResult.tests.length} passed
                        </span>
                      </div>

                      <Panel className="divide-y divide-line overflow-hidden">
                        {breakResult.tests.map((t, idx) => (
                          <div key={t.id} className="p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-ink">
                                {idx + 1}. {t.title}
                              </h3>
                              <Badge tone={t.passed ? 'emerald' : 'rose'}>
                                {t.passed ? 'Passed' : 'Failed'}
                              </Badge>
                            </div>
                            <div className="mt-3 grid gap-4 md:grid-cols-2">
                              <div>
                                <p className="text-xs font-medium text-ink-mute">
                                  Adversarial Input Sent
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-ink-2">
                                  {t.attack_description}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs font-medium text-ink-mute">
                                  Verified Pipeline Response
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-ink">
                                  {t.observed_outcome}
                                </p>
                              </div>
                            </div>
                            <details className="mt-3">
                              <summary className="cursor-pointer text-xs font-medium text-accent hover:text-accent-hover">
                                Inspect raw JSON evidence
                              </summary>
                              <pre className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-subtle p-3 font-mono text-xs text-ink-2">
                                {JSON.stringify(t.evidence, null, 2)}
                              </pre>
                            </details>
                          </div>
                        ))}
                      </Panel>
                    </>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Keyboard Command Palette (Ctrl+K / Cmd+K) - elevation by shadow only, no ghost border */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-scrim px-4 pt-24"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-xl bg-card shadow-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
                <Command className="h-3.5 w-3.5 text-accent" />
                Quick Navigation & Clinical Questions
              </div>
              <button
                type="button"
                aria-label="Close command palette"
                onClick={() => setCmdOpen(false)}
                className="rounded p-1 text-ink-mute hover:bg-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-96 divide-y divide-line overflow-y-auto p-2">
              <div className="pb-2">
                <p className="px-2.5 py-1.5 text-xs font-medium text-ink-mute">Sections</p>
                {TABS.map((t) => {
                  const Icon = t.icon
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(t.id)
                        setCmdOpen(false)
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-ink hover:bg-hover"
                    >
                      <Icon className="h-4 w-4 text-accent" />
                      {t.label}
                    </button>
                  )
                })}
              </div>
              <div className="pt-2">
                <p className="px-2.5 py-1.5 text-xs font-medium text-ink-mute">
                  Run Recommended Clinical Query
                </p>
                {RECOMMENDED_QUESTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setActiveTab('query')
                      setCmdOpen(false)
                      applyPreset(q.filters, q.id)
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink-2 hover:bg-hover hover:text-ink"
                  >
                    <span>{q.label}</span>
                    {q.tone === 'rose' && <Badge tone="rose">&lt; 10</Badge>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
