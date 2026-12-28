"""Pipeline orchestrator: runs Stages 1 -> 2 -> 3 into one clean DuckDB store."""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import duckdb

from .config import DATE_SHIFT_MAX_DAYS, DEFAULT_PRIVACY_SALT
from .ingest import run_ingestion
from .normalize import run_normalization
from .privacy import run_privacy
from .query import answer_research_question, ensure_query_audit_table


def build_clinical_store(
    data_dir: Path,
    db_path: Path | None = None,
    enable_date_shift: bool = True,
    date_shift_max_days: int = DATE_SHIFT_MAX_DAYS,
    salt: str = DEFAULT_PRIVACY_SALT,
) -> tuple[duckdb.DuckDBPyConnection, dict[str, Any]]:
    """Run the complete end-to-end clinical pipeline on any folder with the 4 CSVs.

    Returns (open DuckDB connection, complete summary dict).
    If db_path is provided, recreates a fresh clean DuckDB file at that path.
    """
    t0 = time.perf_counter()

    if db_path is not None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        if db_path.exists():
            db_path.unlink()
        wal = db_path.with_suffix(db_path.suffix + ".wal")
        if wal.exists():
            wal.unlink()
        con = duckdb.connect(str(db_path))
    else:
        con = duckdb.connect(":memory:")

    t_ing0 = time.perf_counter()
    ingestion_summary = run_ingestion(con, data_dir)
    t_ing1 = time.perf_counter()

    normalization_summary = run_normalization(con)
    t_norm1 = time.perf_counter()

    privacy_summary = run_privacy(
        con,
        salt=salt,
        enable_date_shift=enable_date_shift,
        date_shift_max_days=date_shift_max_days,
    )
    t_priv1 = time.perf_counter()

    ensure_query_audit_table(con)

    # Rejection breakdown summary (aggregated from rejected_rows)
    rejection_breakdown = [
        {
            "stage": row[0],
            "source_table": row[1],
            "reason_code": row[2],
            "count": int(row[3]),
        }
        for row in con.execute(
            """
            SELECT stage, source_table, reason_code, COUNT(*) AS n
            FROM rejected_rows
            GROUP BY stage, source_table, reason_code
            ORDER BY n DESC, stage, source_table
            """
        ).fetchall()
    ]

    clean_counts = {
        tbl: int(con.execute(f"SELECT COUNT(*) FROM clean_{tbl}").fetchone()[0])
        for tbl in ("patients", "conditions", "medications", "observations")
    }

    summary: dict[str, Any] = {
        "built_at": datetime.now(timezone.utc).isoformat(),
        "timings_seconds": {
            "ingestion": round(t_ing1 - t_ing0, 2),
            "normalization": round(t_norm1 - t_ing1, 2),
            "privacy": round(t_priv1 - t_norm1, 2),
            "total": round(time.perf_counter() - t0, 2),
        },
        "ingestion": ingestion_summary,
        "normalization": normalization_summary,
        "privacy": privacy_summary,
        "clean_counts": clean_counts,
        "total_clean_rows": sum(clean_counts.values()),
        "rejection_breakdown": rejection_breakdown,
        "total_rejections_all_stages": sum(r["count"] for r in rejection_breakdown),
    }

    # Persist top-level build summary so FastAPI can read it even on restart
    con.execute("DROP TABLE IF EXISTS pipeline_audit")
    con.execute("CREATE TABLE pipeline_audit (summary_json VARCHAR NOT NULL)")
    con.execute("INSERT INTO pipeline_audit VALUES (?)", [json.dumps(summary)])

    # Also compute benchmark research question right away (logged in query_audit_log)
    summary["research_question"] = answer_research_question(con)
    return con, summary


def get_full_audit_report(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Read persisted pipeline audit, rejection samples, and live query audit log."""
    row = con.execute("SELECT summary_json FROM pipeline_audit LIMIT 1").fetchone()
    if not row:
        raise RuntimeError("Pipeline audit metadata not found in database.")
    summary: dict[str, Any] = json.loads(row[0])

    # Include a balanced sample (up to 15 per rejection reason) from the PII-free ledger
    sample_rejections = [
        {
            "stage": r[0],
            "source_table": r[1],
            "source_row_num": int(r[2]),
            "reason_code": r[3],
            "reason_detail": r[4],
        }
        for r in con.execute(
            """
            WITH ranked AS (
                SELECT
                    stage, source_table, source_row_num, reason_code, reason_detail,
                    ROW_NUMBER() OVER (
                        PARTITION BY stage, source_table, reason_code
                        ORDER BY source_row_num
                    ) AS rn
                FROM rejected_rows
            )
            SELECT stage, source_table, source_row_num, reason_code, reason_detail
            FROM ranked
            WHERE rn <= 15
            ORDER BY stage, source_table, reason_code, source_row_num
            LIMIT 60
            """
        ).fetchall()
    ]

    ensure_query_audit_table(con)
    recent_queries = [
        {
            "query_id": r[0],
            "queried_at": r[1],
            "query_type": r[2],
            "filters": json.loads(r[3]),
            "suppressed": bool(r[4]),
            "disclosed_count": r[5],
            "differencing_warning": r[6],
        }
        for r in con.execute(
            """
            SELECT query_id, queried_at, query_type, filters_json,
                   suppressed, disclosed_count, differencing_warning
            FROM query_audit_log
            ORDER BY queried_at DESC
            LIMIT 25
            """
        ).fetchall()
    ]

    return {
        **summary,
        "sample_rejections": sample_rejections,
        "recent_queries": recent_queries,
    }
