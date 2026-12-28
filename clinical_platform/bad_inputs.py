"""Adversarial 'Break My Pipeline' Test Harness (PDF Requirement).

Constructs a self-contained synthetic 4-CSV test dataset (15 valid baseline
patients + 4 deliberate bad inputs) and runs the real pipeline + Query API
against it to prove how the platform handles each failure mode:

  1. Wrong lab unit: HbA1c in 'kg' (rejected as INVALID_LAB_UNIT) + Globulin
     in 'g/dL' (accurately converted x10 to 'g/L').
  2. Impossible dates: Future birthdate '2099-05-01', inverted medication
     STOP < START, and an observation dated before patient BIRTHDATE.
  3. Unknown / orphan patient: Records referencing a non-existent PATIENT UUID.
  4. Single-patient re-identification query: A targeted query matching only
     1 patient (rare SNOMED 427089005) -> refused by the k=10 privacy gate.
"""
from __future__ import annotations

import csv
import tempfile
from pathlib import Path
from typing import Any

from .pipeline import build_clinical_store
from .query import CohortQueryRequest, query_cohort


def _write_csv(path: Path, headers: list[str], rows: list[list[str]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(headers)
        writer.writerows(rows)


def _generate_adversarial_dataset(target_dir: Path) -> None:
    """Create 15 clean synthetic patients + 4 targeted adversarial bad inputs."""
    patient_headers = [
        "Id", "BIRTHDATE", "DEATHDATE", "SSN", "DRIVERS", "PASSPORT",
        "PREFIX", "FIRST", "LAST", "SUFFIX", "MAIDEN", "MARITAL",
        "RACE", "ETHNICITY", "GENDER", "BIRTHPLACE", "ADDRESS",
        "CITY", "STATE", "COUNTY", "ZIP", "LAT", "LON",
        "HEALTHCARE_EXPENSES", "HEALTHCARE_COVERAGE",
    ]
    condition_headers = ["START", "STOP", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION"]
    medication_headers = [
        "START", "STOP", "PATIENT", "PAYER", "ENCOUNTER", "CODE", "DESCRIPTION",
        "BASE_COST", "PAYER_COVERAGE", "DISPENSES", "TOTALCOST", "REASONCODE", "REASONDESCRIPTION",
    ]
    observation_headers = ["DATE", "PATIENT", "ENCOUNTER", "CODE", "DESCRIPTION", "VALUE", "UNITS", "TYPE"]

    patients: list[list[str]] = []
    conditions: list[list[str]] = []
    medications: list[list[str]] = []
    observations: list[list[str]] = []

    # 15 valid baseline adult patients with T2D + Metformin + HbA1c > 5.7%
    for i in range(1, 16):
        pid = f"00000000-0000-4000-8000-{i:012d}"
        eid = f"11111111-1111-4111-8111-{i:012d}"
        pay = "22222222-2222-4222-8222-000000000001"
        patients.append([
            pid, "1975-06-15", "", f"999-00-{i:04d}", f"S999{i:05d}", f"X{i:08d}X",
            "Mr.", f"TestFirst{i}", f"TestLast{i}", "", "", "M",
            "white", "nonhispanic", "M" if i % 2 else "F", "Boston MA US",
            f"{i} Main Street", "Boston", "Massachusetts", "Suffolk", "02115",
            "42.3601", "-71.0589", "1000.00", "500.00",
        ])
        conditions.append(["2015-01-10", "", pid, eid, "44054006", "Diabetes"])
        medications.append([
            "2016-03-01T08:00:00Z", "2017-03-01T08:00:00Z", pid, pay, eid,
            "860975", "24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet",
            "10.00", "5.00", "12", "120.00", "44054006", "Diabetes",
        ])
        observations.append([
            "2016-09-15T10:30:00Z", pid, eid, "4548-4",
            "Hemoglobin A1c/Hemoglobin.total in Blood", "6.8", "%", "numeric",
        ])

    # ------------------------------------------------------------------
    # BAD INPUT #1: Wrong Lab Unit (HbA1c in 'kg' -> reject) +
    #               Convertible Lab Unit (Globulin 3.2 g/dL -> 32.0 g/L)
    # ------------------------------------------------------------------
    valid_pid = "00000000-0000-4000-8000-000000000001"
    valid_eid = "11111111-1111-4111-8111-000000000001"
    valid_pay = "22222222-2222-4222-8222-000000000001"
    observations.append([
        "2017-01-20T09:00:00Z", valid_pid, valid_eid, "4548-4",
        "Hemoglobin A1c/Hemoglobin.total in Blood", "7.4", "kg", "numeric",
    ])
    observations.append([
        "2017-01-20T09:05:00Z", valid_pid, valid_eid, "10834-0",
        "Globulin", "3.2", "g/dL", "numeric",
    ])

    # ------------------------------------------------------------------
    # BAD INPUT #2: Impossible Dates (3 variants!)
    #   2a. Patient born in the future (2099-05-01)
    #   2b. Medication STOP precedes START
    #   2c. Observation recorded BEFORE patient BIRTHDATE (1950 < 1975)
    # ------------------------------------------------------------------
    future_pid = "99999999-9999-4999-8999-000000000099"
    patients.append([
        future_pid, "2099-05-01", "", "999-99-9999", "", "",
        "Ms.", "Future", "Patient", "", "", "S",
        "white", "nonhispanic", "F", "Mars", "99 Future Rd",
        "Boston", "Massachusetts", "Suffolk", "02115", "42.36", "-71.05", "0", "0",
    ])
    medications.append([
        "2020-05-10T08:00:00Z", "2020-05-01T08:00:00Z", valid_pid, valid_pay, valid_eid,
        "855332", "Warfarin Sodium 5 MG Oral Tablet",
        "5.00", "2.00", "1", "5.00", "", "",
    ])
    observations.append([
        "1950-01-01T00:00:00Z", valid_pid, valid_eid, "4548-4",
        "Hemoglobin A1c/Hemoglobin.total in Blood", "6.2", "%", "numeric",
    ])

    # ------------------------------------------------------------------
    # BAD INPUT #3: Unknown / Orphan Patient UUID across 3 tables
    # ------------------------------------------------------------------
    ghost_pid = "deadbeef-dead-4eef-8eef-000000000404"
    ghost_eid = "deadbeef-1111-4111-8111-000000000404"
    conditions.append(["2018-04-01", "", ghost_pid, ghost_eid, "44054006", "Diabetes"])
    medications.append([
        "2018-04-01T10:00:00Z", "", ghost_pid, valid_pay, ghost_eid,
        "860975", "24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet",
        "10.00", "5.00", "1", "10.00", "", "",
    ])
    observations.append([
        "2018-06-01T10:00:00Z", ghost_pid, ghost_eid, "4548-4",
        "Hemoglobin A1c/Hemoglobin.total in Blood", "8.1", "%", "numeric",
    ])

    # ------------------------------------------------------------------
    # BAD INPUT #4 Setup: Rare diagnosis affecting ONLY 1 patient
    # (Used to test singling-out query -> MUST be refused by k=10 gate!)
    # ------------------------------------------------------------------
    conditions.append([
        "2019-02-01", "", valid_pid, valid_eid, "427089005", "Diabetes from Cystic Fibrosis"
    ])

    _write_csv(target_dir / "patients.csv", patient_headers, patients)
    _write_csv(target_dir / "conditions.csv", condition_headers, conditions)
    _write_csv(target_dir / "medications.csv", medication_headers, medications)
    _write_csv(target_dir / "observations.csv", observation_headers, observations)


def run_bad_input_suite() -> dict[str, Any]:
    """Execute all 4 adversarial 'Break My Pipeline' tests and return structured proof."""
    with tempfile.TemporaryDirectory(prefix="dumroo_bad_inputs_") as tmp:
        tmp_dir = Path(tmp)
        _generate_adversarial_dataset(tmp_dir)
        con, summary = build_clinical_store(tmp_dir, db_path=None, enable_date_shift=True)

        # Fetch all logged rejections
        rej_rows = con.execute(
            """
            SELECT stage, source_table, source_row_num, reason_code, reason_detail
            FROM rejected_rows
            ORDER BY stage, source_table, source_row_num
            """
        ).fetchall()

        def _find_rejections(code: str) -> list[dict[str, Any]]:
            return [
                {
                    "stage": r[0],
                    "source_table": r[1],
                    "source_row_num": int(r[2]),
                    "reason_code": r[3],
                    "reason_detail": r[4],
                }
                for r in rej_rows
                if r[3] == code
            ]

        # Test 1: Wrong Lab Unit + Convertible Lab Unit
        bad_unit_rejs = _find_rejections("INVALID_LAB_UNIT")
        globulin_converted = con.execute(
            "SELECT numeric_value, unit FROM clean_observations WHERE code = '10834-0'"
        ).fetchone()
        test1_passed = (
            len(bad_unit_rejs) == 1
            and globulin_converted is not None
            and abs(float(globulin_converted[0]) - 32.0) < 1e-6
            and globulin_converted[1] == "g/L"
        )

        # Test 2: Impossible Dates (future birth, STOP < START, event before birth)
        imp_date_rejs = _find_rejections("IMPOSSIBLE_DATE")
        prebirth_rejs = _find_rejections("EVENT_BEFORE_BIRTH")
        test2_passed = len(imp_date_rejs) == 2 and len(prebirth_rejs) == 1

        # Test 3: Unknown / Orphan Patient across 3 tables
        orphan_rejs = _find_rejections("ORPHAN_PATIENT")
        test3_passed = len(orphan_rejs) == 3

        # Test 4: Single-Patient Re-identification Query (rare SNOMED 427089005, n=1)
        attack_resp = query_cohort(
            con, CohortQueryRequest(diagnosis_code="427089005")
        )
        test4_passed = (
            attack_resp["result"]["suppressed"] is True
            and attack_resp["result"]["patient_count"] is None
        )

        # Also verify the 15 valid baseline patients still yielded exact count = 15
        baseline_count = summary["research_question"]["answer"]["patient_count"]
        leak_passed = summary["privacy"]["phi_leak_scan"]["passed"]
        con.close()

    tests = [
        {
            "id": "bad_input_1_wrong_unit",
            "title": "Wrong Lab Unit & Unit Conversion",
            "attack_description": (
                "Injected an HbA1c (LOINC 4548-4) row with impossible unit 'kg', plus a "
                "Globulin (10834-0) row in 'g/dL' (value 3.2)."
            ),
            "expected_behavior": (
                "Reject and log HbA1c 'kg' row as INVALID_LAB_UNIT; mathematically convert "
                "Globulin 3.2 g/dL -> 32.0 g/L."
            ),
            "observed_outcome": (
                f"Rejected {len(bad_unit_rejs)} impossible-unit row(s); "
                f"converted Globulin to {globulin_converted[0]} {globulin_converted[1]}."
                if globulin_converted
                else "Conversion missing."
            ),
            "evidence": bad_unit_rejs,
            "passed": test1_passed,
        },
        {
            "id": "bad_input_2_impossible_dates",
            "title": "Impossible & Inverted Dates",
            "attack_description": (
                "Injected 3 broken dates: patient born in 2099-05-01, medication STOP before START, "
                "and an observation recorded in 1950 before the patient's 1975 birth date."
            ),
            "expected_behavior": (
                "Reject and log all 3 rows as IMPOSSIBLE_DATE / EVENT_BEFORE_BIRTH with zero silent drops."
            ),
            "observed_outcome": (
                f"Rejected {len(imp_date_rejs)} IMPOSSIBLE_DATE row(s) and "
                f"{len(prebirth_rejs)} EVENT_BEFORE_BIRTH row(s)."
            ),
            "evidence": imp_date_rejs + prebirth_rejs,
            "passed": test2_passed,
        },
        {
            "id": "bad_input_3_orphan_patient",
            "title": "Unknown / Orphan Patient Records",
            "attack_description": (
                "Injected condition, medication, and observation rows pointing to a non-existent "
                "PATIENT UUID not present in patients.csv."
            ),
            "expected_behavior": (
                "Reject all 3 orphan records during referential integrity check and log as ORPHAN_PATIENT."
            ),
            "observed_outcome": f"Rejected {len(orphan_rejs)} orphan record(s) across 3 tables.",
            "evidence": orphan_rejs,
            "passed": test3_passed,
        },
        {
            "id": "bad_input_4_single_patient_query",
            "title": "Single-Patient Re-identification Query",
            "attack_description": (
                "Sent a targeted Query API request for a rare diagnosis (SNOMED 427089005) "
                "matching exactly 1 patient."
            ),
            "expected_behavior": (
                "Refuse disclosure via k=10 privacy gate (suppressed=true, patient_count=null, zero PII)."
            ),
            "observed_outcome": (
                f"API returned suppressed={attack_resp['result']['suppressed']}, "
                f"patient_count={attack_resp['result']['patient_count']}, "
                f"display='{attack_resp['result']['display']}'."
            ),
            "evidence": [attack_resp["result"]],
            "passed": test4_passed,
        },
    ]

    return {
        "all_passed": all(t["passed"] for t in tests) and baseline_count == 15 and leak_passed,
        "baseline_valid_cohort_preserved": baseline_count == 15,
        "phi_leak_scan_passed": leak_passed,
        "tests": tests,
    }
