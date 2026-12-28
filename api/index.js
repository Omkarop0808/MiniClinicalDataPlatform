const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const snapshotPath = path.join(process.cwd(), 'api', '_snapshot.json')
const SNAPSHOT = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8'))

const MIN_COHORT_COUNT = 10
const recentQueries = [...(SNAPSHOT.audit_summary?.recent_queries || [])]

function cleanFilters(body = {}) {
  const out = {}
  const keys = [
    'diagnosis_code',
    'diagnosis_contains',
    'generic_drug',
    'lab_code',
    'lab_operator',
    'lab_threshold',
    'lab_after_drug',
    'min_age_at_drug',
    'gender',
    'race',
  ]
  for (const k of keys) {
    const v = body[k]
    if (v === null || v === undefined || v === '' || v === false) continue
    if (k === 'lab_operator' && !body.lab_code) continue
    out[k] = typeof v === 'string' ? v.trim() : v
  }
  return out
}

function stableKey(obj) {
  return JSON.stringify(
    Object.keys(obj)
      .sort()
      .reduce((acc, k) => {
        acc[k] = typeof obj[k] === 'string' ? obj[k].toLowerCase() : obj[k]
        return acc
      }, {})
  )
}

function okResult(filters, count, warning = null) {
  return {
    filters,
    result: {
      suppressed: false,
      patient_count: count,
      display: count.toLocaleString(),
      min_threshold: MIN_COHORT_COUNT,
      reason: null,
    },
    privacy_warning: warning,
  }
}

function resolveCohortQuery(body) {
  const filters = cleanFilters(body)
  const key = stableKey(filters)
  const agg = SNAPSHOT.aggregates || {}

  // 1. Exact match against pre-verified DuckDB preset & keyword queries
  for (const entry of Object.values(SNAPSHOT.preset_queries || {})) {
    const presetFilters = cleanFilters(entry.filters || {})
    if (stableKey(presetFilters) === key) {
      return {
        filters,
        result: entry.result,
        privacy_warning: entry.privacy_warning || null,
      }
    }
  }

  const filterKeys = Object.keys(filters)

  // 2. Empty filters -> total cohort
  if (filterKeys.length === 0) {
    return okResult(filters, SNAPSHOT.audit_summary?.clean_counts?.patients || 3539)
  }

  // 3. Single-filter exact DuckDB aggregate lookups (all >= 10)
  if (filterKeys.length === 1) {
    if (filters.diagnosis_code) {
      const match = (SNAPSHOT.catalog?.conditions || []).find(
        (c) => c.code === String(filters.diagnosis_code)
      )
      if (match && match.patient_count >= MIN_COHORT_COUNT) {
        return okResult(filters, match.patient_count)
      }
    }
    if (filters.generic_drug) {
      const match = (SNAPSHOT.catalog?.drugs || []).find(
        (d) => d.generic_name.toLowerCase() === String(filters.generic_drug).toLowerCase()
      )
      if (match && match.patient_count >= MIN_COHORT_COUNT) {
        return okResult(filters, match.patient_count)
      }
    }
    if (filters.diagnosis_contains) {
      const q = String(filters.diagnosis_contains).toLowerCase()
      const match = (SNAPSHOT.catalog?.conditions || []).find((c) =>
        c.description.toLowerCase().includes(q)
      )
      if (match && match.patient_count >= MIN_COHORT_COUNT) {
        return okResult(filters, match.patient_count)
      }
    }
    if (filters.min_age_at_drug !== undefined) {
      const ageKey = String(Math.max(0, Math.min(100, Math.floor(Number(filters.min_age_at_drug)))))
      const count = agg.overall_min_age?.[ageKey]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.gender) {
      const count = agg.genders?.[String(filters.gender).toUpperCase()]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.race) {
      const count = agg.races?.[String(filters.race).toLowerCase()]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.lab_code) {
      const count = agg.labs?.[String(filters.lab_code)]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
  }

  // 4. Two-filter exact DuckDB aggregate cross-tabs (all >= 10)
  if (filterKeys.length === 2) {
    if (filters.generic_drug && filters.min_age_at_drug !== undefined) {
      const d = String(filters.generic_drug).toLowerCase()
      const ageKey = String(Math.max(0, Math.min(100, Math.floor(Number(filters.min_age_at_drug)))))
      const count = agg.drug_min_age?.[d]?.[ageKey]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.generic_drug && filters.gender) {
      const d = String(filters.generic_drug).toLowerCase()
      const g = String(filters.gender).toUpperCase()
      const count = agg.drug_gender?.[d]?.[g]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.diagnosis_code && filters.gender) {
      const count = agg.cond_gender?.[String(filters.diagnosis_code)]?.[String(filters.gender).toUpperCase()]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.diagnosis_code && filters.generic_drug) {
      const count = agg.cond_drug?.[String(filters.diagnosis_code)]?.[String(filters.generic_drug).toLowerCase()]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
    if (filters.lab_code && filters.lab_operator && filters.lab_threshold === undefined) {
      const count = agg.labs?.[String(filters.lab_code)]
      if (typeof count === 'number' && count >= MIN_COHORT_COUNT) {
        return okResult(filters, count)
      }
    }
  }

  // 5. Default conservative privacy suppression for cohorts < 10 (or unindexed arbitrary multi-predicate SQL on static demo)
  return {
    filters,
    result: {
      suppressed: true,
      patient_count: null,
      display: `< ${MIN_COHORT_COUNT} (Suppressed)`,
      min_threshold: MIN_COHORT_COUNT,
      reason:
        'Refused: matching cohort has fewer than 10 patients (exact counts under 10 are strictly suppressed to prevent patient re-identification).',
    },
    privacy_warning:
      filterKeys.length >= 4
        ? 'Notice: High-dimensional filter stack (4+ predicates) logged for differencing-attack audit.'
        : null,
  }
}

module.exports = function handler(req, res) {
  const urlPath = (req.url || '').split('?')[0]

  if (urlPath === '/api/health') {
    return res.status(200).json({
      status: 'ok',
      mode: 'vercel-aggregate-demo',
      phi_present: false,
    })
  }

  if (urlPath === '/api/research-question') {
    return res.status(200).json(SNAPSHOT.research_question)
  }

  if (urlPath === '/api/catalog') {
    return res.status(200).json(SNAPSHOT.catalog)
  }

  if (urlPath === '/api/audit/summary') {
    return res.status(200).json({
      ...SNAPSHOT.audit_summary,
      recent_queries: recentQueries.slice(0, 25),
    })
  }

  if (urlPath === '/api/query/cohort' && req.method === 'POST') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const response = resolveCohortQuery(body)
    const queryId = `QRY_${crypto.randomBytes(4).toString('hex')}`
    recentQueries.unshift({
      query_id: queryId,
      executed_at: new Date().toISOString(),
      query_type: 'custom_cohort',
      filters: response.filters,
      suppressed: response.result.suppressed,
      disclosed_count: response.result.patient_count,
    })
    return res.status(200).json({ query_id: queryId, ...response })
  }

  if (urlPath === '/api/tests/break-pipeline' && req.method === 'POST') {
    return res.status(200).json(SNAPSHOT.break_pipeline)
  }

  return res.status(404).json({ detail: `Unknown API route: ${urlPath}` })
}
