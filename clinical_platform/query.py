"""Stage 4 Core: Safe, Aggregate-Only Clinical Query Engine.

Enforces two non-negotiable clinical privacy guarantees on every query:
  1. Aggregate-only: returns ONLY patient counts — never individual records,
     patient IDs, dates, or row-level clinical data.
  2. K-anonymity small-cell suppression: any cohort with count < MIN_COHORT_COUNT
     (default 10) is refused — the exact count is NEVER returned in the payload.

Also maintains a `query_audit_log` table to track query activity and warn when
repeated overlapping queries resemble a differencing attack.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

import duckdb
from pydantic import BaseModel, Field

from .config import (
    MIN_COHORT_COUNT,
    RESEARCH_DIABETES_SNOMED,
    RESEARCH_HBA1C_LOINC,
    RESEARCH_HBA1C_THRESHOLD,
    RESEARCH_METFORMIN_GENERIC,
    RESEARCH_MIN_AGE,
)

LabOperator = Literal[">", ">=", "<", "<=", "="]

_ALLOWED_OPERATORS: dict[str, str] = {
    ">": ">",
    ">=": ">=",
    "<": "<",
    "<=": "<=",
    "=": "=",
}


class CohortQueryRequest(BaseModel):
    """Typed researcher filter payload — strictly validated by Pydantic v2."""

    diagnosis_code: str | None = Field(
        default=None, description="Exact SNOMED condition code, e.g. '44054006'"
    )
    diagnosis_contains: str | None = Field(
        default=None, description="Case-insensitive substring match on condition description"
    )
    generic_drug: str | None = Field(
        default=None, description="Normalized generic drug name, e.g. 'metformin'"
    )
    lab_code: str | None = Field(
        default=None, description="Exact LOINC observation code, e.g. '4548-4'"
    )
    lab_operator: LabOperator = Field(
        default=">", description="Comparison operator for numeric lab value"
    )
    lab_threshold: float | None = Field(
        default=None, description="Numeric threshold for the selected LOINC lab test"
    )
    lab_after_drug: bool = Field(
        default=False,
        description="If true (and both generic_drug + lab_code are set), require lab date strictly AFTER earliest drug start date.",
    )
    min_age_at_drug: int | None = Field(
        default=None,
        ge=0,
        le=120,
        description="Minimum patient age (years) on their earliest drug start date.",
    )
    gender: str | None = Field(default=None, description="Optional gender filter: 'M' or 'F'")
    race: str | None = Field(default=None, description="Optional race filter")
    state: str | None = Field(default=None, description="Optional US state filter")


def ensure_query_audit_table(con: duckdb.DuckDBPyConnection) -> None:
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS query_audit_log (
            query_id VARCHAR NOT NULL,
            queried_at VARCHAR NOT NULL,
            query_type VARCHAR NOT NULL,
            filters_json VARCHAR NOT NULL,
            suppressed BOOLEAN NOT NULL,
            disclosed_count BIGINT,
            differencing_warning VARCHAR
        )
        """
    )


def apply_privacy_gate(raw_count: int, min_count: int = MIN_COHORT_COUNT) -> dict[str, Any]:
    """Enforce k-anonymity small-cell suppression. Never exposes counts < min_count."""
    if raw_count < min_count:
        return {
            "suppressed": True,
            "patient_count": None,
            "display": f"< {min_count} (Suppressed)",
            "min_threshold": min_count,
            "reason": (
                f"Refused: matching cohort has fewer than {min_count} patients. "
                "Exact counts under 10 are suppressed to prevent patient re-identification."
            ),
        }
    return {
        "suppressed": False,
        "patient_count": int(raw_count),
        "display": f"{int(raw_count):,}",
        "min_threshold": min_count,
        "reason": None,
    }


def _check_differencing_risk(
    con: duckdb.DuckDBPyConnection,
    filters_dict: dict[str, Any],
    suppressed: bool,
) -> str | None:
    """Detect suspicious patterns resembling a multi-query differencing attack."""
    ensure_query_audit_table(con)
    recent_suppressed = int(
        con.execute(
            """
            SELECT COUNT(*) FROM (
                SELECT suppressed FROM query_audit_log
                ORDER BY queried_at DESC
                LIMIT 5
            ) WHERE suppressed = true
            """
        ).fetchone()[0]
    )
    if suppressed and recent_suppressed >= 2:
        return (
            "PRIVACY ALERT: Multiple small-cohort (<10) queries detected in sequence. "
            "In production, this session would be rate-limited to prevent differencing attacks."
        )
    if len(filters_dict) >= 4:
        return (
            "Notice: High-dimensional filter stack (4+ predicates) logged for differencing-attack audit."
        )
    return None


def _log_query(
    con: duckdb.DuckDBPyConnection,
    query_type: str,
    filters_dict: dict[str, Any],
    gated_result: dict[str, Any],
) -> tuple[str, str | None]:
    ensure_query_audit_table(con)
    warning = _check_differencing_risk(con, filters_dict, gated_result["suppressed"])
    qid = f"QRY_{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    con.execute(
        "INSERT INTO query_audit_log VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            qid,
            now_iso,
            query_type,
            json.dumps(filters_dict, sort_keys=True),
            bool(gated_result["suppressed"]),
            gated_result["patient_count"],
            warning,
        ],
    )
    return qid, warning


def answer_research_question(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Answer the exact Dumroo Problem 3 benchmark research question with cohort funnel."""
    total_patients = int(con.execute("SELECT COUNT(*) FROM clean_patients").fetchone()[0])
    t2d_count = int(
        con.execute(
            "SELECT COUNT(DISTINCT patient_id) FROM clean_conditions WHERE code = ?",
            [RESEARCH_DIABETES_SNOMED],
        ).fetchone()[0]
    )
    t2d_met_count = int(
        con.execute(
            """
            SELECT COUNT(DISTINCT c.patient_id)
            FROM clean_conditions c
            INNER JOIN clean_medications m ON c.patient_id = m.patient_id
            WHERE c.code = ? AND m.generic_name = ?
            """,
            [RESEARCH_DIABETES_SNOMED, RESEARCH_METFORMIN_GENERIC],
        ).fetchone()[0]
    )
    t2d_met_adult_count = int(
        con.execute(
            f"""
            WITH t2d AS (
                SELECT DISTINCT patient_id FROM clean_conditions WHERE code = ?
            ),
            first_met AS (
                SELECT patient_id, MIN(start_date) AS first_met_date
                FROM clean_medications
                WHERE generic_name = ?
                GROUP BY patient_id
            )
            SELECT COUNT(DISTINCT p.patient_id)
            FROM clean_patients p
            INNER JOIN t2d ON p.patient_id = t2d.patient_id
            INNER JOIN first_met fm ON p.patient_id = fm.patient_id
            WHERE fm.first_met_date >= (p.birth_date + INTERVAL '{RESEARCH_MIN_AGE} years')::DATE
            """,
            [RESEARCH_DIABETES_SNOMED, RESEARCH_METFORMIN_GENERIC],
        ).fetchone()[0]
    )
    final_count = int(
        con.execute(
            f"""
            WITH t2d AS (
                SELECT DISTINCT patient_id FROM clean_conditions WHERE code = ?
            ),
            first_met AS (
                SELECT patient_id, MIN(start_date) AS first_met_date
                FROM clean_medications
                WHERE generic_name = ?
                GROUP BY patient_id
            ),
            eligible AS (
                SELECT p.patient_id, fm.first_met_date
                FROM clean_patients p
                INNER JOIN t2d ON p.patient_id = t2d.patient_id
                INNER JOIN first_met fm ON p.patient_id = fm.patient_id
                WHERE fm.first_met_date >= (p.birth_date + INTERVAL '{RESEARCH_MIN_AGE} years')::DATE
            )
            SELECT COUNT(DISTINCT e.patient_id)
            FROM eligible e
            INNER JOIN clean_observations o ON o.patient_id = e.patient_id
            WHERE o.code = ?
              AND o.unit = '%'
              AND o.numeric_value > ?
              AND o.obs_date > e.first_met_date
            """,
            [
                RESEARCH_DIABETES_SNOMED,
                RESEARCH_METFORMIN_GENERIC,
                RESEARCH_HBA1C_LOINC,
                RESEARCH_HBA1C_THRESHOLD,
            ],
        ).fetchone()[0]
    )

    gated_final = apply_privacy_gate(final_count)
    qid, _ = _log_query(
        con,
        "benchmark_research_question",
        {
            "diagnosis_code": RESEARCH_DIABETES_SNOMED,
            "generic_drug": RESEARCH_METFORMIN_GENERIC,
            "min_age_at_drug": RESEARCH_MIN_AGE,
            "lab_code": RESEARCH_HBA1C_LOINC,
            "lab_operator": ">",
            "lab_threshold": RESEARCH_HBA1C_THRESHOLD,
            "lab_after_drug": True,
        },
        gated_final,
    )

    return {
        "query_id": qid,
        "question": (
            "How many patients aged 18 or over when they started metformin, with type 2 "
            "diabetes, had at least one HbA1c above 5.7% after their first metformin date?"
        ),
        "criteria": {
            "diagnosis": f"Type 2 Diabetes (SNOMED {RESEARCH_DIABETES_SNOMED})",
            "drug": f"{RESEARCH_METFORMIN_GENERIC} (earliest START calendar date)",
            "age_rule": f"Age >= {RESEARCH_MIN_AGE} on first metformin START date",
            "lab_rule": f"HbA1c (LOINC {RESEARCH_HBA1C_LOINC}, %) > {RESEARCH_HBA1C_THRESHOLD} on a strictly later calendar day",
        },
        "answer": gated_final,
        "cohort_funnel": [
            {"step": "Total de-identified patients", **apply_privacy_gate(total_patients)},
            {"step": "Diagnosed with Type 2 Diabetes (SNOMED 44054006)", **apply_privacy_gate(t2d_count)},
            {"step": "Also prescribed Metformin", **apply_privacy_gate(t2d_met_count)},
            {"step": "Aged 18+ on first Metformin START date", **apply_privacy_gate(t2d_met_adult_count)},
            {"step": "At least one HbA1c > 5.7% on a later day", **gated_final},
        ],
    }


def query_cohort(con: duckdb.DuckDBPyConnection, req: CohortQueryRequest) -> dict[str, Any]:
    """Execute a safe, parameterized researcher cohort count query."""
    ctes: list[str] = []
    joins: list[str] = []
    wheres: list[str] = []
    params: list[Any] = []
    active_filters: dict[str, Any] = {}

    # Patient-level demographics
    if req.gender:
        wheres.append("UPPER(p.gender) = UPPER(?)")
        params.append(req.gender.strip())
        active_filters["gender"] = req.gender.strip().upper()

    if req.race:
        wheres.append("LOWER(p.race) = LOWER(?)")
        params.append(req.race.strip())
        active_filters["race"] = req.race.strip().lower()

    if req.state:
        wheres.append("LOWER(p.state) = LOWER(?)")
        params.append(req.state.strip())
        active_filters["state"] = req.state.strip()

    # Diagnosis filter
    if req.diagnosis_code or req.diagnosis_contains:
        cond_clauses = []
        if req.diagnosis_code:
            cond_clauses.append("code = ?")
            params.append(req.diagnosis_code.strip())
            active_filters["diagnosis_code"] = req.diagnosis_code.strip()
        if req.diagnosis_contains:
            cond_clauses.append("LOWER(description) LIKE LOWER(?)")
            params.append(f"%{req.diagnosis_contains.strip()}%")
            active_filters["diagnosis_contains"] = req.diagnosis_contains.strip()
        ctes.append(
            f"matched_cond AS (SELECT DISTINCT patient_id FROM clean_conditions WHERE {' AND '.join(cond_clauses)})"
        )
        joins.append("INNER JOIN matched_cond mc ON p.patient_id = mc.patient_id")

    # Drug filter (tracks earliest start_date for age & temporal lab checks)
    has_drug = bool(req.generic_drug and req.generic_drug.strip())
    if has_drug:
        drug_val = req.generic_drug.strip().lower()
        active_filters["generic_drug"] = drug_val
        ctes.append(
            """
            matched_drug AS (
                SELECT patient_id, MIN(start_date) AS first_drug_date
                FROM clean_medications
                WHERE generic_name = ?
                GROUP BY patient_id
            )
            """
        )
        params.append(drug_val)
        joins.append("INNER JOIN matched_drug md ON p.patient_id = md.patient_id")

        if req.min_age_at_drug is not None:
            wheres.append(
                f"md.first_drug_date >= (p.birth_date + INTERVAL '{int(req.min_age_at_drug)} years')::DATE"
            )
            active_filters["min_age_at_drug"] = int(req.min_age_at_drug)
    elif req.min_age_at_drug is not None:
        wheres.append(
            f"COALESCE(p.death_date, CURRENT_DATE) >= (p.birth_date + INTERVAL '{int(req.min_age_at_drug)} years')::DATE"
        )
        active_filters["min_age_at_drug"] = int(req.min_age_at_drug)

    # Lab value filter (optionally strictly after first drug start date)
    if req.lab_code and req.lab_code.strip():
        lab_code_val = req.lab_code.strip()
        op_sql = _ALLOWED_OPERATORS[req.lab_operator]
        active_filters["lab_code"] = lab_code_val

        lab_clauses = ["o.code = ?"]
        lab_params: list[Any] = [lab_code_val]
        if req.lab_threshold is not None:
            lab_clauses.append(f"o.numeric_value {op_sql} ?")
            lab_params.append(float(req.lab_threshold))
            active_filters["lab_operator"] = req.lab_operator
            active_filters["lab_threshold"] = float(req.lab_threshold)

        if req.lab_after_drug and has_drug:
            active_filters["lab_after_drug"] = True
            ctes.append(
                f"""
                matched_lab AS (
                    SELECT DISTINCT o.patient_id
                    FROM clean_observations o
                    INNER JOIN matched_drug md ON o.patient_id = md.patient_id
                    WHERE {' AND '.join(lab_clauses)}
                      AND o.obs_date > md.first_drug_date
                )
                """
            )
        else:
            ctes.append(
                f"""
                matched_lab AS (
                    SELECT DISTINCT o.patient_id
                    FROM clean_observations o
                    WHERE {' AND '.join(lab_clauses)}
                )
                """
            )
        params.extend(lab_params)
        joins.append("INNER JOIN matched_lab ml ON p.patient_id = ml.patient_id")

    cte_sql = f"WITH {', '.join(ctes)} " if ctes else ""
    join_sql = " ".join(joins)
    where_sql = f"WHERE {' AND '.join(wheres)}" if wheres else ""
    final_sql = f"{cte_sql}SELECT COUNT(DISTINCT p.patient_id) FROM clean_patients p {join_sql} {where_sql}"

    raw_count = int(con.execute(final_sql, params).fetchone()[0])
    gated = apply_privacy_gate(raw_count)
    qid, warning = _log_query(con, "custom_cohort", active_filters, gated)

    return {
        "query_id": qid,
        "filters": active_filters,
        "result": gated,
        "privacy_warning": warning,
    }


def get_safe_catalog(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Return safe dropdown options (ONLY codes/drugs with >= MIN_COHORT_COUNT patients!).

    Preventing rare codes (< 10 patients) from even appearing in UI dropdowns
    eliminates metadata side-channel leaks.
    """
    conditions = con.execute(
        """
        SELECT code, ANY_VALUE(description) AS description, COUNT(DISTINCT patient_id) AS n
        FROM clean_conditions
        GROUP BY code
        HAVING COUNT(DISTINCT patient_id) >= ?
        ORDER BY n DESC
        LIMIT 150
        """,
        [MIN_COHORT_COUNT],
    ).fetchall()

    drugs = con.execute(
        """
        SELECT generic_name, COUNT(DISTINCT patient_id) AS n
        FROM clean_medications
        WHERE generic_name IS NOT NULL AND generic_name <> ''
        GROUP BY generic_name
        HAVING COUNT(DISTINCT patient_id) >= ?
        ORDER BY n DESC
        LIMIT 150
        """,
        [MIN_COHORT_COUNT],
    ).fetchall()

    labs = con.execute(
        """
        SELECT code, ANY_VALUE(description) AS description, ANY_VALUE(unit) AS unit,
               COUNT(DISTINCT patient_id) AS n
        FROM clean_observations
        WHERE value_type = 'numeric' AND numeric_value IS NOT NULL
        GROUP BY code
        HAVING COUNT(DISTINCT patient_id) >= ?
        ORDER BY n DESC
        LIMIT 150
        """,
        [MIN_COHORT_COUNT],
    ).fetchall()

    genders = [
        r[0]
        for r in con.execute(
            """
            SELECT gender FROM clean_patients
            WHERE gender IS NOT NULL
            GROUP BY gender HAVING COUNT(*) >= ?
            ORDER BY gender
            """,
            [MIN_COHORT_COUNT],
        ).fetchall()
    ]

    races = [
        r[0]
        for r in con.execute(
            """
            SELECT race FROM clean_patients
            WHERE race IS NOT NULL
            GROUP BY race HAVING COUNT(*) >= ?
            ORDER BY COUNT(*) DESC
            """,
            [MIN_COHORT_COUNT],
        ).fetchall()
    ]

    return {
        "conditions": [{"code": r[0], "description": r[1]} for r in conditions],
        "drugs": [{"generic_name": r[0]} for r in drugs],
        "labs": [{"code": r[0], "description": r[1], "unit": r[2]} for r in labs],
        "genders": genders,
        "races": races,
    }
