"""Central configuration, clinical code constants, and privacy/unit rules.

Keeping all thresholds, schemas, and clinical normalization rules in one module
makes the platform easy to audit and easy to modify live during the final round.
"""
from __future__ import annotations

import os
from dataclasses import dataclass


# ---------------------------------------------------------------------------
# Dataset contract (4 MITRE Coherent / Synthea CSV files)
# ---------------------------------------------------------------------------
REQUIRED_FILES: dict[str, tuple[str, ...]] = {
    "patients": (
        "Id",
        "BIRTHDATE",
        "DEATHDATE",
        "GENDER",
        "RACE",
        "ETHNICITY",
        "STATE",
    ),
    "conditions": (
        "START",
        "STOP",
        "PATIENT",
        "ENCOUNTER",
        "CODE",
        "DESCRIPTION",
    ),
    "medications": (
        "START",
        "STOP",
        "PATIENT",
        "PAYER",
        "ENCOUNTER",
        "CODE",
        "DESCRIPTION",
    ),
    "observations": (
        "DATE",
        "PATIENT",
        "ENCOUNTER",
        "CODE",
        "DESCRIPTION",
        "VALUE",
        "UNITS",
        "TYPE",
    ),
}

# ---------------------------------------------------------------------------
# Privacy & HIPAA Safe Harbor settings
# ---------------------------------------------------------------------------
# Columns stripped completely before writing clean tables. Includes LAT/LON
# because GPS coordinates pinpoint a patient's home address even if ADDRESS is dropped.
PATIENT_PII_DROP_COLUMNS: tuple[str, ...] = (
    "SSN",
    "DRIVERS",
    "PASSPORT",
    "PREFIX",
    "FIRST",
    "LAST",
    "SUFFIX",
    "MAIDEN",
    "BIRTHPLACE",
    "ADDRESS",
    "CITY",
    "COUNTY",
    "ZIP",
    "LAT",
    "LON",
)

# Minimum distinct patient count required before any query count is disclosed.
# Any cohort with 0 <= count < MIN_COHORT_COUNT is refused (suppressed).
MIN_COHORT_COUNT: int = 10

# Per-patient consistent date shifting range: [-DATE_SHIFT_MAX_DAYS, +DATE_SHIFT_MAX_DAYS]
DATE_SHIFT_MAX_DAYS: int = 180

# Non-secret fallback salt for reproducible local runs (overridable via env var;
# no API keys or secrets are ever committed).
DEFAULT_PRIVACY_SALT: str = os.environ.get(
    "CLINICAL_PLATFORM_SALT",
    "dumroo-clinical-platform-local-salt-v1",
)

# ---------------------------------------------------------------------------
# Date sanity bounds for ingestion validation (catches impossible dates)
# ---------------------------------------------------------------------------
MIN_VALID_YEAR: int = 1880
MAX_VALID_YEAR: int = 2026

# ---------------------------------------------------------------------------
# Clinical lab unit normalization rules (1 canonical unit per LOINC code)
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class UnitConversion:
    canonical_unit: str
    # Maps source_unit (exact string) -> (scale_factor, offset)
    # normalized_value = raw_value * scale_factor + offset
    # Only units listed in accepted_units are allowed for that LOINC code;
    # any other unit is rejected and logged as INVALID_LAB_UNIT.
    accepted_units: dict[str, tuple[float, float]]


LAB_UNIT_RULES: dict[str, UnitConversion] = {
    # HbA1c (LOINC 4548-4): canonical unit is %.
    # Supports IFCC mmol/mol -> NGSP % conversion: % = 0.09148 * (mmol/mol) + 2.152
    "4548-4": UnitConversion(
        canonical_unit="%",
        accepted_units={
            "%": (1.0, 0.0),
            "percent": (1.0, 0.0),
            "mmol/mol": (0.09148, 2.152),
        },
    ),
    # Globulin (LOINC 10834-0): 1 g/dL = 10 g/L (real discrepancy found in dataset!)
    "10834-0": UnitConversion(
        canonical_unit="g/L",
        accepted_units={
            "g/L": (1.0, 0.0),
            "g/dL": (10.0, 0.0),
        },
    ),
    # ALT (LOINC 1742-6): [iU]/L is equivalent to U/L
    "1742-6": UnitConversion(
        canonical_unit="U/L",
        accepted_units={
            "U/L": (1.0, 0.0),
            "[iU]/L": (1.0, 0.0),
            "IU/L": (1.0, 0.0),
        },
    ),
    # AST (LOINC 1920-8): [iU]/L is equivalent to U/L
    "1920-8": UnitConversion(
        canonical_unit="U/L",
        accepted_units={
            "U/L": (1.0, 0.0),
            "[iU]/L": (1.0, 0.0),
            "IU/L": (1.0, 0.0),
        },
    ),
    # Alkaline Phosphatase (LOINC 6768-6): [iU]/L is equivalent to U/L
    "6768-6": UnitConversion(
        canonical_unit="U/L",
        accepted_units={
            "U/L": (1.0, 0.0),
            "[iU]/L": (1.0, 0.0),
            "IU/L": (1.0, 0.0),
        },
    ),
    # eGFR (LOINC 33914-3): unify Synthea's two spellings to one canonical unit
    "33914-3": UnitConversion(
        canonical_unit="mL/min/1.73m2",
        accepted_units={
            "mL/min/1.73m2": (1.0, 0.0),
            "mL/min/{1.73_m2}": (1.0, 0.0),
            "mL/min": (1.0, 0.0),
        },
    ),
}

# ---------------------------------------------------------------------------
# Benchmark Research Question Constants (from Problem 3 PDF)
# ---------------------------------------------------------------------------
RESEARCH_DIABETES_SNOMED: str = "44054006"
RESEARCH_METFORMIN_GENERIC: str = "metformin"
RESEARCH_HBA1C_LOINC: str = "4548-4"
RESEARCH_HBA1C_THRESHOLD: float = 5.7
RESEARCH_MIN_AGE: int = 18
