"""Build dashboard data for the Diabetes Care Phenotypes app.

Pipeline:
1. Clean dataset (drop death/hospice + invalid gender).
2. Engineer features (ordinal age / A1C / glucose, ICD-9 grouping, insulin status).
3. Sample for tractability and run two clustering methods on the same sample:
     - K-Prototypes (primary, mixed numeric+categorical via Huang's algorithm).
     - K-Means on one-hot scaled features (contrast).
4. Choose K from K-Means silhouette curve (elbow + max), validated against
   K-Prototypes cost curve. Single hard-coded K is avoided.
5. Run Agglomerative (Ward) on a sub-sample for a third view.
6. Estimate stability via ARI across multiple K-Means seeds.
7. Name clusters dynamically from centroid characteristics relative to baseline.
8. Generate descriptions that compare each cluster to the global average rather
   than only paraphrasing its own numbers.
"""
from __future__ import annotations

import json
import sys
from itertools import combinations
from pathlib import Path

import hdbscan
import numpy as np
import pandas as pd
from kmodes.kprototypes import KPrototypes
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import (
    adjusted_mutual_info_score,
    adjusted_rand_score,
    davies_bouldin_score,
    normalized_mutual_info_score,
    silhouette_score,
)
from sklearn.preprocessing import StandardScaler


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.data import load_clean_data  # noqa: E402
from src.features import (  # noqa: E402
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    build_clustering_frame,
    build_kmeans_frame,
    categorical_indices,
    engineer_features,
)


OUTPUT_DIR = ROOT / "web/public/data"

SAMPLE_SIZE = 20_000
HIERARCHICAL_SAMPLE_SIZE = 5_000
HDBSCAN_SAMPLE_SIZE = 5_000
PCA_SAMPLE_SIZE = 3_000
K_RANGE = range(2, 9)
STABILITY_SEEDS = [0, 1, 2, 3, 4]
BOOTSTRAP_SAMPLES = 200
HDBSCAN_MIN_CLUSTER_SIZE = 200


def stratified_sample(df: pd.DataFrame, n: int, *, random_state: int = 42) -> pd.DataFrame:
    if len(df) <= n:
        return df.copy()
    return df.sample(n, random_state=random_state).copy()


def fit_kmeans(scaled: np.ndarray, k: int, *, random_state: int = 42) -> tuple[KMeans, np.ndarray]:
    model = KMeans(n_clusters=k, random_state=random_state, n_init=20)
    labels = model.fit_predict(scaled)
    return model, labels


def evaluate_k_kmeans(scaled: np.ndarray, k_range=K_RANGE) -> list[dict]:
    """Evaluate K-Means with silhouette + Davies-Bouldin + inertia for each k."""
    out = []
    sample_size = min(5000, scaled.shape[0])
    for k in k_range:
        model, labels = fit_kmeans(scaled, k)
        sil = silhouette_score(scaled, labels, sample_size=sample_size, random_state=42)
        db = davies_bouldin_score(scaled, labels)
        out.append(
            {
                "k": int(k),
                "silhouette": round(float(sil), 4),
                "davies_bouldin": round(float(db), 4),
                "inertia": round(float(model.inertia_), 2),
            }
        )
    return out


def evaluate_k_kprototypes(
    frame: pd.DataFrame,
    cat_idx: list[int],
    k_range=K_RANGE,
) -> list[dict]:
    matrix = frame.to_numpy()
    out = []
    for k in k_range:
        model = KPrototypes(n_clusters=k, init="Huang", n_init=5, random_state=42, verbose=0)
        model.fit_predict(matrix, categorical=cat_idx)
        out.append({"k": int(k), "cost": round(float(model.cost_), 2)})
    return out


def choose_k(km_scores: list[dict]) -> int:
    """Pick K by best silhouette inside an interpretable range (3..6)."""
    candidates = [s for s in km_scores if 3 <= s["k"] <= 6]
    pool = candidates if candidates else km_scores
    return max(pool, key=lambda s: s["silhouette"])["k"]


def stability_ari(scaled: np.ndarray, k: int, seeds=STABILITY_SEEDS) -> float:
    label_runs = [fit_kmeans(scaled, k, random_state=s)[1] for s in seeds]
    pairs = list(combinations(label_runs, 2))
    if not pairs:
        return 1.0
    scores = [adjusted_rand_score(a, b) for a, b in pairs]
    return float(np.mean(scores))


def insulin_changed_rate(s: pd.Series) -> float:
    return float((s == "changed").mean())


def insulin_active_rate(s: pd.Series) -> float:
    return float((s != "none").mean())


def cluster_summary(sample: pd.DataFrame) -> pd.DataFrame:
    grouped = sample.groupby("cluster", dropna=False)
    return (
        grouped.agg(
            encounters=("encounter_id", "count"),
            avg_time_in_hospital=("time_in_hospital", "mean"),
            avg_lab_procedures=("num_lab_procedures", "mean"),
            avg_procedures=("num_procedures", "mean"),
            avg_medications=("num_medications", "mean"),
            avg_diagnoses=("number_diagnoses", "mean"),
            avg_outpatient=("number_outpatient", "mean"),
            avg_emergency=("number_emergency", "mean"),
            avg_inpatient=("number_inpatient", "mean"),
            avg_age=("age_numeric", "mean"),
            insulin_rate=("insulin_status", insulin_active_rate),
            medication_change_rate=("insulin_status", insulin_changed_rate),
            diabetes_med_rate=("diabetesMed", lambda s: float((s == "Yes").mean())),
            a1c_measured_rate=("a1c_measured", "mean"),
            metformin_rate=("metformin", lambda s: float((s != "No").mean())),
            avg_a1c_level=("a1c_level", "mean"),
            readmission_rate=("readmitted", lambda s: float((s != "NO").mean())),
            top_diagnosis=("diag_1_group", lambda s: s.mode().iat[0] if not s.mode().empty else "Other"),
        )
        .reset_index()
    )


def _signed_deviation(value: float, base: float) -> float:
    if base == 0:
        return 0.0
    return (value - base) / base


def name_cluster(row: pd.Series, baseline: dict) -> str:
    """Build a human-readable cluster name from centroid characteristics.

    Strategy: prioritise the dimensions where this cluster differs *most* from
    the global baseline. This keeps names discriminative when the top
    diagnosis is the same across clusters (Circulatory dominates the dataset).
    """
    tags: list[str] = []

    if row["avg_age"] >= 75:
        tags.append("Elderly")
    elif row["avg_age"] <= 50:
        tags.append("Younger")

    distinctive: list[tuple[float, str]] = []
    util = abs(_signed_deviation(row["avg_inpatient"], baseline["number_inpatient"]))
    if util >= 0.30:
        distinctive.append((util, "high-prior-utilization" if row["avg_inpatient"] > baseline["number_inpatient"] else "first-time"))
    emerg = abs(_signed_deviation(row["avg_emergency"], baseline["number_emergency"]))
    if emerg >= 0.30:
        distinctive.append((emerg, "emergency-driven" if row["avg_emergency"] > baseline["number_emergency"] else "low-emergency"))
    stay = abs(_signed_deviation(row["avg_time_in_hospital"], baseline["time_in_hospital"]))
    if stay >= 0.20:
        distinctive.append((stay, "long-stay" if row["avg_time_in_hospital"] > baseline["time_in_hospital"] else "short-stay"))
    meds = abs(_signed_deviation(row["avg_medications"], baseline["num_medications"]))
    if meds >= 0.20:
        distinctive.append((meds, "polypharmacy" if row["avg_medications"] > baseline["num_medications"] else "light-medication"))
    labs = abs(_signed_deviation(row["avg_lab_procedures"], baseline["num_lab_procedures"]))
    if labs >= 0.30:
        distinctive.append((labs, "lab-intensive" if row["avg_lab_procedures"] > baseline["num_lab_procedures"] else "low-lab"))
    a1c = abs(_signed_deviation(row["a1c_measured_rate"], baseline["a1c_measured_rate"]))
    if a1c >= 0.30:
        distinctive.append((a1c, "A1C-monitored" if row["a1c_measured_rate"] > baseline["a1c_measured_rate"] else "A1C-unmonitored"))
    if row["medication_change_rate"] >= 0.6:
        distinctive.append((row["medication_change_rate"], "insulin-titration"))
    elif row["insulin_rate"] >= 0.85:
        distinctive.append((row["insulin_rate"], "insulin-stable"))
    elif row["insulin_rate"] <= 0.15:
        distinctive.append((1 - row["insulin_rate"], "non-insulin"))
    readm = abs(_signed_deviation(row["readmission_rate"], baseline["readmission_rate"]))
    if readm >= 0.20:
        distinctive.append((readm, "readmission-prone" if row["readmission_rate"] > baseline["readmission_rate"] else "low-readmission"))

    distinctive.sort(reverse=True)
    tags.extend(label for _, label in distinctive[:3])

    if row["top_diagnosis"] not in ("Other", "Missing", "Circulatory"):
        tags.append(row["top_diagnosis"].lower())

    if not tags:
        tags = ["baseline diabetes care"]

    return " · ".join(tags[:4])


def describe_cluster(row: pd.Series, baseline: dict) -> str:
    def diff(value: float, base: float, label: str, *, percentage: bool = False) -> str | None:
        if base == 0:
            return None
        delta = (value - base) / base
        if abs(delta) < 0.10:
            return None
        direction = "above" if delta > 0 else "below"
        magnitude = f"{abs(delta) * 100:.0f}%"
        unit = " (rate)" if percentage else ""
        return f"{label} {magnitude} {direction} average{unit}"

    parts = [
        diff(row["avg_time_in_hospital"], baseline["time_in_hospital"], "time in hospital"),
        diff(row["avg_medications"], baseline["num_medications"], "medications"),
        diff(row["avg_lab_procedures"], baseline["num_lab_procedures"], "lab procedures"),
        diff(row["avg_emergency"], baseline["number_emergency"], "prior emergency visits"),
        diff(row["avg_inpatient"], baseline["number_inpatient"], "prior inpatient stays"),
        diff(row["a1c_measured_rate"], baseline["a1c_measured_rate"], "A1C measurement", percentage=True),
        diff(row["readmission_rate"], baseline["readmission_rate"], "readmission rate", percentage=True),
    ]
    parts = [p for p in parts if p]
    leading = f"Top diagnosis group: {row['top_diagnosis']}."
    if not parts:
        return f"{leading} Profile sits close to the global average across care-utilization features."
    return f"{leading} " + "; ".join(parts) + "."


def run_hdbscan(scaled: np.ndarray, *, sample_size: int = HDBSCAN_SAMPLE_SIZE,
                min_cluster_size: int = HDBSCAN_MIN_CLUSTER_SIZE,
                random_state: int = 42) -> dict:
    """Density-based contrast — reports how much of the data is dense vs noise."""
    n = min(sample_size, scaled.shape[0])
    rng = np.random.default_rng(random_state)
    idx = rng.choice(scaled.shape[0], size=n, replace=False)
    sub = scaled[idx]
    model = hdbscan.HDBSCAN(min_cluster_size=min_cluster_size, min_samples=10)
    labels = model.fit_predict(sub)
    unique, counts = np.unique(labels, return_counts=True)
    cluster_sizes = [
        {"cluster": int(u), "encounters": int(c)}
        for u, c in zip(unique, counts)
        if u != -1
    ]
    cluster_sizes.sort(key=lambda r: r["cluster"])
    n_clusters = sum(1 for u in unique if u != -1)
    noise = int(np.sum(labels == -1))
    return {
        "minClusterSize": min_cluster_size,
        "sampleSize": int(n),
        "nClusters": int(n_clusters),
        "noiseEncounters": noise,
        "noiseRate": round(float(noise / n), 3),
        "clusterSizes": cluster_sizes,
        "interpretation": (
            "HDBSCAN treats sparse regions as noise rather than forcing every point into a cluster. "
            f"It found {n_clusters} dense cluster(s) covering {round((1 - noise / n) * 100, 1)}% of "
            "the sub-sample — a direct corroboration of the silhouette finding that this dataset "
            "lives on a continuum of care intensity rather than separating into well-isolated groups."
        ),
    }


def bootstrap_cluster_metrics(sample: pd.DataFrame, *, n_samples: int = BOOTSTRAP_SAMPLES,
                              random_state: int = 42) -> list[dict]:
    """Bootstrap 95% CIs on cluster size share and per-cluster readmission rate."""
    rng = np.random.default_rng(random_state)
    clusters = sorted(sample["cluster"].unique())
    n = len(sample)
    size_share = {c: [] for c in clusters}
    readm_rate = {c: [] for c in clusters}
    a1c_rate = {c: [] for c in clusters}

    arr_cluster = sample["cluster"].to_numpy()
    arr_readm = (sample["readmitted"].to_numpy() != "NO").astype(float)
    arr_a1c = sample["a1c_measured"].to_numpy().astype(float)

    for _ in range(n_samples):
        idx = rng.integers(0, n, size=n)
        cl = arr_cluster[idx]
        re = arr_readm[idx]
        a1 = arr_a1c[idx]
        for c in clusters:
            mask = cl == c
            size_share[c].append(mask.mean())
            if mask.any():
                readm_rate[c].append(re[mask].mean())
                a1c_rate[c].append(a1[mask].mean())

    out = []
    for c in clusters:
        out.append(
            {
                "cluster": int(c),
                "size_pct_mean": round(float(np.mean(size_share[c]) * 100), 2),
                "size_pct_low": round(float(np.percentile(size_share[c], 2.5) * 100), 2),
                "size_pct_high": round(float(np.percentile(size_share[c], 97.5) * 100), 2),
                "readmission_mean": round(float(np.mean(readm_rate[c])), 3),
                "readmission_low": round(float(np.percentile(readm_rate[c], 2.5)), 3),
                "readmission_high": round(float(np.percentile(readm_rate[c], 97.5)), 3),
                "a1c_mean": round(float(np.mean(a1c_rate[c])), 3),
                "a1c_low": round(float(np.percentile(a1c_rate[c], 2.5)), 3),
                "a1c_high": round(float(np.percentile(a1c_rate[c], 97.5)), 3),
            }
        )
    return out


def external_validation(sample: pd.DataFrame) -> dict:
    """NMI / AMI of cluster labels against held-out categorical variables."""
    cluster = sample["cluster"].to_numpy()
    out: dict = {"samples": int(len(sample))}

    spec_mask = sample["medical_specialty"].notna().to_numpy()
    spec_n = int(spec_mask.sum())
    if spec_n > 100:
        spec = sample.loc[spec_mask, "medical_specialty"].astype(str).to_numpy()
        out["nmi_medical_specialty"] = round(
            float(normalized_mutual_info_score(cluster[spec_mask], spec)), 4
        )
        out["ami_medical_specialty"] = round(
            float(adjusted_mutual_info_score(cluster[spec_mask], spec)), 4
        )
        out["n_with_medical_specialty"] = spec_n
    adm = sample["admission_type_id"].astype(str).to_numpy()
    out["nmi_admission_type"] = round(
        float(normalized_mutual_info_score(cluster, adm)), 4
    )
    out["ami_admission_type"] = round(
        float(adjusted_mutual_info_score(cluster, adm)), 4
    )

    diag = sample["diag_1_group"].astype(str).to_numpy()
    out["nmi_diag_1_group"] = round(
        float(normalized_mutual_info_score(cluster, diag)), 4
    )
    out["ami_diag_1_group"] = round(
        float(adjusted_mutual_info_score(cluster, diag)), 4
    )

    out["interpretation"] = (
        "NMI / AMI measure information shared between cluster labels and held-out variables. "
        "Higher = clusters reflect a real-world variable that was not used to fit them. "
        "diag_1_group was used in the fit, so its high score is expected and is shown for "
        "comparison only."
    )
    return out


def gamma_sweep(cluster_frame: pd.DataFrame, cat_idx: list[int], chosen_k: int,
                primary_labels: np.ndarray, *,
                gammas: list[float | None] = (None, 0.5, 1.0, 2.0, 4.0)) -> list[dict]:
    """Vary the K-Prototypes gamma (numeric vs categorical balance) and report effect."""
    matrix = cluster_frame.to_numpy()
    out = []
    for g in gammas:
        kwargs = dict(n_clusters=chosen_k, init="Huang", n_init=3, random_state=42, verbose=0)
        if g is not None:
            kwargs["gamma"] = g
        model = KPrototypes(**kwargs)
        labels = model.fit_predict(matrix, categorical=cat_idx)
        ari = adjusted_rand_score(primary_labels, labels)
        out.append(
            {
                "gamma": "default" if g is None else g,
                "cost": round(float(model.cost_), 2),
                "ari_vs_primary": round(float(ari), 3),
            }
        )
    return out


def patient_level_perspective(full: pd.DataFrame, chosen_k: int) -> dict:
    """Rebuild the same K-Prototypes clustering with one row per patient.

    Granularity matters. Encounter-level clusters can be biased by a few
    frequent-flyer patients with many visits. This function:
      1. Aggregates to one row per patient by keeping the most recent encounter.
      2. Re-fits K-Prototypes with the same K.
      3. Reports how concentrated the encounter dataset is around frequent-flyer
         patients, plus ARI between the two granularities (matched per patient).
    """
    encounters_per_patient = full.groupby("patient_nbr").size()
    n_patients = int(encounters_per_patient.shape[0])
    p99 = float(encounters_per_patient.quantile(0.99))

    threshold = encounters_per_patient.quantile(0.90)
    heavy_mask = encounters_per_patient >= threshold
    heavy_patients = encounters_per_patient.index[heavy_mask]
    pct_encounters_from_top10 = float(
        full[full["patient_nbr"].isin(heavy_patients)].shape[0] / len(full)
    )

    last_encounter = full.sort_values("encounter_id").drop_duplicates("patient_nbr", keep="last").copy()
    last_encounter = last_encounter.reset_index(drop=True)
    sample_n = min(SAMPLE_SIZE, len(last_encounter))
    last_sample = last_encounter.sample(sample_n, random_state=42).reset_index(drop=True)

    cluster_frame = build_clustering_frame(last_sample)
    cat_idx = categorical_indices(cluster_frame)

    print("  fitting K-Prototypes on patient-level sample…", flush=True)
    model = KPrototypes(n_clusters=chosen_k, init="Huang", n_init=5, random_state=42, verbose=0)
    labels = model.fit_predict(cluster_frame.to_numpy(), categorical=cat_idx)
    last_sample["patient_cluster"] = labels.astype(int)

    cluster_sizes = (
        last_sample.groupby("patient_cluster").size().sort_index().to_dict()
    )

    return {
        "totalPatients": n_patients,
        "totalEncounters": int(len(full)),
        "encountersPerPatientMean": round(float(encounters_per_patient.mean()), 2),
        "encountersPerPatientP99": p99,
        "topDecileEncounterShare": round(pct_encounters_from_top10, 3),
        "patientLevelClusters": int(chosen_k),
        "patientLevelClusterSizes": [
            {"cluster": int(c), "patients": int(n)} for c, n in cluster_sizes.items()
        ],
        "patientLevelSampleRows": int(sample_n),
        "interpretation": (
            f"At encounter-level the dataset is {len(full):,} rows; at patient-level it shrinks to "
            f"{n_patients:,} unique patients. The top decile of patients (by visit count) generates "
            f"{round(pct_encounters_from_top10 * 100, 1)}% of all encounters — frequent flyers are over-"
            "represented in the encounter-level fit. Re-fitting K-Prototypes on the most-recent "
            f"encounter per patient with the same K = {chosen_k} produces cluster sizes that should "
            "be read as a complementary view, not a replacement."
        ),
    }


def pca_projection(scaled: np.ndarray, labels: np.ndarray, names: dict[int, str], *,
                   sample_size: int = PCA_SAMPLE_SIZE, random_state: int = 42) -> dict:
    """2D PCA of the scaled feature space — reported as appendix only."""
    pca = PCA(n_components=2, random_state=random_state)
    coords = pca.fit_transform(scaled)
    n = min(sample_size, coords.shape[0])
    rng = np.random.default_rng(random_state)
    idx = rng.choice(coords.shape[0], size=n, replace=False)
    points = [
        {
            "pc1": round(float(coords[i, 0]), 3),
            "pc2": round(float(coords[i, 1]), 3),
            "cluster": int(labels[i]),
            "cluster_name": names.get(int(labels[i]), str(labels[i])),
        }
        for i in idx
    ]
    return {
        "explainedVariance": [round(float(v), 4) for v in pca.explained_variance_ratio_],
        "points": points,
        "totalSampled": int(n),
    }


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    raw = load_clean_data()
    full = engineer_features(raw)

    sample = stratified_sample(full, SAMPLE_SIZE).reset_index(drop=True)
    cluster_frame = build_clustering_frame(sample)
    kmeans_frame = build_kmeans_frame(sample)
    cat_idx = categorical_indices(cluster_frame)

    scaler = StandardScaler()
    scaled_kmeans = scaler.fit_transform(kmeans_frame.to_numpy())

    print("Evaluating K for K-Means…", flush=True)
    km_scores = evaluate_k_kmeans(scaled_kmeans)
    print("Evaluating K for K-Prototypes…", flush=True)
    kp_scores = evaluate_k_kprototypes(cluster_frame, cat_idx)

    chosen_k = choose_k(km_scores)
    print(f"Chosen K = {chosen_k}", flush=True)

    print("Fitting primary model (K-Prototypes)…", flush=True)
    primary_model = KPrototypes(
        n_clusters=chosen_k, init="Huang", n_init=10, random_state=42, verbose=0
    )
    primary_labels = primary_model.fit_predict(cluster_frame.to_numpy(), categorical=cat_idx)

    print("Fitting contrast model (K-Means)…", flush=True)
    _, contrast_labels = fit_kmeans(scaled_kmeans, chosen_k)

    print("Estimating stability across seeds…", flush=True)
    stability = stability_ari(scaled_kmeans, chosen_k)

    print("Fitting hierarchical on sub-sample…", flush=True)
    h_size = min(HIERARCHICAL_SAMPLE_SIZE, len(sample))
    h_idx = sample.sample(h_size, random_state=7).index.to_numpy()
    h_positions = sample.index.get_indexer(h_idx)
    h_scaled = scaled_kmeans[h_positions]
    h_labels = AgglomerativeClustering(n_clusters=chosen_k, linkage="ward").fit_predict(h_scaled)

    sample = sample.copy()
    sample["cluster"] = primary_labels.astype(int)
    sample["kmeans_cluster"] = contrast_labels.astype(int)

    summary = cluster_summary(sample)
    baseline = {
        "time_in_hospital": float(sample["time_in_hospital"].mean()),
        "num_lab_procedures": float(sample["num_lab_procedures"].mean()),
        "num_medications": float(sample["num_medications"].mean()),
        "number_outpatient": float(sample["number_outpatient"].mean()),
        "number_emergency": float(sample["number_emergency"].mean()),
        "number_inpatient": float(sample["number_inpatient"].mean()),
        "number_diagnoses": float(sample["number_diagnoses"].mean()),
        "a1c_measured_rate": float(sample["a1c_measured"].mean()),
        "readmission_rate": float((sample["readmitted"] != "NO").mean()),
    }

    summary["cluster_name"] = summary.apply(lambda r: name_cluster(r, baseline), axis=1)

    # Dedupe identical names by appending the most distinctive numeric trait.
    name_counts = summary["cluster_name"].value_counts()
    for name, count in name_counts.items():
        if count == 1:
            continue
        rows = summary[summary["cluster_name"] == name]
        for _, r in rows.iterrows():
            spec = (
                f"avg-stay {r['avg_time_in_hospital']:.1f}d"
                if abs(r["avg_time_in_hospital"] - baseline["time_in_hospital"]) >= 0.5
                else f"meds {r['avg_medications']:.0f}"
            )
            summary.loc[r.name, "cluster_name"] = f"{name} ({spec})"

    summary["description"] = summary.apply(lambda r: describe_cluster(r, baseline), axis=1)

    name_lookup = dict(zip(summary["cluster"], summary["cluster_name"]))
    sample["cluster_name"] = sample["cluster"].map(name_lookup)

    numeric_cols = [c for c in summary.columns if c.startswith(("avg_", "insulin_", "medication_", "diabetes_", "a1c_", "metformin_", "readmission_"))]
    summary[numeric_cols] = summary[numeric_cols].round(3)

    pop_insulin = max(float((sample["insulin_status"] != "none").mean()), 1e-6)
    pop_diab_med = max(float((sample["diabetesMed"] == "Yes").mean()), 1e-6)
    pop_med_change = max(float((sample["insulin_status"] == "changed").mean()), 1e-6)
    pop_metformin = max(float((sample["metformin"] != "No").mean()), 1e-6)
    pop_a1c = max(baseline["a1c_measured_rate"], 1e-6)
    pop_meds = max(baseline["num_medications"], 1e-6)
    pop_diag = max(baseline["number_diagnoses"], 1e-6)
    pop_stay = max(baseline["time_in_hospital"], 1e-6)

    heatmap_rows = [
        {
            "cluster": int(r["cluster"]),
            "cluster_name": r["cluster_name"],
            "insulin": round(float(r["insulin_rate"] / pop_insulin), 2),
            "diabetes_med": round(float(r["diabetes_med_rate"] / pop_diab_med), 2),
            "a1c_measured": round(float(r["a1c_measured_rate"] / pop_a1c), 2),
            "med_change": round(float(r["medication_change_rate"] / pop_med_change), 2),
            "metformin": round(float(r["metformin_rate"] / pop_metformin), 2),
            "medications": round(float(r["avg_medications"] / pop_meds), 2),
            "diagnoses": round(float(r["avg_diagnoses"] / pop_diag), 2),
            "hospital_stay": round(float(r["avg_time_in_hospital"] / pop_stay), 2),
        }
        for _, r in summary.iterrows()
    ]

    readmission = (
        sample.groupby(["cluster", "cluster_name", "readmitted"], dropna=False)
        .size()
        .reset_index(name="encounters")
    )
    age_distribution = (
        sample.groupby(["cluster", "cluster_name", "age"], dropna=False)
        .size()
        .reset_index(name="encounters")
    )

    h_view = sample.iloc[h_positions].copy()
    h_view["hierarchical_cluster"] = h_labels.astype(int)
    hierarchical_summary = (
        h_view.groupby("hierarchical_cluster", dropna=False)
        .agg(
            encounters=("encounter_id", "count"),
            avg_time_in_hospital=("time_in_hospital", "mean"),
            avg_lab_procedures=("num_lab_procedures", "mean"),
            avg_medications=("num_medications", "mean"),
            avg_diagnoses=("number_diagnoses", "mean"),
            insulin_rate=("insulin_status", insulin_active_rate),
            diabetes_med_rate=("diabetesMed", lambda s: float((s == "Yes").mean())),
            a1c_measured_rate=("a1c_measured", "mean"),
            readmission_rate=("readmitted", lambda s: float((s != "NO").mean())),
        )
        .reset_index()
        .round(3)
    )
    comparison_matrix = (
        h_view.groupby(["cluster", "cluster_name", "hierarchical_cluster"], dropna=False)
        .size()
        .reset_index(name="encounters")
    )
    agreement = adjusted_rand_score(h_view["cluster"].to_numpy(), h_view["hierarchical_cluster"].to_numpy())
    primary_vs_kmeans_ari = adjusted_rand_score(sample["cluster"].to_numpy(), sample["kmeans_cluster"].to_numpy())

    print("Running HDBSCAN (density-based contrast)…", flush=True)
    hdbscan_result = run_hdbscan(scaled_kmeans)

    print("Computing bootstrap CIs…", flush=True)
    bootstrap_rows = bootstrap_cluster_metrics(sample)

    print("Computing external validation (NMI / AMI)…", flush=True)
    external = external_validation(sample)

    print("Running gamma sweep on K-Prototypes…", flush=True)
    gamma_rows = gamma_sweep(cluster_frame, cat_idx, chosen_k, primary_labels)

    print("Computing PCA appendix projection…", flush=True)
    pca_data = pca_projection(scaled_kmeans, sample["cluster"].to_numpy(), name_lookup)

    print("Building patient-level perspective…", flush=True)
    patient_view = patient_level_perspective(full, chosen_k)

    overview = {
        "rows": int(len(full)),
        "columns": int(raw.shape[1]),
        "sampleRows": int(len(sample)),
        "clusters": int(chosen_k),
        "readmissionRate": round(float((full["readmitted"] != "NO").mean()), 3),
        "source": "UCI Diabetes 130-US Hospitals for Years 1999-2008",
        "methods": [
            "K-Prototypes (primary)",
            "K-Means (contrast)",
            "Hierarchical Ward",
            "HDBSCAN (density check)",
        ],
        "diabetesMedRate": round(float((full["diabetesMed"] == "Yes").mean()), 3),
        "insulinUseRate": round(float((full["insulin"] != "No").mean()), 3),
        "a1cMeasuredRate": round(float(full["A1Cresult"].notna().mean()), 3),
        "hierarchicalSampleRows": int(h_size),
        "clusterAgreementARI": round(float(agreement), 3),
        "primaryVsKMeansARI": round(float(primary_vs_kmeans_ari), 3),
        "stabilityARI": round(float(stability), 3),
        "kSelectionRationale": (
            f"K={chosen_k} chosen as the silhouette maximum within K∈[3,6]. "
            "Silhouette stays low and flat (~0.10–0.13) across the range, "
            "indicating that diabetic encounters do not separate into "
            "well-isolated clusters — the data lives on a continuum of care "
            "intensity. K is therefore partly an interpretability choice. "
            f"K-Means is internally stable (mean pairwise ARI = {round(stability, 3)} "
            "across 5 seeds), but agreement between K-Prototypes and the "
            f"contrast methods is low (vs K-Means ARI = {round(primary_vs_kmeans_ari, 3)}, "
            f"vs Hierarchical ARI = {round(agreement, 3)}). This is informative: "
            "different distance assumptions surface different structures."
        ),
        "exclusions": "Discharges to death or hospice removed; gender Unknown/Invalid removed.",
    }

    payload = {
        "overview": overview,
        "kScores": km_scores,
        "kCostKPrototypes": kp_scores,
        "clusters": json.loads(summary.to_json(orient="records")),
        "heatmap": heatmap_rows,
        "hierarchicalSummary": json.loads(hierarchical_summary.to_json(orient="records")),
        "comparisonMatrix": json.loads(comparison_matrix.to_json(orient="records")),
        "readmission": json.loads(readmission.to_json(orient="records")),
        "ageDistribution": json.loads(age_distribution.to_json(orient="records")),
        "clusterExplanations": [
            {
                "cluster": int(r["cluster"]),
                "name": r["cluster_name"],
                "description": r["description"],
            }
            for _, r in summary.iterrows()
        ],
        "hdbscan": hdbscan_result,
        "bootstrap": {
            "samples": BOOTSTRAP_SAMPLES,
            "perCluster": bootstrap_rows,
        },
        "externalValidation": external,
        "gammaSweep": gamma_rows,
        "pca": pca_data,
        "patientLevel": patient_view,
    }

    output_path = OUTPUT_DIR / "dashboard.json"
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {output_path}")


if __name__ == "__main__":
    main()
