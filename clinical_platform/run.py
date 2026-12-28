"""One-command CLI entrypoint for the Mini Clinical Data Platform.

Usage:
    # Run full pipeline on any folder with the 4 CSVs + print answer + run bad-input tests:
    python -m clinical_platform.run --data-dir ./dataset

    # Run pipeline AND launch the FastAPI Query API + React Researcher Dashboard:
    python -m clinical_platform.run --data-dir ./dataset --serve
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import uvicorn

from .api import create_app
from .bad_inputs import run_bad_input_suite
from .config import DATE_SHIFT_MAX_DAYS, DEFAULT_PRIVACY_SALT
from .pipeline import build_clinical_store


def _print_banner(summary: dict, bad_input_results: dict | None) -> None:
    ing = summary["ingestion"]
    priv = summary["privacy"]
    ds = priv["date_shifting"]
    leak = priv["phi_leak_scan"]
    rq = summary["research_question"]

    print("\n" + "=" * 72)
    print("  MINI CLINICAL DATA PLATFORM — PIPELINE RUN REPORT")
    print("=" * 72)
    print(f"Data Folder : {ing['data_dir']}")
    print(f"Total Time  : {summary['timings_seconds']['total']}s "
          f"(ingest={summary['timings_seconds']['ingestion']}s, "
          f"normalize={summary['timings_seconds']['normalization']}s, "
          f"privacy={summary['timings_seconds']['privacy']}s)")

    print("\n[1] INGESTION & CLEAN ROW COUNTS")
    for tbl in ("patients", "conditions", "medications", "observations"):
        print(
            f"  {tbl:13s}: raw={ing['raw_counts'][tbl]:>10,} -> "
            f"clean={summary['clean_counts'][tbl]:>10,}"
        )
    print(f"  Total rejected/removed (logged): {summary['total_rejections_all_stages']:,}")
    for rej in summary["rejection_breakdown"]:
        print(
            f"    - [{rej['stage']}] {rej['source_table']} | "
            f"{rej['reason_code']}: {rej['count']:,}"
        )

    print("\n[2] NORMALIZATION RULES APPLIED")
    for rule in summary["normalization"]["rules"]:
        print(f"  - [{rule['table_name']}] {rule['rule_name']}: {rule['rows_affected']:,} rows")

    print("\n[3] PRIVACY, DATE SHIFTING & PHI LEAK SCAN")
    print(f"  PII columns dropped : {len(priv['pii_columns_dropped'])} (including LAT/LON, ZIP, SSN, names)")
    print(f"  Pseudonymized IDs   : patients={priv['pseudonymized_ids']['patients']:,}, "
          f"encounters={priv['pseudonymized_ids']['encounters']:,}, "
          f"payers={priv['pseudonymized_ids']['payers']:,}")
    print(f"  Date shifting (±{ds['max_days']}d): enabled={ds['enabled']} | "
          f"unshifted={ds['unshifted_research_count']} == shifted={ds['shifted_research_count']} "
          f"-> INVARIANT={ds['invariance_verified']}")
    print(f"  PHI Leak Scan       : {'PASS (0 leaks)' if leak['passed'] else 'FAIL'} "
          f"across {len(leak['tables_scanned'])} tables")

    print("\n[4] BENCHMARK RESEARCH QUESTION ANSWER")
    print(f"  Q: {rq['question']}")
    print(f"  A: {rq['answer']['display']} patients")
    for step in rq["cohort_funnel"]:
        print(f"    * {step['step']}: {step['display']}")

    if bad_input_results is not None:
        print("\n[5] BREAK MY PIPELINE — ADVERSARIAL BAD-INPUT SUITE")
        for t in bad_input_results["tests"]:
            status = "PASS" if t["passed"] else "FAIL"
            print(f"  [{status}] {t['title']} -> {t['observed_outcome']}")
        print(f"  Overall Bad-Input Suite: {'ALL PASSED' if bad_input_results['all_passed'] else 'FAILED'}")

    print("=" * 72 + "\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run the Mini Clinical Data Platform pipeline and optional API/UI server."
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help="Path to folder containing patients.csv, conditions.csv, medications.csv, observations.csv",
    )
    parser.add_argument(
        "--db-path",
        type=Path,
        default=Path("clinical_clean.duckdb"),
        help="Output path for the clean, de-identified DuckDB store (default: clinical_clean.duckdb)",
    )
    parser.add_argument(
        "--no-date-shift",
        action="store_true",
        help="Disable per-patient date shifting (enabled by default for privacy bonus).",
    )
    parser.add_argument(
        "--skip-bad-inputs",
        action="store_true",
        help="Skip running the 4 adversarial bad-input self-tests.",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write the full audit summary JSON.",
    )
    parser.add_argument(
        "--serve",
        action="store_true",
        help="Start the FastAPI Query API + React Dashboard after building the clean store.",
    )
    parser.add_argument(
        "--host",
        type=str,
        default="127.0.0.1",
        help="Host for --serve (default: 127.0.0.1)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8000,
        help="Port for --serve (default: 8000)",
    )
    args = parser.parse_args(argv)

    con, summary = build_clinical_store(
        data_dir=args.data_dir,
        db_path=args.db_path,
        enable_date_shift=not args.no_date_shift,
        date_shift_max_days=DATE_SHIFT_MAX_DAYS,
        salt=DEFAULT_PRIVACY_SALT,
    )
    con.close()

    bad_results = None if args.skip_bad_inputs else run_bad_input_suite()
    _print_banner(summary, bad_results)

    if args.json_out:
        payload = {"summary": summary, "bad_inputs": bad_results}
        args.json_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"Wrote JSON report to {args.json_out}")

    if args.serve:
        print(f"Launching Researcher Dashboard & Query API at http://{args.host}:{args.port}")
        print(f"Interactive OpenAPI docs at http://{args.host}:{args.port}/docs")
        app = create_app(args.db_path)
        uvicorn.run(app, host=args.host, port=args.port)

    return 0


if __name__ == "__main__":
    sys.exit(main())
