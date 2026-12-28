"""End-to-end automated tests for the Mini Clinical Data Platform."""
from __future__ import annotations

import csv
from pathlib import Path

from fastapi.testclient import TestClient

from clinical_platform.api import create_app
from clinical_platform.bad_inputs import _generate_adversarial_dataset, run_bad_input_suite
from clinical_platform.normalize import extract_generic_drug_name
from clinical_platform.pipeline import build_clinical_store
from clinical_platform.privacy import hmac_pseudonym, patient_date_offset
from clinical_platform.query import CohortQueryRequest, answer_research_question, query_cohort


def test_generic_drug_extraction() -> None:
    assert (
        extract_generic_drug_name(
            "24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet"
        )
        == "metformin"
    )
    assert extract_generic_drug_name("amLODIPine 2.5 MG Oral Tablet") == "amlodipine"
    assert extract_generic_drug_name("Amlodipine 5 MG Oral Tablet") == "amlodipine"
    assert extract_generic_drug_name("Warfarin Sodium 5 MG Oral Tablet") == "warfarin"
    assert (
        extract_generic_drug_name("1 ML Epoetin Alfa 4000 UNT/ML Injection [Epogen]")
        == "epoetin alfa"
    )
    assert (
        extract_generic_drug_name("3 ML Amiodarone hydrocholoride 50 MG/ML Prefilled Syringe")
        == "amiodarone"
    )
    assert (
        extract_generic_drug_name(
            "Abuse-Deterrent 12 HR Oxycodone Hydrochloride 15 MG Extended Release Oral Tablet"
        )
        == "oxycodone"
    )


def test_hmac_pseudonym_and_date_offset_determinism() -> None:
    salt = "unit-test-salt"
    id1 = hmac_pseudonym("abc-123", "PAT", salt)
    id2 = hmac_pseudonym("abc-123", "PAT", salt)
    id3 = hmac_pseudonym("abc-123", "PAT", "other-salt")
    assert id1 == id2
    assert id1.startswith("PAT_")
    assert id1 != id3

    off1 = patient_date_offset("abc-123", salt, 180)
    off2 = patient_date_offset("abc-123", salt, 180)
    assert off1 == off2
    assert -180 <= off1 <= 180


def test_full_pipeline_privacy_and_api(tmp_path: Path) -> None:
    data_dir = tmp_path / "mini_data"
    data_dir.mkdir()
    _generate_adversarial_dataset(data_dir)

    db_path = tmp_path / "clean.duckdb"
    con, summary = build_clinical_store(data_dir, db_path=db_path, enable_date_shift=True)

    # 1. Verify raw/staged/norm tables are destroyed (zero PII left in store)
    tables = {r[0] for r in con.execute("SHOW TABLES").fetchall()}
    for forbidden_prefix in ("raw_", "staged_", "norm_"):
        assert not any(t.startswith(forbidden_prefix) for t in tables)

    # 2. Verify date-shift invariance (Bonus #1)
    ds = summary["privacy"]["date_shifting"]
    assert ds["enabled"] is True
    assert ds["invariance_verified"] is True
    assert ds["unshifted_research_count"] == 15
    assert ds["shifted_research_count"] == 15

    # 3. Verify automated PHI leak scan passed (Bonus #2)
    assert summary["privacy"]["phi_leak_scan"]["passed"] is True
    assert summary["privacy"]["phi_leak_scan"]["total_leaks"] == 0

    # 4. Verify benchmark research question
    rq = answer_research_question(con)
    assert rq["answer"]["suppressed"] is False
    assert rq["answer"]["patient_count"] == 15

    # 5. Verify k=10 suppression refuses rare cohort (n=1)
    sup = query_cohort(con, CohortQueryRequest(diagnosis_code="427089005"))
    assert sup["result"]["suppressed"] is True
    assert sup["result"]["patient_count"] is None
    con.close()

    # 6. Verify FastAPI endpoints via TestClient
    app = create_app(db_path)
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200

        r_rq = client.get("/api/research-question")
        assert r_rq.status_code == 200
        assert r_rq.json()["answer"]["patient_count"] == 15

        r_safe = client.post(
            "/api/query/cohort",
            json={"diagnosis_code": "44054006", "generic_drug": "metformin"},
        )
        assert r_safe.status_code == 200
        assert r_safe.json()["result"]["patient_count"] == 15

        r_attack = client.post(
            "/api/query/cohort",
            json={"diagnosis_code": "427089005"},
        )
        assert r_attack.status_code == 200
        assert r_attack.json()["result"]["suppressed"] is True
        assert r_attack.json()["result"]["patient_count"] is None

        # Verify rare condition (< 10 patients) does NOT appear in safe dropdown catalog!
        r_cat = client.get("/api/catalog")
        assert r_cat.status_code == 200
        cond_codes = {c["code"] for c in r_cat.json()["conditions"]}
        assert "44054006" in cond_codes
        assert "427089005" not in cond_codes

        r_audit = client.get("/api/audit/summary")
        assert r_audit.status_code == 200
        assert r_audit.json()["privacy"]["phi_leak_scan"]["passed"] is True


def test_bad_input_suite_all_pass() -> None:
    res = run_bad_input_suite()
    assert res["all_passed"] is True
    assert res["baseline_valid_cohort_preserved"] is True
    assert res["phi_leak_scan_passed"] is True
    assert len(res["tests"]) == 4
    assert all(t["passed"] for t in res["tests"])
