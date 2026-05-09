# Diabetes Care Phenotypes — Presentation Outline

15 minutes + Q&A. Each slide block below is mapped to roughly one minute of speaking.

## 1. Hook — the question (1 min)

We have 100,000 diabetic hospital encounters from 130 US hospitals (1999–2008). The literature mostly uses this dataset to **predict readmission**.

We are asking a different question: *if we ignore the readmission label, can we discover recurring patterns of how the care system actually treated each visit?* In other words — does the dataset have **operational care phenotypes** that are not about the outcome?

> Why this matters: phenotypes are reusable. A readmission predictor only answers one question. A phenotype map can support staffing, protocol design, and equity audits before any outcome is on the table.

## 2. Dataset and ethical framing (1 min)

- UCI Diabetes 130-US Hospitals, 101,766 encounters, 50 columns.
- De-identified hospital encounters; not patient-level.
- Public, research-licensed. **Not a clinical decision tool.**
- We exclude encounters that ended in death or hospice (`discharge_disposition_id` ∈ {11, 13, 14, 19, 20, 21}) because they cannot be readmitted, following Strack et al. (2014). After cleanup: ~99,300 encounters.

## 3. Why unsupervised, and why multiple methods (1 min)

- The syllabus asks for two unsupervised methods — but the better reason is *triangulation*.
- We use **K-Prototypes** as the primary model: native handling of mixed numeric + categorical features. Avoids the trap where K-Means on one-hot dummies lets categorical features with many levels (age, diagnosis group) dominate Euclidean distance.
- We use **K-Means on standardised features** as a contrast: gives interpretable silhouette / Davies-Bouldin curves and a 2D projection.
- We also run **Agglomerative (Ward)** on a 5,000-row sub-sample for an external sanity-check via ARI.
- We use **HDBSCAN** as a density check: it tests whether there are dense pockets in the data instead of forcing every encounter into a cluster.
- **Readmission is excluded from the fit.** Including it would build a supervised classifier disguised as clustering.

## 4. Feature engineering — the slide that matters most (2 min)

This is where most quick projects fail. The seven decisions:

| Variable | Treatment | Why |
|---|---|---|
| `age` | Ordinal → numeric mid-point of decade bucket | The buckets are ordered. Treating them as 10 dummies would let age dominate distance. |
| `A1Cresult`, `max_glu_serum` | Ordinal: not measured / Norm / >7 / >8 | Clinically ordered. "Not measured" is encoded directly in the ordinal level; `a1c_measured` is used for interpretation. |
| `diag_1` | Mapped to 9 ICD-9 groups (Strack 2014) | Raw ICD-9 has hundreds of values. The Strack grouping is the standard for this dataset. |
| `insulin` | three states: none / steady / changed (Up or Down) | The clinically meaningful question is *whether the regimen was modified*, not the direction. |
| `metformin`, `glipizide`, etc. | Excluded from clustering | Highly redundant with `insulin` + `change`; would inflate categorical dimensionality. Available in interpretation overlay. |
| `weight`, `payer_code`, `medical_specialty` | Dropped | High missingness or weak conceptual fit. |
| `readmitted` | **Held out** | Outcome label, used only for overlay. |

## 5. Choosing K — the honest slide (2 min)

- We do not pick K by lookup. We compute three signals and reconcile them:
  1. K-Means **silhouette** (higher is better).
  2. K-Means **Davies-Bouldin** (lower is better).
  3. K-Prototypes **cost** (look for elbow).
- **Finding.** Silhouette stays low and flat (~0.10–0.13) across K = 2..8.
- **Honest interpretation.** This means diabetic encounters do not separate into well-isolated clusters. The data lives on a *continuum of care intensity*. Picking K is therefore partly an interpretability choice.
- We pick the silhouette-maximum within the interpretable range K∈[3,6] → **K = 6**.

## 6. The six phenotypes (3 min)

Show heatmap (each cluster vs. global average, 1.0 = baseline). Walk through the six profiles by feature deviation, not by paraphrasing numbers.

Example walk-through (these are derived dynamically by the script — read the actual ones from the dashboard):

- **baseline diabetes care.** Sits near the global average across every dimension.
- **A1C-unmonitored · low-lab · short-stay.** Light-touch encounters. Almost no clinical monitoring. Lowest readmission rate.
- **Younger · emergency-driven · A1C-monitored · short-stay.** Frequent ER use, short admissions. Diabetes-driven, not circulatory.
- **Elderly · lab-intensive · low-emergency · long-stay.** Long planned admissions; lots of labs, few prior emergencies — the "complex but managed" profile.
- **Elderly · A1C-unmonitored · low-emergency.** Routine elderly admissions where A1C was *not* measured — a possible quality-of-care signal.
- **A1C-monitored · lab-intensive · long-stay.** The most monitored cluster. Highest readmission risk.

## 7. Method agreement and stability (1 min)

Two complementary diagnostics:

- **Stability** (within K-Means, mean pairwise ARI across 5 seeds): high — the algorithm finds the same partition seed after seed.
- **Cross-method agreement** (K-Prototypes vs K-Means; K-Prototypes vs Hierarchical): near zero.

> This is informative, not embarrassing. It tells us the clusters are sensitive to distance assumptions because the dataset is weakly separated. There is no single obvious "true" partition. We chose K-Prototypes as primary because it is the best match for mixed numeric and categorical data.

## 8. Readmission overlay — the payoff (1 min)

- The readmission label was *never* part of the fit.
- Once we look at it per cluster, readmission rates differ. The "A1C-monitored · lab-intensive · long-stay" cluster has the highest readmission share; the "A1C-unmonitored · low-lab · short-stay" cluster has the lowest.
- This is **descriptive, not causal**. The clusters are not designed to predict readmission. The fact that readmission separates them is evidence the phenotypes are coherent.

## 9. App demo (1 min)

Live walk-through of the React dashboard:
- Overview metrics
- Cluster cards with dynamic descriptions
- Diabetes-first heatmap
- Method-agreement matrix (K-Prototypes vs Hierarchical)
- Readmission overlay

## 10. Limitations and Responsible AI (1 min)

- Silhouette ≈ 0.13 → clusters are statistical convenience, not natural separations. Interpretations are probabilistic.
- Data is from 1999–2008. Clinical practice has changed (routine A1C, newer drug classes). Conclusions do **not** generalise to current care.
- Encounters from the same patient are treated as independent — over-weights frequent-flyer patients.
- Cluster membership must not be used for direct clinical decisions.
- The dataset is de-identified but historically known to under-represent some demographic groups — any equity claim would require additional analysis.

## 11. What we would do next (1 min)

- Aggregate to patient-level for a parallel patient-centric phenotype map.
- Apply UMAP for non-linear projection and re-cluster on the embedding.
- Use the diagnosis sequence (`diag_1`, `diag_2`, `diag_3`) jointly via multiple-correspondence analysis.
- Stronger uncertainty analysis: bootstrap confidence intervals for cross-method agreement and sensitivity to different feature sets.
- Compare against a more recent dataset (e.g. MIMIC-IV) to see which phenotypes survive a 20-year gap.
