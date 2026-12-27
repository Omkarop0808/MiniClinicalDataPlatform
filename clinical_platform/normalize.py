"""Stage 2: Clinical Normalization & Referential Integrity.

Transforms Stage 1 `staged_*` tables into `norm_*` tables by applying six
explicit, auditable rules and recording exact affected row counts for each:
  1. Unified calendar date format (YYYY-MM-DD, no timezone shifting).
  2. Exact duplicate removal (logged to `rejected_rows` as EXACT_DUPLICATE).
  3. Blank value handling (clinically valid blanks -> SQL NULL).
  4. Referential integrity & timeline check (ORPHAN_PATIENT, EVENT_BEFORE_BIRTH).
  5. Generic drug name extraction across all RxNorm prescription strings.
  6. One canonical unit per lab test (math conversions + alias unification;
     impossible units rejected and logged as INVALID_LAB_UNIT).
"""
from __future__ import annotations

import re
from typing import Any

import duckdb

from .config import LAB_UNIT_RULES

# ---------------------------------------------------------------------------
# Generic drug name extraction (RxNorm Clinical Drug -> clean generic name)
# ---------------------------------------------------------------------------
_BRACKET_BRAND_RE = re.compile(r"\[[^\]]*\]")
_LEADING_PREFIX_RE = re.compile(
    r"^(?:(?:abuse-deterrent|pediatric)\s+|"
    r"\d+(?:\.\d+)?\s*(?:HR|ML|MG|MCG|UNT|ACTUAT|DAY|WEEK|PACK)\s+)+",
    re.IGNORECASE,
)
# Matches the first dosage/strength token (e.g., "500 MG", "0.5 MG/ML", "4000 UNT/ML", "5 %")
_STRENGTH_START_RE = re.compile(
    r"\s+\d+(?:\.\d+)?\s*(?:MG|MCG|UG|G|ML|L|MEQ|UNT|IU|ACTUAT|%)(?:/[A-Z0-9._]+)?\b.*$",
    re.IGNORECASE,
)
# Trailing dosage forms when no numeric strength precedes them
_DOSAGE_FORM_RE = re.compile(
    r"\b(?:extended release|delayed release|sustained release|chewable|disintegrating|"
    r"oral|topical|ophthalmic|nasal|rectal|vaginal|injectable|intravenous|subcutaneous|"
    r"transdermal|prefilled|metered dose|auto-?injector|pen injector|"
    r"tablet|capsule|solution|suspension|injection|syringe|inhaler|cream|ointment|"
    r"gel|lotion|patch|system|spray|drops|powder|lozenge|suppository|implant|"
    r"pack|kit|cartridge|vial|ampule|film|strip|bar|soap|shampoo)\b.*$",
    re.IGNORECASE,
)
# Common pharmaceutical salt/ester suffixes to strip so e.g. "Metformin hydrochloride" -> "metformin"
_SALT_SUFFIXES = (
    "hydrochloride",
    "hydrocholoride",  # real Synthea typo in Amiodarone
    "dihydrochloride",
    "hydrobromide",
    "bitartrate",
    "sodium",
    "disodium",
    "potassium",
    "calcium",
    "magnesium",
    "acetate",
    "sulfate",
    "maleate",
    "tartrate",
    "mesylate",
    "monohydrate",
    "dihydrate",
    "trihydrate",
    "citrate",
    "fumarate",
    "besylate",
    "succinate",
    "propionate",
    "dipropionate",
    "valerate",
    "phosphate",
    "gluconate",
    "bromide",
    "chloride",
    "nitrate",
    "oxide",
    "stearate",
    "tromethamine",
    "olamine",
    "pamoate",
    "palmitate",
    "porcine",
    "human",
    "anhydrous",
    "hcl",
)
_SALT_RE = re.compile(
    r"(?:\s+(?:" + "|".join(_SALT_SUFFIXES) + r"))+\s*$",
    re.IGNORECASE,
)


def _clean_single_ingredient(part: str) -> str:
    text = _BRACKET_BRAND_RE.sub("", part).strip()
    # Remove curly-brace pack wrappers like "{7 (ethinyl estradiol ... ) }"
    text = re.sub(r"^\{\s*\d+\s*\(", "", text)
    text = re.sub(r"[\{\}\(\)]", " ", text).strip()
    text = _LEADING_PREFIX_RE.sub("", text).strip()
    text = _STRENGTH_START_RE.sub("", text).strip()
    text = _DOSAGE_FORM_RE.sub("", text).strip()
    # Collapse double spaces (e.g., "heparin sodium  porcine") before stripping salts
    text = re.sub(r"\s+", " ", text).strip().lower()
    # Strip trailing pharmaceutical salt words (loop once in case of two salts like "sodium porcine")
    cleaned = _SALT_RE.sub("", text).strip()
    return cleaned if cleaned else text


def extract_generic_drug_name(description: str | None) -> str:
    """Extract a normalized lowercase generic drug name from an RxNorm description.

    Examples:
      '24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet' -> 'metformin'
      'amLODIPine 2.5 MG Oral Tablet' -> 'amlodipine'
      'Warfarin Sodium 5 MG Oral Tablet' -> 'warfarin'
      '1 ML Epoetin Alfa 4000 UNT/ML Injection [Epogen]' -> 'epoetin alfa'
    """
    if not description or not description.strip():
        return ""
    # Split multi-ingredient combo drugs on ' / ' (spaces around slash avoid splitting MG/ML)
    parts = [p.strip() for p in description.split(" / ") if p.strip()]
    cleaned_parts = [_clean_single_ingredient(p) for p in parts]
    cleaned_parts = [p for p in cleaned_parts if p]
    return " / ".join(cleaned_parts)


def _record_rule(
    rules_log: list[dict[str, Any]],
    rule_name: str,
    table_name: str,
    rows_affected: int,
    explanation: str,
) -> None:
    rules_log.append(
        {
            "rule_name": rule_name,
            "table_name": table_name,
            "rows_affected": int(rows_affected),
            "explanation": explanation,
        }
    )


def run_normalization(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Execute Stage 2 normalization across all 4 staged tables."""
    rules_log: list[dict[str, Any]] = []

    # ------------------------------------------------------------------
    # Rule 1: Measure timestamp-to-calendar-date normalizations across files
    # (Actual parsing happened in Stage 1; here we standardize to DATE columns
    #  and report exact counts of timestamp strings converted to YYYY-MM-DD.)
    # ------------------------------------------------------------------
    med_ts_count = int(
        con.execute(
            "SELECT COUNT(*) FROM staged_medications WHERE LENGTH(TRIM(START)) > 10"
        ).fetchone()[0]
    )
    obs_ts_count = int(
        con.execute(
            "SELECT COUNT(*) FROM staged_observations WHERE LENGTH(TRIM(DATE)) > 10"
        ).fetchone()[0]
    )
    _record_rule(
        rules_log,
        "UNIFY_DATE_FORMAT",
        "medications",
        med_ts_count,
        "Extracted calendar date YYYY-MM-DD from full UTC timestamps without timezone conversion.",
    )
    _record_rule(
        rules_log,
        "UNIFY_DATE_FORMAT",
        "observations",
        obs_ts_count,
        "Extracted calendar date YYYY-MM-DD from full UTC timestamps without timezone conversion.",
    )

    # ------------------------------------------------------------------
    # Rule 2: Exact duplicate removal across all 4 tables (logged to rejected_rows)
    # ------------------------------------------------------------------
    # 2a. patients: deduplicate exact rows AND duplicate patient Id
    con.execute("DROP TABLE IF EXISTS _dedup_patients")
    con.execute(
        """
        CREATE TEMP TABLE _dedup_patients AS
        SELECT
            *,
            ROW_NUMBER() OVER (PARTITION BY Id ORDER BY source_row_num) AS rn
        FROM staged_patients
        """
    )
    pat_dups = int(con.execute("SELECT COUNT(*) FROM _dedup_patients WHERE rn > 1").fetchone()[0])
    if pat_dups > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'patients', source_row_num,
                   'DUPLICATE_PATIENT_ID', 'Duplicate patient Id removed (kept first occurrence)'
            FROM _dedup_patients WHERE rn > 1
            """
        )
    con.execute("DROP TABLE IF EXISTS norm_patients")
    con.execute(
        """
        CREATE TABLE norm_patients AS
        SELECT
            source_row_num,
            TRIM(Id) AS raw_patient_id,
            parsed_birthdate AS birth_date,
            parsed_deathdate AS death_date,
            NULLIF(TRIM(GENDER), '') AS gender,
            NULLIF(TRIM(RACE), '') AS race,
            NULLIF(TRIM(ETHNICITY), '') AS ethnicity,
            NULLIF(TRIM(STATE), '') AS state,
            NULLIF(TRIM(MARITAL), '') AS marital,
            TRY_CAST(NULLIF(TRIM(HEALTHCARE_EXPENSES), '') AS DOUBLE) AS healthcare_expenses,
            TRY_CAST(NULLIF(TRIM(HEALTHCARE_COVERAGE), '') AS DOUBLE) AS healthcare_coverage,
            -- Keep original PII columns ONLY temporarily inside Stage 2 so Stage 3
            -- can build its PHI leak-scan verification list before dropping them!
            SSN, DRIVERS, PASSPORT, PREFIX, FIRST, LAST, SUFFIX, MAIDEN,
            BIRTHPLACE, ADDRESS, CITY, COUNTY, ZIP, LAT, LON
        FROM _dedup_patients
        WHERE rn = 1
        """
    )
    _record_rule(
        rules_log,
        "REMOVE_DUPLICATES",
        "patients",
        pat_dups,
        "Removed duplicate patient Ids (kept earliest row; logged in rejected_rows).",
    )

    # 2b. conditions: exact duplicate removal + FK + timeline check
    con.execute("DROP TABLE IF EXISTS _dedup_conditions")
    con.execute(
        """
        CREATE TEMP TABLE _dedup_conditions AS
        SELECT
            *,
            ROW_NUMBER() OVER (
                PARTITION BY START, STOP, PATIENT, ENCOUNTER, CODE, DESCRIPTION
                ORDER BY source_row_num
            ) AS rn
        FROM staged_conditions
        """
    )
    cond_dups = int(con.execute("SELECT COUNT(*) FROM _dedup_conditions WHERE rn > 1").fetchone()[0])
    if cond_dups > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'conditions', source_row_num,
                   'EXACT_DUPLICATE', 'Exact duplicate condition row removed'
            FROM _dedup_conditions WHERE rn > 1
            """
        )
    _record_rule(
        rules_log,
        "REMOVE_DUPLICATES",
        "conditions",
        cond_dups,
        "Removed exact duplicate condition rows (logged in rejected_rows).",
    )

    # FK & timeline check for conditions
    con.execute("DROP TABLE IF EXISTS _fk_conditions")
    con.execute(
        """
        CREATE TEMP TABLE _fk_conditions AS
        SELECT
            c.*,
            p.raw_patient_id AS matched_patient,
            p.birth_date AS patient_birth_date
        FROM _dedup_conditions c
        LEFT JOIN norm_patients p ON TRIM(c.PATIENT) = p.raw_patient_id
        WHERE c.rn = 1
        """
    )
    cond_orphans = int(
        con.execute("SELECT COUNT(*) FROM _fk_conditions WHERE matched_patient IS NULL").fetchone()[0]
    )
    if cond_orphans > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'conditions', source_row_num,
                   'ORPHAN_PATIENT', 'Condition PATIENT not found in patients.csv'
            FROM _fk_conditions WHERE matched_patient IS NULL
            """
        )
    cond_prebirth = int(
        con.execute(
            "SELECT COUNT(*) FROM _fk_conditions WHERE matched_patient IS NOT NULL AND parsed_start < patient_birth_date"
        ).fetchone()[0]
    )
    if cond_prebirth > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'conditions', source_row_num,
                   'EVENT_BEFORE_BIRTH', 'Condition START date precedes patient BIRTHDATE'
            FROM _fk_conditions WHERE matched_patient IS NOT NULL AND parsed_start < patient_birth_date
            """
        )
    con.execute("DROP TABLE IF EXISTS norm_conditions")
    con.execute(
        """
        CREATE TABLE norm_conditions AS
        SELECT
            source_row_num,
            TRIM(PATIENT) AS raw_patient_id,
            NULLIF(TRIM(ENCOUNTER), '') AS raw_encounter_id,
            parsed_start AS start_date,
            parsed_stop AS stop_date,
            TRIM(CODE) AS code,
            TRIM(DESCRIPTION) AS description
        FROM _fk_conditions
        WHERE matched_patient IS NOT NULL
          AND parsed_start >= patient_birth_date
        """
    )
    _record_rule(
        rules_log,
        "CHECK_REFERENTIAL_INTEGRITY",
        "conditions",
        cond_orphans + cond_prebirth,
        f"Rejected {cond_orphans} orphan-patient rows and {cond_prebirth} pre-birth condition rows.",
    )

    # 2c. medications: exact duplicate removal + FK + timeline + generic drug extraction
    con.execute("DROP TABLE IF EXISTS _dedup_medications")
    con.execute(
        """
        CREATE TEMP TABLE _dedup_medications AS
        SELECT
            *,
            ROW_NUMBER() OVER (
                PARTITION BY START, STOP, PATIENT, PAYER, ENCOUNTER, CODE, DESCRIPTION,
                             BASE_COST, PAYER_COVERAGE, DISPENSES, TOTALCOST, REASONCODE, REASONDESCRIPTION
                ORDER BY source_row_num
            ) AS rn
        FROM staged_medications
        """
    )
    med_dups = int(con.execute("SELECT COUNT(*) FROM _dedup_medications WHERE rn > 1").fetchone()[0])
    if med_dups > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'medications', source_row_num,
                   'EXACT_DUPLICATE', 'Exact duplicate medication row removed'
            FROM _dedup_medications WHERE rn > 1
            """
        )
    _record_rule(
        rules_log,
        "REMOVE_DUPLICATES",
        "medications",
        med_dups,
        "Removed exact duplicate medication rows (logged in rejected_rows).",
    )

    # Build generic drug lookup table across all distinct descriptions
    distinct_descs = [
        r[0]
        for r in con.execute(
            "SELECT DISTINCT DESCRIPTION FROM _dedup_medications WHERE rn = 1"
        ).fetchall()
    ]
    generic_rows = [(d, extract_generic_drug_name(d)) for d in distinct_descs]
    con.execute("DROP TABLE IF EXISTS _med_generic_map")
    con.execute(
        "CREATE TEMP TABLE _med_generic_map (raw_desc VARCHAR, generic_name VARCHAR)"
    )
    con.executemany("INSERT INTO _med_generic_map VALUES (?, ?)", generic_rows)

    con.execute("DROP TABLE IF EXISTS _fk_medications")
    con.execute(
        """
        CREATE TEMP TABLE _fk_medications AS
        SELECT
            m.*,
            g.generic_name,
            p.raw_patient_id AS matched_patient,
            p.birth_date AS patient_birth_date
        FROM _dedup_medications m
        LEFT JOIN _med_generic_map g ON m.DESCRIPTION = g.raw_desc
        LEFT JOIN norm_patients p ON TRIM(m.PATIENT) = p.raw_patient_id
        WHERE m.rn = 1
        """
    )
    med_orphans = int(
        con.execute("SELECT COUNT(*) FROM _fk_medications WHERE matched_patient IS NULL").fetchone()[0]
    )
    if med_orphans > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'medications', source_row_num,
                   'ORPHAN_PATIENT', 'Medication PATIENT not found in patients.csv'
            FROM _fk_medications WHERE matched_patient IS NULL
            """
        )
    med_prebirth = int(
        con.execute(
            "SELECT COUNT(*) FROM _fk_medications WHERE matched_patient IS NOT NULL AND parsed_start < patient_birth_date"
        ).fetchone()[0]
    )
    if med_prebirth > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'medications', source_row_num,
                   'EVENT_BEFORE_BIRTH', 'Medication START date precedes patient BIRTHDATE'
            FROM _fk_medications WHERE matched_patient IS NOT NULL AND parsed_start < patient_birth_date
            """
        )
    con.execute("DROP TABLE IF EXISTS norm_medications")
    con.execute(
        """
        CREATE TABLE norm_medications AS
        SELECT
            source_row_num,
            TRIM(PATIENT) AS raw_patient_id,
            NULLIF(TRIM(PAYER), '') AS raw_payer_id,
            NULLIF(TRIM(ENCOUNTER), '') AS raw_encounter_id,
            parsed_start AS start_date,
            parsed_stop AS stop_date,
            TRIM(CODE) AS code,
            TRIM(DESCRIPTION) AS description,
            generic_name,
            TRY_CAST(NULLIF(TRIM(BASE_COST), '') AS DOUBLE) AS base_cost,
            TRY_CAST(NULLIF(TRIM(TOTALCOST), '') AS DOUBLE) AS total_cost,
            TRY_CAST(NULLIF(TRIM(DISPENSES), '') AS BIGINT) AS dispenses,
            NULLIF(TRIM(REASONCODE), '') AS reason_code,
            NULLIF(TRIM(REASONDESCRIPTION), '') AS reason_description
        FROM _fk_medications
        WHERE matched_patient IS NOT NULL
          AND parsed_start >= patient_birth_date
        """
    )
    med_norm_count = int(con.execute("SELECT COUNT(*) FROM norm_medications").fetchone()[0])
    distinct_generics = int(
        con.execute("SELECT COUNT(DISTINCT generic_name) FROM norm_medications").fetchone()[0]
    )
    _record_rule(
        rules_log,
        "CHECK_REFERENTIAL_INTEGRITY",
        "medications",
        med_orphans + med_prebirth,
        f"Rejected {med_orphans} orphan-patient rows and {med_prebirth} pre-birth medication rows.",
    )
    _record_rule(
        rules_log,
        "NORMALIZE_GENERIC_DRUGS",
        "medications",
        med_norm_count,
        f"Mapped {len(distinct_descs)} RxNorm prescription strings into {distinct_generics} normalized generic drug names.",
    )

    # 2d. observations: exact duplicate removal + FK + timeline + lab unit standardization
    con.execute("DROP TABLE IF EXISTS _dedup_observations")
    con.execute(
        """
        CREATE TEMP TABLE _dedup_observations AS
        SELECT
            *,
            ROW_NUMBER() OVER (
                PARTITION BY DATE, PATIENT, ENCOUNTER, CODE, DESCRIPTION, VALUE, UNITS, TYPE
                ORDER BY source_row_num
            ) AS rn
        FROM staged_observations
        """
    )
    obs_dups = int(con.execute("SELECT COUNT(*) FROM _dedup_observations WHERE rn > 1").fetchone()[0])
    if obs_dups > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'observations', source_row_num,
                   'EXACT_DUPLICATE', 'Exact duplicate observation row removed'
            FROM _dedup_observations WHERE rn > 1
            """
        )
    _record_rule(
        rules_log,
        "REMOVE_DUPLICATES",
        "observations",
        obs_dups,
        "Removed exact duplicate observation rows (logged in rejected_rows).",
    )

    # Build lab unit rule lookup tables in DuckDB from config.LAB_UNIT_RULES
    con.execute("DROP TABLE IF EXISTS _lab_unit_rules")
    con.execute("DROP TABLE IF EXISTS _governed_lab_codes")
    con.execute(
        """
        CREATE TEMP TABLE _lab_unit_rules (
            loinc_code VARCHAR,
            source_unit VARCHAR,
            canonical_unit VARCHAR,
            scale DOUBLE,
            offset_val DOUBLE
        )
        """
    )
    con.execute("CREATE TEMP TABLE _governed_lab_codes (loinc_code VARCHAR, canonical_unit VARCHAR)")

    rule_rows = []
    gov_rows = []
    for code, rule in LAB_UNIT_RULES.items():
        gov_rows.append((code, rule.canonical_unit))
        for src_u, (scale, offset) in rule.accepted_units.items():
            rule_rows.append((code, src_u, rule.canonical_unit, float(scale), float(offset)))
    con.executemany("INSERT INTO _lab_unit_rules VALUES (?, ?, ?, ?, ?)", rule_rows)
    con.executemany("INSERT INTO _governed_lab_codes VALUES (?, ?)", gov_rows)

    con.execute("DROP TABLE IF EXISTS _obs_checked")
    con.execute(
        """
        CREATE TEMP TABLE _obs_checked AS
        SELECT
            o.*,
            p.raw_patient_id AS matched_patient,
            p.birth_date AS patient_birth_date,
            g.canonical_unit AS expected_unit,
            r.canonical_unit AS mapped_unit,
            r.scale AS unit_scale,
            r.offset_val AS unit_offset
        FROM _dedup_observations o
        LEFT JOIN norm_patients p ON TRIM(o.PATIENT) = p.raw_patient_id
        LEFT JOIN _governed_lab_codes g ON TRIM(o.CODE) = g.loinc_code
        LEFT JOIN _lab_unit_rules r
            ON TRIM(o.CODE) = r.loinc_code
           AND TRIM(COALESCE(o.UNITS, '')) = r.source_unit
        WHERE o.rn = 1
        """
    )

    obs_orphans = int(
        con.execute("SELECT COUNT(*) FROM _obs_checked WHERE matched_patient IS NULL").fetchone()[0]
    )
    if obs_orphans > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'observations', source_row_num,
                   'ORPHAN_PATIENT', 'Observation PATIENT not found in patients.csv'
            FROM _obs_checked WHERE matched_patient IS NULL
            """
        )

    obs_prebirth = int(
        con.execute(
            "SELECT COUNT(*) FROM _obs_checked WHERE matched_patient IS NOT NULL AND parsed_date < patient_birth_date"
        ).fetchone()[0]
    )
    if obs_prebirth > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'observations', source_row_num,
                   'EVENT_BEFORE_BIRTH', 'Observation DATE precedes patient BIRTHDATE'
            FROM _obs_checked WHERE matched_patient IS NOT NULL AND parsed_date < patient_birth_date
            """
        )

    # Reject rows for governed LOINC codes whose unit is NOT in accepted_units (e.g. HbA1c in 'kg')
    obs_bad_unit = int(
        con.execute(
            """
            SELECT COUNT(*) FROM _obs_checked
            WHERE matched_patient IS NOT NULL
              AND parsed_date >= patient_birth_date
              AND expected_unit IS NOT NULL
              AND mapped_unit IS NULL
            """
        ).fetchone()[0]
    )
    if obs_bad_unit > 0:
        con.execute(
            """
            INSERT INTO rejected_rows
            SELECT 'normalization', 'observations', source_row_num,
                   'INVALID_LAB_UNIT',
                   'Unexpected unit "' || COALESCE(NULLIF(TRIM(UNITS), ''), 'BLANK')
                   || '" for LOINC ' || TRIM(CODE) || ' (expected canonical: ' || expected_unit || ')'
            FROM _obs_checked
            WHERE matched_patient IS NOT NULL
              AND parsed_date >= patient_birth_date
              AND expected_unit IS NOT NULL
              AND mapped_unit IS NULL
            """
        )

    # Count rows where unit was mathematically converted or alias-standardized
    obs_unit_converted = int(
        con.execute(
            """
            SELECT COUNT(*) FROM _obs_checked
            WHERE matched_patient IS NOT NULL
              AND parsed_date >= patient_birth_date
              AND mapped_unit IS NOT NULL
              AND (TRIM(COALESCE(UNITS, '')) <> mapped_unit OR unit_scale <> 1.0 OR unit_offset <> 0.0)
            """
        ).fetchone()[0]
    )

    con.execute("DROP TABLE IF EXISTS norm_observations")
    con.execute(
        """
        CREATE TABLE norm_observations AS
        SELECT
            source_row_num,
            TRIM(PATIENT) AS raw_patient_id,
            NULLIF(TRIM(ENCOUNTER), '') AS raw_encounter_id,
            parsed_date AS obs_date,
            TRIM(CODE) AS code,
            TRIM(DESCRIPTION) AS description,
            TRIM(VALUE) AS raw_value,
            CASE
                WHEN numeric_value IS NOT NULL AND mapped_unit IS NOT NULL
                    THEN ROUND(numeric_value * unit_scale + unit_offset, 4)
                ELSE numeric_value
            END AS numeric_value,
            COALESCE(mapped_unit, NULLIF(TRIM(UNITS), '')) AS unit,
            LOWER(TRIM(COALESCE(TYPE, ''))) AS value_type
        FROM _obs_checked
        WHERE matched_patient IS NOT NULL
          AND parsed_date >= patient_birth_date
          AND (expected_unit IS NULL OR mapped_unit IS NOT NULL)
        """
    )
    _record_rule(
        rules_log,
        "CHECK_REFERENTIAL_INTEGRITY",
        "observations",
        obs_orphans + obs_prebirth,
        f"Rejected {obs_orphans} orphan-patient rows and {obs_prebirth} pre-birth observation rows.",
    )
    _record_rule(
        rules_log,
        "STANDARDIZE_LAB_UNITS",
        "observations",
        obs_unit_converted + obs_bad_unit,
        f"Converted/standardized {obs_unit_converted} multi-unit lab rows (e.g. Globulin g/dL->g/L, ALT/AST/AlkPhos [iU]/L->U/L, eGFR) and rejected {obs_bad_unit} incompatible-unit rows.",
    )

    # ------------------------------------------------------------------
    # Rule 3: Report clinically valid blanks preserved as NULL
    # ------------------------------------------------------------------
    valid_blanks = {
        "patients_alive_blank_deathdate": int(
            con.execute("SELECT COUNT(*) FROM norm_patients WHERE death_date IS NULL").fetchone()[0]
        ),
        "conditions_ongoing_blank_stop": int(
            con.execute("SELECT COUNT(*) FROM norm_conditions WHERE stop_date IS NULL").fetchone()[0]
        ),
        "medications_ongoing_blank_stop": int(
            con.execute("SELECT COUNT(*) FROM norm_medications WHERE stop_date IS NULL").fetchone()[0]
        ),
        "observations_blank_units": int(
            con.execute("SELECT COUNT(*) FROM norm_observations WHERE unit IS NULL").fetchone()[0]
        ),
    }
    _record_rule(
        rules_log,
        "PRESERVE_CLINICAL_NULLS",
        "all_tables",
        sum(valid_blanks.values()),
        "Preserved clinically valid blanks as SQL NULL (living patients' DEATHDATE, ongoing condition/medication STOP dates, unitless text observations).",
    )

    # Persist normalization rules audit table in DuckDB
    con.execute("DROP TABLE IF EXISTS normalization_report")
    con.execute(
        """
        CREATE TABLE normalization_report (
            rule_name VARCHAR NOT NULL,
            table_name VARCHAR NOT NULL,
            rows_affected BIGINT NOT NULL,
            explanation VARCHAR NOT NULL
        )
        """
    )
    con.executemany(
        "INSERT INTO normalization_report VALUES (?, ?, ?, ?)",
        [(r["rule_name"], r["table_name"], r["rows_affected"], r["explanation"]) for r in rules_log],
    )

    norm_counts = {
        tbl: int(con.execute(f"SELECT COUNT(*) FROM norm_{tbl}").fetchone()[0])
        for tbl in ("patients", "conditions", "medications", "observations")
    }

    return {
        "norm_counts": norm_counts,
        "total_norm_rows": sum(norm_counts.values()),
        "rules": rules_log,
        "valid_blanks_preserved": valid_blanks,
    }
