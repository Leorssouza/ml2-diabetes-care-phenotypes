# CareFlow Phenotypes

> **Operational care phenotypes in 99,340 diabetic hospital encounters** — discovered without using readmission as supervision.
>
> ML2 In-Class Unsupervised Learning Project · NOVA Information Management School · 2026.

[![CI](https://github.com/Leorssouza/ml2-diabetes-care-phenotypes/actions/workflows/ci.yml/badge.svg)](https://github.com/Leorssouza/ml2-diabetes-care-phenotypes/actions/workflows/ci.yml)

---

## TL;DR

The UCI Diabetes 130-US Hospitals dataset (1999–2008) is mostly used in the literature for **readmission prediction**. This project asks a different question: *if we hold the outcome label out, can we discover recurring patterns of how the care system handled each encounter?*

**Answer.** Six interpretable operational care phenotypes emerge — but the data lives on a *continuum*, not in well-isolated clusters. We say so explicitly, with the diagnostics to back it up.

The deliverable is an interactive deck-style web app that walks through the analysis end-to-end, with every methodological decision exposed (and collapsible).

---

## What's inside

| | |
|---|---|
| **Dataset** | UCI Diabetes 130-US Hospitals (1999–2008), 101,766 encounters, 50 columns |
| **After cleanup** | 99,340 encounters (death/hospice and invalid-gender removed, following Strack et al. 2014) |
| **Methods** | K-Prototypes (primary, mixed-type), K-Means (contrast), Agglomerative Ward (third view), HDBSCAN (density check) |
| **K selection** | Silhouette + Davies-Bouldin + K-Prototypes cost — reconciled within K∈[3,6]. Chose **K = 6**. |
| **Stability** | 200-resample bootstrap CIs on cluster sizes and per-cluster readmission rates |
| **External validation** | NMI / AMI vs. held-out variables (medical_specialty, admission_type) |
| **Granularity check** | Patient-level rebuild as a complementary view |

---

## The deck (web app)

The app is the presentation. Every slide has a lead, a visual, and collapsible disclosures with the deeper explanation.

```bash
cd web
npm install
npm run dev
```

Navigate with `←` / `→` (or scroll).

Slide order:
1. The question
2. Dataset & cleanup
3. Why four methods
4. Feature engineering (12-row table, every decision expandable)
5. Choosing K — silhouette / DB / cost reconciled, plus γ sweep
6. The 6 phenotypes — names and descriptions are derived from the centroid, not hardcoded
7. Profile heatmap (cluster vs. global baseline)
8. **PCA appendix** — yes we tried, here's why it's not the headline
9. Stability & external validation
10. Readmission overlay (held out from the fit)
11. Patient-level perspective (granularity check)
12. Limitations & responsible AI
13. What's next

---

## Repo layout

```text
ml2-diabetes-care-phenotypes/
├── data/raw/diabetes_130_us_hospitals/   # original UCI files
├── notebooks/
│   └── 01_diabetes_care_phenotypes.ipynb # EDA + clustering walkthrough
├── presentation/
│   └── outline.md                        # 15-min talk script
├── scripts/
│   └── build_dashboard_data.py           # full pipeline → web/public/data/dashboard.json
├── src/
│   ├── data.py                           # load + cleanup
│   └── features.py                       # ordinal age / A1C / glu, ICD-9 grouping, insulin status
├── tests/                                # pytest unit tests for features and cleanup
├── web/                                  # React + Vite + TypeScript deck
└── requirements.txt                      # pinned Python deps
```

---

## Running locally

### Setup (first time)

```bash
# 1. Clone the repo
git clone https://github.com/Leorssouza/ml2-diabetes-care-phenotypes.git
cd ml2-diabetes-care-phenotypes

# 2. Download the UCI dataset (~18 MB, not committed to git)
bash scripts/download_data.sh

# 3. Python environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 4. Web environment
cd web && npm install && cd ..
```

### Build the dashboard JSON

```bash
source .venv/bin/activate
python scripts/build_dashboard_data.py
```

Takes ~5–8 minutes (K-Prototypes evaluation across K = 2..8, plus HDBSCAN, bootstrap, gamma sweep, patient-level rebuild). Output: `web/public/data/dashboard.json`.

### Launch the deck

```bash
cd web
npm install
npm run dev
```

### Run the notebook

```bash
source .venv/bin/activate
jupyter notebook notebooks/01_diabetes_care_phenotypes.ipynb
```

### Run tests

```bash
pytest tests/ -q
```

---

## Methodological highlights

### Honest K selection

Silhouette stays in **0.10–0.13** across K = 2..8. The interpretation in the deck is explicit:

> Diabetic encounters do not separate into well-isolated clusters. The data lives on a continuum of care intensity. Picking K is partly an interpretability choice, not a mathematical one.

This honesty is corroborated by:

- **HDBSCAN** finding many small dense pockets and ~14% noise — consistent with continuum, inconsistent with crisp partitions.
- **Cross-method ARI ≈ 0** between K-Prototypes / K-Means / Hierarchical — different distance assumptions surface different decompositions.
- **Within-K-Means stability ARI = 0.749** across 5 seeds — the algorithm is consistent with itself, just not with others.

### Dynamic cluster naming

No name is hardcoded before the fit. Each cluster's name is generated from the three feature dimensions where it deviates most from the global baseline (e.g. `Elderly · lab-intensive · low-emergency · long-stay`). If the random seed shuffles which centroid sits where, the names follow.

### Why readmission is held out

If `readmitted` entered the feature matrix, the project would be a supervised classifier disguised as clustering. Holding it out generates a label-free phenotype map that can be cross-referenced against any outcome. The overlay slide shows the rates differ between phenotypes — descriptive evidence the phenotypes are coherent, not a causal claim.

---

## Limitations (also stated in the deck)

- Silhouette ≈ 0.13 → clusters are statistical convenience, not natural separations.
- Data is from 1999–2008 — clinical practice has changed (routine A1C, newer drug classes); conclusions do not generalise to current care.
- Encounters from the same patient are independent rows — over-weights frequent flyers (top decile generates ~46% of encounters).
- Cluster membership must not inform clinical decisions. Operations: yes. Diagnosis or treatment: no.

---

## Citations

- Strack, B., DeShazo, J. P., Gennings, C., Olmo, J. L., Ventura, S., Cios, K. J., & Clore, J. N. (2014). *Impact of HbA1c measurement on hospital readmission rates: analysis of 70,000 clinical database patient records.* BioMed Research International.
- UCI Machine Learning Repository: [Diabetes 130-US Hospitals 1999-2008](https://archive.ics.uci.edu/dataset/296/diabetes+130-us+hospitals+for+years+1999-2008).
- Huang, Z. (1998). *Extensions to the k-means algorithm for clustering large data sets with categorical values.* Data Mining and Knowledge Discovery, 2(3), 283–304.
- Campello, R. J. G. B., Moulavi, D., & Sander, J. (2013). *Density-based clustering based on hierarchical density estimates.* PAKDD.

---

## License

Educational/exploratory use. **Not** a clinical decision tool — does not diagnose, predict treatment, or make clinical recommendations.
