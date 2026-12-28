<div align="center">

# Mini Clinical Data Platform

**Dumroo.ai Hackathon 2026 — Problem 3 (Healthcare)**

A privacy-first, single-command **DuckDB + FastAPI + React** clinical data engineering platform that ingests, normalizes, pseudonymizes, and date-shifts **1.89M patient records** behind an aggregate-only `k = 10` query API — with **zero external API keys**, **zero PHI leaks**, and **4/4 automated adversarial defenses**.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-0D6E6E?style=for-the-badge&logo=vercel&logoColor=white)](https://mini-clinical-data-platform-one.vercel.app)
[![Demo Video](https://img.shields.io/badge/Watch_Demo_Video-Google_Drive_HD-11211F?style=for-the-badge&logo=googledrive&logoColor=white)](https://drive.google.com/file/d/1lnLl8pvc_9FgTIr3JYB3jna6VIHKM3ei/view?usp=sharing)
[![Tests](https://img.shields.io/badge/Pytest-4%2F4_Passing-0F766E?style=for-the-badge&logo=pytest&logoColor=white)](tests/test_pipeline.py)
[![Zero PII](https://img.shields.io/badge/PHI_Leak_Scanner-0_Leaks_Verified-0D6E6E?style=for-the-badge)](#privacy-governance--differencing-attack-defense)

</div>

---

## Executive Summary & Verified Benchmark Answer

> **Research Question:** *"How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?"*

| Metric | Verified Result | Notes |
| :--- | :---: | :--- |
| **Verified Benchmark Answer** | **`66` distinct patients** | **100% invariant** before and after ±180-day per-patient date shifting (`66 unshifted == 66 shifted`) |
| **Raw Intake (4 MITRE Coherent CSVs)** | **`1,891,032` rows** | `patients` (3,539), `conditions` (35,874), `medications` (371,210), `observations` (1,480,409) |
| **Clean De-Identified Store** | **`1,889,713` rows** | **99.93% retention** built in **43.7s** on embedded DuckDB |
| **Logged Rejections (PII-Free)** | **`1,319` rows** | **Zero silent drops** — `70` inverted `STOP < START` med rows + `1,249` exact duplicate observation rows |
| **Privacy & Adversarial QA** | **`0` PHI Leaks · `4/4` Pass** | `15` PII columns dropped (incl. `LAT/LON`), `228,192` IDs hashed, `k = 10` gate enforced server-side |

### 5-Step Benchmark Cohort Narrowing Funnel
`3,539` de-identified patients → `382` Type 2 Diabetes (`SNOMED 44054006`) → `215` prescribed `metformin` → `215` aged `>= 18` at first Metformin start → **`66`** with HbA1c (`LOINC 4548-4`, `%`) `> 5.7%` on a strictly later calendar day.

---

## Live Demo & Full Video Walkthrough

- **Live Deployed Clinical Workbench (Vercel):** [https://mini-clinical-data-platform-one.vercel.app](https://mini-clinical-data-platform-one.vercel.app)
- **Full 3m 56s Captioned HD Demo Video (Google Drive):** [Watch Demo Video on Google Drive](https://drive.google.com/file/d/1lnLl8pvc_9FgTIr3JYB3jna6VIHKM3ei/view?usp=sharing)

<p align="center">
  <a href="https://drive.google.com/file/d/1lnLl8pvc_9FgTIr3JYB3jna6VIHKM3ei/view?usp=sharing">
    <img src="docs/assets/workbench_research.png" alt="Mini Clinical Data Platform — Research Question Workbench (Click to Watch Demo Video on Google Drive)" width="96%" />
  </a>
  <br />
  <em>Click the preview above to watch the full 3m 56s captioned walkthrough on Google Drive (Problem Forensics → Live Interactive Prototype → System Architecture).</em>
</p>

---

## System Architecture & End-to-End Data Lineage

![Mini Clinical Data Platform — 4-Tier System Architecture & Privacy Flow](docs/assets/architecture.png)

---

## 4-Tab Clinical Workbench Showcase

| Tab 1 · Research Question & `k = 10` Shield | Tab 2 · Safe Cohort Query (`< 10` Suppressed) |
| :---: | :---: |
| ![Research Question](docs/assets/workbench_research.png) | ![Safe Cohort Query Suppressed](docs/assets/workbench_privacy_gate.png) |
| Monumental **`66`** verified count, ±180d proof (`66 = 66`), live natural-language *Ask & Count* bar, 5-step funnel & interactive `k = 10` Privacy Shield Simulator. | Rare SNOMED `427089005` triggers `< 10 (Suppressed)` with `patient_count = null` on the wire and records live to the Query Audit Log. |

| Tab 3 · Pipeline & Audit Ledger | Tab 4 · Break My Pipeline (`4/4` Passed) |
| :---: | :---: |
| ![Pipeline and Audit](docs/assets/workbench_audit.png) | ![Break My Pipeline](docs/assets/workbench_adversarial.png) |
| Full reconciliation (`1,891,032 - 1,319 = 1,889,713`), interactive normalization rule filters, and PII-free rejected-rows ledger. | Runs 4 live adversarial attacks (bad lab unit, impossible dates, orphan patient UUIDs, single-patient re-ID probe) in an isolated temp DuckDB store. |

---

## Quick Start (One Command on Any Data Folder)

No patient IDs, answers, passwords, or API keys are hardcoded. Point `--data-dir` at any folder containing `patients.csv`, `conditions.csv`, `medications.csv`, and `observations.csv`.

### 1. Install Python dependencies (Python 3.11+)
```bash
python -m pip install -r requirements.txt
```

### 2. Run the full 4-stage pipeline + launch the Researcher Workbench
```bash
python -m clinical_platform.run --data-dir ./dataset --serve
```
Open:
- **Researcher Dashboard (React + Tailwind):** `http://127.0.0.1:8000`
- **Interactive FastAPI OpenAPI Docs:** `http://127.0.0.1:8000/docs`

*(Pre-built `frontend/dist` is served directly by FastAPI — no Node.js or external database daemon required.)*

### 3. Run the Automated Test Suite
```bash
python -m pytest -v
```

---

## Data Forensics & Privacy Governance

### Forensic Data Quality Rules Applied
| Discovery | Target Table(s) | Rows Affected | Deterministic Rule |
| :--- | :--- | :---: | :--- |
| **Mixed Timestamp Formats** | `medications`, `observations` | `1,851,549` | Extracted exact calendar `YYYY-MM-DD` without UTC timezone conversion |
| **Generic Drug Normalization** | `medications` | `371,140` | Mapped 164 RxNorm strings → 141 clean generics (incl. Synthea `Amiodarone hydrocholoride` typo) |
| **Clinically Valid Blanks** | `all_tables` | `87,657` | Preserved valid NULLs (living `DEATHDATE`, ongoing `STOP`, unitless text observations) |
| **Multi-Unit LOINC Labs** | `observations` | `31,844` | Converted Globulin (`10834-0`) `g/dL × 10 → g/L`; aliased ALT/AST/AlkPhos `[iU]/L → U/L` & eGFR |
| **Exact Duplicate Rows** | `observations` | `1,249` | Deduplicated identical rows across all 4 tables; logged row numbers in `rejected_rows` |
| **Inverted Med Intervals** | `medications` | `70` | Rejected real `STOP < START` rows during Stage 1 ingestion; logged PII-free |

### Privacy Governance & Differencing-Attack Defense
- **15 PII Columns Dropped:** Names, SSN, Driver's License, Passport, Address, ZIP, Birthplace, and hidden `LAT`/`LON` home GPS coordinates.
- **228,192 IDs Pseudonymized:** Keyed `HMAC-SHA256` for `patient_id` (`3,539`) and vectorized double-keyed `SHA-256` for `encounter_id` (`224,643`) & `payer_id` (`10`).
- **±180-Day Per-Patient Date Shifting (Bonus 1):** Consistent deterministic offset per patient across all 4 tables; offsets never persisted; verified `66 unshifted == 66 shifted`.
- **Automated PHI Leak Scanner (Bonus 2):** Scans all 6 clean tables for SSNs, raw UUIDs, emails, and names (`PASS · 0 Leaks`).
- **Strict `k = 10` Suppression + Differencing Defense:** Server returns `patient_count: null` whenever `count < 10`, hides rare codes (`< 10`) from `/api/catalog`, logs every predicate stack in `query_audit_log`, and flags `4+` filter combinations.

---

## API Endpoints (Strict Aggregate-Only, `k = 10`)

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/research-question` | `GET` | Verified benchmark answer (`66`) + 5-step cohort narrowing funnel |
| `/api/query/cohort` | `POST` | Parameterized distinct-patient counter by diagnosis, generic drug, lab, age & demographics (`< 10` suppressed) |
| `/api/catalog` | `GET` | Safe dropdown options (`HAVING COUNT(DISTINCT patient_id) >= 10`) |
| `/api/audit/summary` | `GET` | Ingestion reconciliation, normalization rules, PII-free rejection ledger, PHI leak scan & query audit log |
| `/api/tests/break-pipeline` | `POST` | Executes all 4 adversarial bad-input attacks live in an isolated temporary DuckDB store |

---

## Project Structure

```text
clinical_platform/
├── config.py      # Central thresholds, schema contract, PII drop list, LOINC unit conversions
├── ingest.py      # Stage 1: String-first CSV load, validation, PII-free rejection ledger
├── normalize.py   # Stage 2: Calendar dates, generic drugs, lab units, dedupe, FK checks
├── privacy.py     # Stage 3: PII drop, HMAC/SHA-256 IDs, ±180d date shift, PHI leak scanner
├── query.py       # Stage 4: Parameterized DuckDB cohort engine, k=10 gate, query audit log
├── pipeline.py    # End-to-end orchestrator (Stages 1 -> 2 -> 3)
├── bad_inputs.py  # Runnable 4-case "Break My Pipeline" adversarial test suite
├── api.py         # FastAPI server + static serving of built React dashboard
└── run.py         # One-command CLI entrypoint (--data-dir, --serve)
frontend/          # React 18 + Vite + Tailwind CSS OKLCH clinical workbench
api/               # Vercel serverless aggregate-only demo API (0 PII)
tests/             # Automated pytest suite (4/4 passing)
docs/              # Design Document, Differencing-Attack Defense, Honest AI Log & HD visuals
```

See [docs/DESIGN_AND_AI_LOG.md](docs/DESIGN_AND_AI_LOG.md) for the complete Design Document, Differencing-Attack Defense, Limitations, and Honest AI Engineering Log.
