# Mini Clinical Data Platform

**Dumroo.ai Hackathon 2026 — Problem 3 (Healthcare)**

A reusable, privacy-preserving clinical data pipeline and aggregate-only researcher workbench that turns raw patient CSVs (`patients.csv`, `conditions.csv`, `medications.csv`, `observations.csv`) into one clean, de-identified DuckDB store with strict `k = 10` cohort suppression, consistent per-patient date shifting, an automated PHI leak scanner, and a runnable 4-attack adversarial test suite.

---

## Benchmark Research Question Answer (Coherent Data Set)

> *"How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?"*

* **Verified Answer:** **`66` patients** (100% invariant before and after ±180-day per-patient date shifting: `unshifted = 66 == shifted = 66`).
* **Cohort Funnel:** `3,539` total patients → `382` Type 2 Diabetes (`SNOMED 44054006`) → `215` prescribed Metformin → `215` aged 18+ at first Metformin start → **`66`** with HbA1c (`LOINC 4548-4`, `%`) `> 5.7%` on a strictly later calendar day.

---

## Quick Start (One Command on Any Data Folder)

### 1. Install Python dependencies (Python 3.11+)
```bash
python -m pip install -r requirements.txt
```

### 2. Run the full pipeline on any folder with the 4 CSVs
*(No patient IDs or answers are hardcoded; pass any `--data-dir` with the same 4-CSV layout.)*
```bash
python -m clinical_platform.run --data-dir ./dataset
```
This single command:
1. Ingests & validates all 4 CSVs into DuckDB (logging every rejected row with its reason).
2. Normalizes dates (`YYYY-MM-DD`), generic drug names, and multi-unit labs, deduplicates, and verifies referential integrity.
3. Strips 15 PII columns (including `LAT`/`LON`), pseudonymizes all IDs (`PAT_*`, `ENC_*`, `PAY_*`), applies consistent per-patient date shifting (±180 days), destroys raw/staging tables, and runs the automated PHI Leak Scanner.
4. Prints the verified research question answer and runs all 4 adversarial **"Break My Pipeline"** bad-input tests.

### 3. Launch the Researcher Web Dashboard + Query API
```bash
python -m clinical_platform.run --data-dir ./dataset --serve
```
Open:
* **Researcher Dashboard (React + Tailwind):** `http://127.0.0.1:8000`
* **Interactive FastAPI OpenAPI Docs:** `http://127.0.0.1:8000/docs`

### 4. Run Automated Test Suite
```bash
python -m pytest -v
```

*(Optional — only needed if modifying the React frontend source:)*
```bash
cd frontend && npm install && npm run build
```

---

## API Endpoints (Strict Aggregate-Only, `k = 10`)

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/research-question` | `GET` | Returns the benchmark question answer + 5-step cohort funnel |
| `/api/query/cohort` | `POST` | Counts distinct patients by diagnosis, generic drug, lab value, age, demographics; refuses counts `< 10` |
| `/api/catalog` | `GET` | Safe dropdown options (hides any rare code/drug with `< 10` patients) |
| `/api/audit/summary` | `GET` | Ingestion counts, normalization rule impacts, PII-free rejection ledger, PHI leak scan, and query audit log |
| `/api/tests/break-pipeline` | `POST` | Runs the 4 adversarial bad-input tests in an isolated temp store |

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
frontend/          # React + Vite + Tailwind CSS researcher workbench
tests/             # Automated pytest suite
docs/              # 1-page Design Document, Differencing-Attack Defense & Honest AI Log
```

See [docs/DESIGN_AND_AI_LOG.md](docs/DESIGN_AND_AI_LOG.md) for our 1-page design document, differencing-attack defense, limitations, and AI log.
