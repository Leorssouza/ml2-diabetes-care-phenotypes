"""Unit tests for src/data.py — cleanup decisions are load-bearing."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.data import (  # noqa: E402
    DEATH_HOSPICE_DISCHARGE_IDS,
    clean_missing_values,
    drop_dead_or_hospice,
    drop_invalid_gender,
    keep_first_encounter_per_patient,
)


def _df(**columns):
    return pd.DataFrame(columns)


def test_clean_missing_values_replaces_question_marks():
    df = _df(race=["?", "Caucasian", "?"], age=["[60-70)", "?", "[70-80)"])
    out = clean_missing_values(df)
    assert out["race"].isna().sum() == 2
    assert out["age"].isna().sum() == 1
    assert out["age"].iloc[0] == "[60-70)"


def test_drop_dead_or_hospice_removes_target_codes():
    df = _df(discharge_disposition_id=[1, 11, 13, 14, 19, 20, 21, 22])
    out = drop_dead_or_hospice(df)
    assert set(out["discharge_disposition_id"]) == {1, 22}
    assert set(out["discharge_disposition_id"]).isdisjoint(DEATH_HOSPICE_DISCHARGE_IDS)


def test_drop_invalid_gender_keeps_only_male_female():
    df = _df(gender=["Male", "Female", "Unknown/Invalid", "Male"])
    out = drop_invalid_gender(df)
    assert list(out["gender"]) == ["Male", "Female", "Male"]


def test_keep_first_encounter_per_patient_dedupes_by_lowest_encounter_id():
    df = _df(
        encounter_id=[10, 5, 3, 7, 12, 1],
        patient_nbr=[100, 100, 200, 200, 300, 300],
    )
    out = keep_first_encounter_per_patient(df)
    rows = sorted(zip(out["patient_nbr"], out["encounter_id"]))
    assert rows == [(100, 5), (200, 3), (300, 1)]


def test_pipeline_idempotency():
    """Re-applying cleanup on already-clean data is a no-op."""
    df = _df(
        gender=["Male", "Female"],
        discharge_disposition_id=[1, 6],
        race=["Caucasian", "AfricanAmerican"],
    )
    once = drop_invalid_gender(drop_dead_or_hospice(df))
    twice = drop_invalid_gender(drop_dead_or_hospice(once))
    pd.testing.assert_frame_equal(once.reset_index(drop=True), twice.reset_index(drop=True))
