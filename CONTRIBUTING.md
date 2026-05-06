# Contributing — Group L workflow

> Internal guide for the ML2 group. The instructor will review the repo's commit history, so we want it clean and per-person attribution to be visible.

## Setup (do once, on each contributor's machine)

```bash
git clone https://github.com/Leorssouza/ml2-diabetes-care-phenotypes.git
cd ml2-diabetes-care-phenotypes
bash scripts/download_data.sh
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
cd web && npm install && cd ..
```

Set your git identity once (so commits are attributed to *you*, not someone else):

```bash
git config user.name  "Your Name"
git config user.email "your-github-email@example.com"
```

## Branching & commits

```bash
# Always start from up-to-date main:
git checkout main
git pull

# Make a topic branch for whatever you're working on:
git checkout -b feat/your-thing      # or fix/, docs/, etc.

# Work, commit small chunks:
git add <specific files>
git commit -m "short, present-tense message"

# Push your branch:
git push -u origin feat/your-thing
```

Open a Pull Request against `main` on GitHub. After review (or self-merge for small things) → merge.

**Do not commit:**
- `data/raw/diabetes_130_us_hospitals/diabetic_data.csv` (already in `.gitignore`)
- `.venv/`, `node_modules/`, `__pycache__/` (already ignored)
- Editor settings (`.vscode/`, `.idea/`)

**Always commit:**
- `web/public/data/dashboard.json` after re-running the pipeline (it's an artefact but kept in-repo so the deck loads without running Python).

## Running the pipeline

```bash
source .venv/bin/activate
python scripts/build_dashboard_data.py     # ~5–8 minutes
```

## Running the deck

```bash
cd web && npm run dev
# Open http://localhost:5173/
```

## Running tests

```bash
pytest tests/ -q
```

CI runs the same pytest + `npm run build` on every push and PR.

## Areas where extra commits would help (suggestions)

The pipeline and deck are functional. If you want to add commits that visibly contribute, here are bite-sized ideas:

- **Improve a slide's narrative.** Edit `web/src/main.tsx` (Slide components) and `presentation/outline.md`. Look for any slide where the lead text feels weak and rewrite it.
- **Add a feature to the heatmap or chart.** E.g. tooltips on the heatmap cells, an alternative colour scale.
- **Extend tests.** `tests/test_features.py` covers the basics — add cases for `engineer_features` end-to-end, edge ICD-9 codes, etc.
- **Sensitivity analyses in the notebook.** `notebooks/01_diabetes_care_phenotypes.ipynb` has the EDA — add a section that re-runs the clustering with a different sample size or random seed and compares results.
- **Documentation.** Translate the deck content to Portuguese; expand `presentation/outline.md` with speaker notes for each member's section.

Pick a slice, branch, commit, PR. Even three small clean commits per person look healthier than one giant one.

## Presentation logistics

- Date: TBD (one of 21/22/28/29 May 2026).
- Length: 15 minutes + Q&A.
- Outline / fala: `presentation/outline.md`.
- Decide who presents which block. Ideally split across 2-3 people.
