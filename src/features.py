from __future__ import annotations

import numpy as np
import pandas as pd


# Care-intensity numeric features. These describe how much the encounter
# consumed the care system, and are continuous/count variables.
NUMERIC_FEATURES = [
    "time_in_hospital",
    "num_lab_procedures",
    "num_procedures",
    "num_medications",
    "number_outpatient",
    "number_emergency",
    "number_inpatient",
    "number_diagnoses",
    "age_numeric",
    "a1c_level",
    "max_glu_level",
]

# Categorical features kept after engineering. K-Prototypes treats these
# natively; K-Means uses one-hot of them.
CATEGORICAL_FEATURES = [
    "diabetesMed",
    "change",
    "insulin_status",
    "diag_1_group",
]

INTERPRETATION_COLUMNS = [
    "readmitted",
    "race",
    "gender",
    "medical_specialty",
    "admission_type_id",
]


_AGE_MIDPOINT = {
    "[0-10)": 5,
    "[10-20)": 15,
    "[20-30)": 25,
    "[30-40)": 35,
    "[40-50)": 45,
    "[50-60)": 55,
    "[60-70)": 65,
    "[70-80)": 75,
    "[80-90)": 85,
    "[90-100)": 95,
}

_A1C_LEVEL = {pd.NA: 0, "None": 0, "Norm": 1, ">7": 2, ">8": 3}
_GLU_LEVEL = {pd.NA: 0, "None": 0, "Norm": 1, ">200": 2, ">300": 3}

_INSULIN_STATUS = {
    "No": "none",
    "Steady": "steady",
    "Up": "changed",
    "Down": "changed",
}


def _ordinal_lookup(value, mapping):
    if pd.isna(value):
        return mapping.get(pd.NA, 0)
    return mapping.get(value, 0)


def add_age_numeric(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["age_numeric"] = df["age"].map(_AGE_MIDPOINT).astype("float")
    df["age_numeric"] = df["age_numeric"].fillna(df["age_numeric"].median())
    return df


def add_clinical_ordinals(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["a1c_level"] = df["A1Cresult"].map(lambda v: _ordinal_lookup(v, _A1C_LEVEL)).astype("int")
    df["max_glu_level"] = df["max_glu_serum"].map(lambda v: _ordinal_lookup(v, _GLU_LEVEL)).astype("int")
    df["a1c_measured"] = (df["a1c_level"] > 0).astype("int")
    return df


def add_insulin_status(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["insulin_status"] = df["insulin"].map(_INSULIN_STATUS).fillna("none")
    return df


def map_icd9_group(code) -> str:
    """Map an ICD-9 diagnosis code to one of nine groups (Strack et al. 2014)."""
    if pd.isna(code):
        return "Missing"
    s = str(code).strip()
    if not s or s == "?":
        return "Missing"
    if s.startswith(("E", "V")):
        return "Other"
    try:
        n = float(s)
    except ValueError:
        return "Other"
    if 250 <= n < 251:
        return "Diabetes"
    if 390 <= n < 460 or int(n) == 785:
        return "Circulatory"
    if 460 <= n < 520 or int(n) == 786:
        return "Respiratory"
    if 520 <= n < 580 or int(n) == 787:
        return "Digestive"
    if 580 <= n < 630 or int(n) == 788:
        return "Genitourinary"
    if 800 <= n < 1000:
        return "Injury"
    if 710 <= n < 740:
        return "Musculoskeletal"
    if 140 <= n < 240:
        return "Neoplasms"
    return "Other"


def add_diag_group(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["diag_1_group"] = df["diag_1"].map(map_icd9_group)
    return df


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """Apply all feature engineering steps used by the clustering pipelines."""
    df = add_age_numeric(df)
    df = add_clinical_ordinals(df)
    df = add_insulin_status(df)
    df = add_diag_group(df)
    return df


def build_clustering_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Return the engineered feature frame in numeric+categorical order.

    Columns 0..len(NUMERIC_FEATURES)-1 are numeric. The remaining columns are
    categorical (string dtype) in the order of CATEGORICAL_FEATURES. This shape
    is what K-Prototypes consumes — pass `categorical=list(range(n_num, n_total))`.
    """
    frame = df[NUMERIC_FEATURES + CATEGORICAL_FEATURES].copy()
    for col in NUMERIC_FEATURES:
        frame[col] = pd.to_numeric(frame[col], errors="coerce")
        frame[col] = frame[col].fillna(frame[col].median())
    for col in CATEGORICAL_FEATURES:
        frame[col] = frame[col].astype("string").fillna("Unknown")
    return frame


def build_kmeans_frame(df: pd.DataFrame) -> pd.DataFrame:
    """One-hot encoded view for K-Means contrast model."""
    frame = build_clustering_frame(df)
    return pd.get_dummies(frame, columns=CATEGORICAL_FEATURES, drop_first=False).astype(float)


def build_interpretation_frame(df: pd.DataFrame) -> pd.DataFrame:
    cols = NUMERIC_FEATURES + INTERPRETATION_COLUMNS + ["a1c_measured"]
    return df[[c for c in cols if c in df.columns]].copy()


def numeric_indices(frame: pd.DataFrame) -> list[int]:
    return [frame.columns.get_loc(c) for c in NUMERIC_FEATURES]


def categorical_indices(frame: pd.DataFrame) -> list[int]:
    return [frame.columns.get_loc(c) for c in CATEGORICAL_FEATURES]
