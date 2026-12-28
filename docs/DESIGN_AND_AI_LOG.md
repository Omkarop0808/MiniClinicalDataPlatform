# Mini Clinical Data Platform — Design Document & AI Log

## 1. Architecture & Key Design Decisions

Our platform processes all 4 CSVs (**1,891,032 raw rows**) in one command into a single embedded **DuckDB** store (`clinical_clean.duckdb`) behind a **FastAPI** aggregate-only Query API and **React + Tailwind** workbench:

1. **String-First Ingestion (`ingest.py`)**: All 4 CSVs are loaded with `all_varchar=true` and original 1-indexed `source_row_num` so malformed dates or values never crash or vanish silently. Every rejected row is written to a **PII-free `rejected_rows` ledger** (`stage`, `source_table`, `source_row_num`, `reason_code`, `reason_detail` — zero names/SSNs). On the Coherent dataset, Stage 1 caught **70 real `medications.csv` rows where `STOP < START`**.
2. **Evidence-Driven Normalization (`normalize.py`)**:
   * **Dates**: Normalized `YYYY-MM-DD` and full UTC timestamps (`2006-02-23T02:35:36Z`) to exact calendar `DATE` without timezone shifting (1,851,549 timestamp rows).
   * **Duplicates**: Removed and logged **1,249 exact duplicate rows** in `observations.csv`.
   * **Blanks**: Distinguished valid clinical NULLs (2,000 living patients with blank `DEATHDATE`, ongoing `STOP` dates, unitless text observations — 87,657 blanks preserved) from broken required fields (rejected).
   * **Generic Drugs**: Mapped 164 RxNorm strings into clean generic names (e.g., all 28,065 metformin rows → `metformin`, unifying tall-man casing like `amLODIPine`/`Amlodipine` and catching a real typo `Amiodarone hydrocholoride`).
   * **Lab Units**: Standardized all **5 multi-unit LOINC codes** (`10834-0` Globulin `g/dL × 10 → g/L`; `1742-6`/`1920-8`/`6768-6` `[iU]/L → U/L`; `33914-3` eGFR) affecting **31,844 rows** (0 multi-unit codes remain). Incompatible units (e.g., HbA1c in `kg`) are rejected as `INVALID_LAB_UNIT`.
3. **Defense-in-Depth Privacy (`privacy.py`)**:
   * Dropped 15 PII columns including **`LAT`/`LON`** (which pinpoint a home even without a street address).
   * Replaced **all** IDs (`patients=3,539`, `encounters=224,643`, `payers=10`) with deterministic keyed hashes (`HMAC-SHA256` / double-keyed `SHA-256`) rather than broken MD5 or unsalted hashes.
   * **Bonus #1 — Consistent Per-Patient Date Shifting**: Shifted every patient's dates across all 4 tables by one deterministic domain-separated offset in `[-180, +180]` days, dropped all raw/staging/map tables so no offset is ever stored, and proved invariance (`unshifted = 66 == shifted = 66`).
   * **Bonus #2 — Automated PHI Leak Scanner & Safe Catalog**: Re-scans all 6 persisted tables with regex + sampled PII token probes (`0 leaks`), and filters UI dropdowns (`/api/catalog`) so rare codes with `< 10` patients never appear even as metadata.
4. **Why We Explicitly Rejected RAG**: Vector RAG over patient records fails both clinical accuracy (cannot count accurately across 1.48M rows) and privacy (risks leaking PHI into LLM context). All cohort counts run via 100% deterministic, parameterized DuckDB SQL.

---

## 2. Handling Multi-Query Differencing Attacks (Design Explanation)

Refusing any single query with `count < 10` does **not** stop a determined attacker who runs two overlapping queries that each return `>= 10`:
* **Query A:** *"Type 2 Diabetes patients"* → returns `382`
* **Query B:** *"Type 2 Diabetes patients EXCEPT age 92 in Massachusetts"* → returns `381`
* **Difference (`382 - 381 = 1`):** The attacker just confirmed that exact 92-year-old has Diabetes!

In a production clinical platform, we defend against composition/differencing attacks with **4 layered controls**:
1. **Differential Privacy (Noise Injection):** Add calibrated Laplace/Gaussian noise (`ε`-differential privacy) to every returned count so subtracting two adjacent queries yields noise rather than an exact `1`.
2. **Per-User Privacy Budget (`ε`-Accounting):** Assign each researcher a finite privacy budget per dataset; once exhausted, block further queries until IRB review.
3. **Query Auditing & Overlap Detection:** Log every query predicate (already implemented in our `query_audit_log`!) and throttle or block sessions issuing high-overlap or repeated `< 10` probing queries.
4. **Controlled Rounding & Complementary Suppression:** Round counts to the nearest multiple of 5 or 10 and restrict arbitrary boolean negation (`NOT`) or narrow custom age ranges to fixed bins (e.g., 10-year age bands).

---

## 3. Limits & What We Left Out (and Why)

* **Full Differential Privacy & User Authentication**: Left out of the code as instructed (*"You don't need to code that part"* and *"Never include passwords or API keys"*); documented above and partially supported via `query_audit_log`.
* **External RxNorm / UMLS API Lookups**: Intentionally avoided network dependencies so the pipeline runs 100% offline in one command; our deterministic parser handles all Synthea/Coherent formulations cleanly, though exotic unseen brand-only names without an active ingredient would need a local RxNorm table.
* **Free-Text Clinical Notes**: The 4 provided CSVs contain structured EHR tables only; unstructured note redaction was left out to keep the codebase focused and auditable.

---

## 4. Honest AI Log

* **What we used AI for:** Profiling the 4 CSVs quickly, drafting modular DuckDB SQL for ingestion/normalization/privacy, scaffolding the FastAPI endpoints, pytest suite, and React + Tailwind dashboard.
* **What AI got wrong (and what we caught & changed):**
  1. **DuckDB Performance Bottleneck:** The first draft of `privacy.py` used Python `executemany` for ~225k encounter IDs and ran regex leak scans row-by-row over all 1.48M observation rows, causing runs to stall >60s. We refactored encounter/payer hashing to vectorized DuckDB SQL, switched bulk inserts to chunked multi-row `VALUES`, and scanned `DISTINCT` values per column — cutting Stage 3 dramatically.
  2. **Hidden Dataset Quirks Missed Initially:** Initial regex rules missed Synthea's real spelling typo (`Amiodarone hydrocholoride`) and the `Abuse-Deterrent 12 HR` prefix; inspecting the actual 164 distinct drug outputs caught both immediately.
  3. **FastAPI Deprecation & Verification:** AI initially used deprecated `@app.on_event("shutdown")`, which we replaced with a modern `lifespan` context manager. We also rejected trusting DuckDB's benchmark count (`66`) blindly and wrote an independent raw Pandas cross-check verifying `66` (strictly `>` 5.7% and strictly later calendar day) vs `70` (`>=` same day) and `68` (`>= 5.7`).
  4. **Rejected Over-Engineering:** We considered adding RAG or a separate Next.js/Postgres stack, and explicitly rejected both after evaluating accuracy, HIPAA privacy, and the single-command judge requirement.
  5. **Playwright E2E Visual QA Catches:** Live Playwright testing across all 4 tabs caught that `LIMIT 30` in `/api/catalog` excluded HbA1c (`4548-4`) from the Lab dropdown (raised to `LIMIT 150`), that the rare-code `< 10` preset lacked a visible label in the dropdown (added explicit rare-code indicator + active filter chips), and that the rejection sample only showed `medications` before `observations` (changed to balanced per-reason sampling via `ROW_NUMBER()`).
