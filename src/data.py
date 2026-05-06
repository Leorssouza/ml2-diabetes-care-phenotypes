from __future__ import annotations

from pathlib import Path

import pandas as pd


_PROJECT_ROOT = Path(__file__).resolve().parents[1]
RAW_DATA_PATH = _PROJECT_ROOT / "data/raw/diabetes_130_us_hospitals/diabetic_data.csv"

# discharge_disposition_id codes that indicate death or hospice — these
# patients cannot be readmitted and are routinely excluded in studies that
# use this dataset (Strack et al., 2014).
DEATH_HOSPICE_DISCHARGE_IDS = {11, 13, 14, 19, 20, 21}


def load_raw_data(path: Path = RAW_DATA_PATH) -> pd.DataFrame:
    return pd.read_csv(path)


def clean_missing_values(df: pd.DataFrame) -> pd.DataFrame:
    return df.replace("?", pd.NA)


def drop_dead_or_hospice(df: pd.DataFrame) -> pd.DataFrame:
    return df[~df["discharge_disposition_id"].isin(DEATH_HOSPICE_DISCHARGE_IDS)].copy()


def drop_invalid_gender(df: pd.DataFrame) -> pd.DataFrame:
    return df[df["gender"].isin(["Male", "Female"])].copy()


def keep_first_encounter_per_patient(df: pd.DataFrame) -> pd.DataFrame:
    return df.sort_values("encounter_id").drop_duplicates("patient_nbr", keep="first").copy()


def load_clean_data(
    path: Path = RAW_DATA_PATH,
    *,
    one_encounter_per_patient: bool = False,
) -> pd.DataFrame:
    df = load_raw_data(path)
    df = clean_missing_values(df)
    df = drop_dead_or_hospice(df)
    df = drop_invalid_gender(df)
    if one_encounter_per_patient:
        df = keep_first_encounter_per_patient(df)
    return df.reset_index(drop=True)
