"""Stage 1: Ingestion & Validation.

Loads all four clinical CSV files from any --data-dir into a single DuckDB store.
Every invalid row is recorded in the `rejected_rows` ledger with its stage,
source table, original row number, and exact reason code — never silently dropped.

Privacy note: `rejected_rows` deliberately stores row numbers and reason codes
(never raw names, SSNs, or addresses) so the audit log itself cannot leak PHI.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb

from .config import MAX_VALID_YEAR, MIN_VALID_YEAR, REQUIRED_FILES


# Regex validating ISO calendar date prefix: YYYY-MM-DD (optionally followed by T...)
_ISO_DATE_PREFIX_RE = r"^\d{4}-\d{2}-\d{2}($|T)"


def _valid_date_expr(col: str) -> str:
    """DuckDB SQL expression: parses YYYY-MM-DD calendar date within sane bounds, else NULL."""
    return (
        f"CASE WHEN regexp_matches(TRIM({col}), '{_ISO_DATE_PREFIX_RE}') "
        f"AND TRY_CAST(LEFT(TRIM({col}), 10) AS DATE) IS NOT NULL "
        f"AND EXTRACT(YEAR FROM TRY_CAST(LEFT(TRIM({col}), 10) AS DATE)) BETWEEN {MIN_VALID_YEAR} AND {MAX_VALID_YEAR} "
        f"THEN TRY_CAST(LEFT(TRIM({col}), 10) AS DATE) ELSE NULL END"
    )


def _blank_expr(col: str) -> str:
    return f"({col} IS NULL OR TRIM({col}) = '')"


def validate_data_dir(data_dir: Path) -> dict[str, Path]:
    """Verify the input folder contains all 4 required CSVs with expected headers."""
    if not data_dir.exists() or not data_dir.is_dir():
        raise FileNotFoundError(f"Data directory not found: {data_dir}")

    paths: dict[str, Path] = {}
    for table_name, required_cols in REQUIRED_FILES.items():
        csv_path = data_dir / f"{table_name}.csv"
        if not csv_path.exists():
            raise FileNotFoundError(f"Required file missing: {csv_path}")

        # Quick header check without reading the whole file
        with csv_path.open("r", encoding="utf-8-sig") as fh:
            header_line = fh.readline().strip()
        header_cols = [c.strip().strip('"') for c in header_line.split(",")]
        missing = [c for c in required_cols if c not in header_cols]
        if missing:
            raise ValueError(
                f"{csv_path.name} is missing required columns: {missing}"
            )
        paths[table_name] = csv_path

    return paths


def run_ingestion(con: duckdb.DuckDBPyConnection, data_dir: Path) -> dict[str, Any]:
    """Execute Stage 1 ingestion across all 4 CSVs and return an audit summary."""
    paths = validate_data_dir(data_dir)

    # Create central rejection ledger used by Stage 1 (ingestion) and Stage 2 (normalization)
    con.execute("DROP TABLE IF EXISTS rejected_rows")
    con.execute(
        """
        CREATE TABLE rejected_rows (
            stage VARCHAR NOT NULL,
            source_table VARCHAR NOT NULL,
            source_row_num BIGINT NOT NULL,
            reason_code VARCHAR NOT NULL,
            reason_detail VARCHAR NOT NULL
        )
        """
    )

    # Load all 4 CSVs as VARCHAR first so malformed values never crash ingestion
    # and can instead be caught, validated, and logged in rejected_rows.
    raw_counts: dict[str, int] = {}
    for table_name, csv_path in paths.items():
        posix_path = csv_path.resolve().as_posix()
        con.execute(f"DROP TABLE IF EXISTS raw_{table_name}")
        con.execute(
            f"""
            CREATE TABLE raw_{table_name} AS
            SELECT
                ROW_NUMBER() OVER () AS source_row_num,
                *
            FROM read_csv('{posix_path}', all_varchar=true, header=true, ignore_errors=false)
            """
        )
        raw_counts[table_name] = int(
            con.execute(f"SELECT COUNT(*) FROM raw_{table_name}").fetchone()[0]
        )

    # ------------------------------------------------------------------
    # Validate raw_patients -> staged_patients
    # ------------------------------------------------------------------
    birth_dt = _valid_date_expr("BIRTHDATE")
    death_dt = _valid_date_expr("DEATHDATE")
    con.execute("DROP TABLE IF EXISTS _patients_checked")
    con.execute(
        f"""
        CREATE TEMP TABLE _patients_checked AS
        SELECT
            *,
            {birth_dt} AS parsed_birthdate,
            CASE WHEN {_blank_expr('DEATHDATE')} THEN NULL ELSE {death_dt} END AS parsed_deathdate,
            CASE
                WHEN {_blank_expr('Id')} THEN 'MISSING_PRIMARY_KEY'
                WHEN {_blank_expr('BIRTHDATE')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {birth_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('DEATHDATE')} AND {death_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('DEATHDATE')} AND {death_dt} < {birth_dt} THEN 'IMPOSSIBLE_DATE'
                ELSE NULL
            END AS reject_reason,
            CASE
                WHEN {_blank_expr('Id')} THEN 'Blank patient Id'
                WHEN {_blank_expr('BIRTHDATE')} THEN 'Blank BIRTHDATE'
                WHEN {birth_dt} IS NULL THEN 'Unparseable or out-of-range BIRTHDATE: ' || COALESCE(BIRTHDATE, 'NULL')
                WHEN NOT {_blank_expr('DEATHDATE')} AND {death_dt} IS NULL THEN 'Unparseable or out-of-range DEATHDATE: ' || COALESCE(DEATHDATE, 'NULL')
                WHEN NOT {_blank_expr('DEATHDATE')} AND {death_dt} < {birth_dt} THEN 'DEATHDATE precedes BIRTHDATE'
                ELSE NULL
            END AS reject_detail
        FROM raw_patients
        """
    )
    con.execute(
        """
        INSERT INTO rejected_rows
        SELECT 'ingestion', 'patients', source_row_num, reject_reason, reject_detail
        FROM _patients_checked
        WHERE reject_reason IS NOT NULL
        """
    )
    con.execute("DROP TABLE IF EXISTS staged_patients")
    con.execute(
        """
        CREATE TABLE staged_patients AS
        SELECT * EXCLUDE (reject_reason, reject_detail)
        FROM _patients_checked
        WHERE reject_reason IS NULL
        """
    )

    # ------------------------------------------------------------------
    # Validate raw_conditions -> staged_conditions
    # ------------------------------------------------------------------
    start_dt = _valid_date_expr("START")
    stop_dt = _valid_date_expr("STOP")
    con.execute("DROP TABLE IF EXISTS _conditions_checked")
    con.execute(
        f"""
        CREATE TEMP TABLE _conditions_checked AS
        SELECT
            *,
            {start_dt} AS parsed_start,
            CASE WHEN {_blank_expr('STOP')} THEN NULL ELSE {stop_dt} END AS parsed_stop,
            CASE
                WHEN {_blank_expr('PATIENT')} OR {_blank_expr('CODE')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {_blank_expr('START')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {start_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} < {start_dt} THEN 'IMPOSSIBLE_DATE'
                ELSE NULL
            END AS reject_reason,
            CASE
                WHEN {_blank_expr('PATIENT')} THEN 'Blank PATIENT reference'
                WHEN {_blank_expr('CODE')} THEN 'Blank SNOMED CODE'
                WHEN {_blank_expr('START')} THEN 'Blank condition START date'
                WHEN {start_dt} IS NULL THEN 'Unparseable or out-of-range START: ' || COALESCE(START, 'NULL')
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} IS NULL THEN 'Unparseable or out-of-range STOP: ' || COALESCE(STOP, 'NULL')
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} < {start_dt} THEN 'Condition STOP precedes START'
                ELSE NULL
            END AS reject_detail
        FROM raw_conditions
        """
    )
    con.execute(
        """
        INSERT INTO rejected_rows
        SELECT 'ingestion', 'conditions', source_row_num, reject_reason, reject_detail
        FROM _conditions_checked
        WHERE reject_reason IS NOT NULL
        """
    )
    con.execute("DROP TABLE IF EXISTS staged_conditions")
    con.execute(
        """
        CREATE TABLE staged_conditions AS
        SELECT * EXCLUDE (reject_reason, reject_detail)
        FROM _conditions_checked
        WHERE reject_reason IS NULL
        """
    )

    # ------------------------------------------------------------------
    # Validate raw_medications -> staged_medications
    # ------------------------------------------------------------------
    con.execute("DROP TABLE IF EXISTS _medications_checked")
    con.execute(
        f"""
        CREATE TEMP TABLE _medications_checked AS
        SELECT
            *,
            {start_dt} AS parsed_start,
            CASE WHEN {_blank_expr('STOP')} THEN NULL ELSE {stop_dt} END AS parsed_stop,
            CASE
                WHEN {_blank_expr('PATIENT')} OR {_blank_expr('CODE')} OR {_blank_expr('DESCRIPTION')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {_blank_expr('START')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {start_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} < {start_dt} THEN 'IMPOSSIBLE_DATE'
                ELSE NULL
            END AS reject_reason,
            CASE
                WHEN {_blank_expr('PATIENT')} THEN 'Blank PATIENT reference'
                WHEN {_blank_expr('CODE')} THEN 'Blank RxNorm CODE'
                WHEN {_blank_expr('DESCRIPTION')} THEN 'Blank medication DESCRIPTION'
                WHEN {_blank_expr('START')} THEN 'Blank medication START date'
                WHEN {start_dt} IS NULL THEN 'Unparseable or out-of-range START: ' || COALESCE(START, 'NULL')
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} IS NULL THEN 'Unparseable or out-of-range STOP: ' || COALESCE(STOP, 'NULL')
                WHEN NOT {_blank_expr('STOP')} AND {stop_dt} < {start_dt} THEN 'Medication STOP precedes START'
                ELSE NULL
            END AS reject_detail
        FROM raw_medications
        """
    )
    con.execute(
        """
        INSERT INTO rejected_rows
        SELECT 'ingestion', 'medications', source_row_num, reject_reason, reject_detail
        FROM _medications_checked
        WHERE reject_reason IS NOT NULL
        """
    )
    con.execute("DROP TABLE IF EXISTS staged_medications")
    con.execute(
        """
        CREATE TABLE staged_medications AS
        SELECT * EXCLUDE (reject_reason, reject_detail)
        FROM _medications_checked
        WHERE reject_reason IS NULL
        """
    )

    # ------------------------------------------------------------------
    # Validate raw_observations -> staged_observations
    # ------------------------------------------------------------------
    obs_dt = _valid_date_expr("DATE")
    con.execute("DROP TABLE IF EXISTS _observations_checked")
    con.execute(
        f"""
        CREATE TEMP TABLE _observations_checked AS
        SELECT
            *,
            {obs_dt} AS parsed_date,
            CASE
                WHEN LOWER(TRIM(COALESCE(TYPE, ''))) = 'numeric'
                THEN TRY_CAST(TRIM(VALUE) AS DOUBLE)
                ELSE NULL
            END AS numeric_value,
            CASE
                WHEN {_blank_expr('PATIENT')} OR {_blank_expr('CODE')} OR {_blank_expr('VALUE')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {_blank_expr('DATE')} THEN 'MISSING_REQUIRED_FIELD'
                WHEN {obs_dt} IS NULL THEN 'IMPOSSIBLE_DATE'
                WHEN LOWER(TRIM(COALESCE(TYPE, ''))) = 'numeric' AND TRY_CAST(TRIM(VALUE) AS DOUBLE) IS NULL THEN 'NON_NUMERIC_VALUE'
                ELSE NULL
            END AS reject_reason,
            CASE
                WHEN {_blank_expr('PATIENT')} THEN 'Blank PATIENT reference'
                WHEN {_blank_expr('CODE')} THEN 'Blank LOINC CODE'
                WHEN {_blank_expr('VALUE')} THEN 'Blank observation VALUE'
                WHEN {_blank_expr('DATE')} THEN 'Blank observation DATE'
                WHEN {obs_dt} IS NULL THEN 'Unparseable or out-of-range DATE: ' || COALESCE(DATE, 'NULL')
                WHEN LOWER(TRIM(COALESCE(TYPE, ''))) = 'numeric' AND TRY_CAST(TRIM(VALUE) AS DOUBLE) IS NULL
                    THEN 'Non-numeric VALUE for numeric observation: ' || COALESCE(VALUE, 'NULL')
                ELSE NULL
            END AS reject_detail
        FROM raw_observations
        """
    )
    con.execute(
        """
        INSERT INTO rejected_rows
        SELECT 'ingestion', 'observations', source_row_num, reject_reason, reject_detail
        FROM _observations_checked
        WHERE reject_reason IS NOT NULL
        """
    )
    con.execute("DROP TABLE IF EXISTS staged_observations")
    con.execute(
        """
        CREATE TABLE staged_observations AS
        SELECT * EXCLUDE (reject_reason, reject_detail)
        FROM _observations_checked
        WHERE reject_reason IS NULL
        """
    )

    # Summarize Stage 1 counts for audit reporting
    staged_counts = {
        tbl: int(con.execute(f"SELECT COUNT(*) FROM staged_{tbl}").fetchone()[0])
        for tbl in REQUIRED_FILES
    }
    rejected_counts = {
        tbl: raw_counts[tbl] - staged_counts[tbl] for tbl in REQUIRED_FILES
    }

    return {
        "data_dir": str(data_dir.resolve()),
        "raw_counts": raw_counts,
        "staged_counts": staged_counts,
        "rejected_counts": rejected_counts,
        "total_raw_rows": sum(raw_counts.values()),
        "total_staged_rows": sum(staged_counts.values()),
        "total_rejected_rows": sum(rejected_counts.values()),
    }
