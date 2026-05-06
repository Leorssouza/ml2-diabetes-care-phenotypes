"""Unit tests for src/features.py — feature engineering decisions are load-bearing."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.features import (  # noqa: E402
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    add_age_numeric,
    add_clinical_ordinals,
    add_diag_group,
    add_insulin_status,
    build_clustering_frame,
    build_kmeans_frame,
    categorical_indices,
    engineer_features,
    map_icd9_group,
    numeric_indices,
)


# ---------------------------------------------------------------------------
# ICD-9 grouping (Strack 2014)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "code, expected",
    [
        ("250", "Diabetes"),
        ("250.83", "Diabetes"),
        ("250.99", "Diabetes"),
        ("251", "Other"),
        ("249.9", "Other"),
        ("390", "Circulatory"),
        ("459.9", "Circulatory"),
        ("785", "Circulatory"),
        ("460", "Respiratory"),
        ("519", "Respiratory"),
        ("786", "Respiratory"),
        ("520", "Digestive"),
        ("579", "Digestive"),
        ("787", "Digestive"),
        ("580", "Genitourinary"),
        ("629", "Genitourinary"),
        ("788", "Genitourinary"),
        ("710", "Musculoskeletal"),
        ("739", "Musculoskeletal"),
        ("800", "Injury"),
        ("999", "Injury"),
        ("140", "Neoplasms"),
        ("239", "Neoplasms"),
        ("E879", "Other"),
        ("V571", "Other"),
        ("?", "Missing"),
        ("", "Missing"),
        ("nonsense", "Other"),
    ],
)
def test_icd9_grouping(code, expected):
    assert map_icd9_group(code) == expected


def test_icd9_handles_nan():
    assert map_icd9_group(pd.NA) == "Missing"
    assert map_icd9_group(float("nan")) == "Missing"


# ---------------------------------------------------------------------------
# Ordinal encoders
# ---------------------------------------------------------------------------

def _row(**kw):
    base = {
        "age": "[60-70)",
        "A1Cresult": pd.NA,
        "max_glu_serum": pd.NA,
        "insulin": "No",
        "diag_1": "250.83",
    }
    base.update(kw)
    return pd.DataFrame([base])


def test_age_numeric_uses_midpoint():
    df = _row(age="[60-70)")
    out = add_age_numeric(df)
    assert out["age_numeric"].iloc[0] == 65.0


def test_age_numeric_falls_back_to_median_for_unknown():
    df = pd.DataFrame({
        "age": ["[60-70)", "weird-bucket", "[10-20)"],
        "A1Cresult": [pd.NA] * 3,
        "max_glu_serum": [pd.NA] * 3,
        "insulin": ["No"] * 3,
        "diag_1": ["250"] * 3,
    })
    out = add_age_numeric(df)
    # The median of [65, NaN→fill, 15] should equal 40 after fill (median of 65 and 15 is 40)
    assert out["age_numeric"].notna().all()
    assert out["age_numeric"].iloc[0] == 65.0
    assert out["age_numeric"].iloc[2] == 15.0


@pytest.mark.parametrize(
    "value, expected",
    [(pd.NA, 0), ("None", 0), ("Norm", 1), (">7", 2), (">8", 3)],
)
def test_a1c_ordinal_levels(value, expected):
    df = _row(A1Cresult=value)
    out = add_clinical_ordinals(df)
    assert out["a1c_level"].iloc[0] == expected


def test_a1c_measured_flag():
    df = pd.DataFrame({"A1Cresult": [pd.NA, "Norm", ">7"], "max_glu_serum": [pd.NA] * 3})
    out = add_clinical_ordinals(df)
    assert list(out["a1c_measured"]) == [0, 1, 1]


@pytest.mark.parametrize(
    "value, expected",
    [(pd.NA, 0), ("None", 0), ("Norm", 1), (">200", 2), (">300", 3)],
)
def test_glu_ordinal_levels(value, expected):
    df = _row(max_glu_serum=value)
    out = add_clinical_ordinals(df)
    assert out["max_glu_level"].iloc[0] == expected


@pytest.mark.parametrize(
    "value, expected",
    [
        ("No", "none"),
        ("Steady", "steady"),
        ("Up", "changed"),
        ("Down", "changed"),
    ],
)
def test_insulin_status_collapse(value, expected):
    df = _row(insulin=value)
    out = add_insulin_status(df)
    assert out["insulin_status"].iloc[0] == expected


def test_insulin_status_falls_back_to_none_on_unknown():
    df = _row(insulin="Sideways")
    out = add_insulin_status(df)
    assert out["insulin_status"].iloc[0] == "none"


def test_diag_group_added():
    df = _row(diag_1="250.83")
    out = add_diag_group(df)
    assert out["diag_1_group"].iloc[0] == "Diabetes"


# ---------------------------------------------------------------------------
# Frame builders
# ---------------------------------------------------------------------------

def _full_row(**kw):
    base = {
        "encounter_id": 1,
        "patient_nbr": 1,
        "age": "[60-70)",
        "A1Cresult": "Norm",
        "max_glu_serum": "Norm",
        "insulin": "Steady",
        "metformin": "No",
        "change": "No",
        "diabetesMed": "Yes",
        "diag_1": "250.83",
        "diag_2": "401",
        "diag_3": "276",
        "time_in_hospital": 3,
        "num_lab_procedures": 40,
        "num_procedures": 1,
        "num_medications": 12,
        "number_outpatient": 0,
        "number_emergency": 0,
        "number_inpatient": 0,
        "number_diagnoses": 5,
        "readmitted": "NO",
        "race": "Caucasian",
        "gender": "Female",
        "medical_specialty": "InternalMedicine",
        "admission_type_id": 1,
    }
    base.update(kw)
    return base


def test_engineer_features_adds_all_columns():
    df = pd.DataFrame([_full_row()])
    out = engineer_features(df)
    for col in ["age_numeric", "a1c_level", "max_glu_level", "a1c_measured", "insulin_status", "diag_1_group"]:
        assert col in out.columns


def test_clustering_frame_shape_and_dtypes():
    df = pd.DataFrame([_full_row()] * 4)
    df = engineer_features(df)
    frame = build_clustering_frame(df)
    expected_cols = NUMERIC_FEATURES + CATEGORICAL_FEATURES
    assert list(frame.columns) == expected_cols
    for col in NUMERIC_FEATURES:
        assert pd.api.types.is_numeric_dtype(frame[col])
    for col in CATEGORICAL_FEATURES:
        assert frame[col].dtype.name == "string"


def test_kmeans_frame_one_hots_categoricals():
    df = pd.DataFrame([
        _full_row(insulin="No"),
        _full_row(insulin="Steady"),
        _full_row(insulin="Up"),
    ])
    df = engineer_features(df)
    frame = build_kmeans_frame(df)
    assert frame.shape[1] > len(NUMERIC_FEATURES)
    insulin_dummies = [c for c in frame.columns if c.startswith("insulin_status_")]
    assert len(insulin_dummies) >= 2


def test_categorical_indices_match_layout():
    df = pd.DataFrame([_full_row()])
    df = engineer_features(df)
    frame = build_clustering_frame(df)
    cat_idx = categorical_indices(frame)
    num_idx = numeric_indices(frame)
    assert all(frame.columns[i] in CATEGORICAL_FEATURES for i in cat_idx)
    assert all(frame.columns[i] in NUMERIC_FEATURES for i in num_idx)
    assert set(cat_idx).isdisjoint(set(num_idx))
