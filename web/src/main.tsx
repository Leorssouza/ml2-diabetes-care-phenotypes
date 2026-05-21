import React from "react";
import ReactDOM from "react-dom/client";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  Compass,
  Database,
  FlaskConical,
  Github,
  HeartPulse,
  Layers,
  Lightbulb,
  ListChecks,
  Microscope,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
// @ts-ignore: side-effect import for CSS with no type declarations
import "./styles.css";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Overview = {
  rows: number;
  columns: number;
  sampleRows: number;
  clusters: number;
  readmissionRate: number;
  diabetesMedRate: number;
  insulinUseRate: number;
  a1cMeasuredRate: number;
  hierarchicalSampleRows: number;
  clusterAgreementARI: number;
  primaryVsKMeansARI: number;
  stabilityARI: number;
  kSelectionRationale: string;
  exclusions: string;
  source: string;
  methods: string[];
};

type Cluster = {
  cluster: number;
  cluster_name: string;
  encounters: number;
  avg_time_in_hospital: number;
  avg_lab_procedures: number;
  avg_procedures: number;
  avg_medications: number;
  avg_diagnoses: number;
  avg_outpatient: number;
  avg_emergency: number;
  avg_inpatient: number;
  avg_age: number;
  readmission_rate: number;
  insulin_rate: number;
  diabetes_med_rate: number;
  a1c_measured_rate: number;
  medication_change_rate: number;
  metformin_rate: number;
  avg_a1c_level: number;
  top_diagnosis: string;
};

type BootstrapRow = {
  cluster: number;
  size_pct_mean: number;
  size_pct_low: number;
  size_pct_high: number;
  readmission_mean: number;
  readmission_low: number;
  readmission_high: number;
  a1c_mean: number;
  a1c_low: number;
  a1c_high: number;
};

type DashboardData = {
  overview: Overview;
  kScores: Array<{ k: number; silhouette: number; davies_bouldin: number; inertia: number }>;
  kCostKPrototypes: Array<{ k: number; cost: number }>;
  clusters: Cluster[];
  heatmap: Array<Record<string, string | number>>;
  hierarchicalSummary: Array<{
    hierarchical_cluster: number;
    encounters: number;
    avg_time_in_hospital: number;
    avg_lab_procedures: number;
    avg_medications: number;
    avg_diagnoses: number;
    insulin_rate: number;
    diabetes_med_rate: number;
    a1c_measured_rate: number;
    readmission_rate: number;
  }>;
  comparisonMatrix: Array<{
    cluster: number;
    cluster_name: string;
    hierarchical_cluster: number;
    encounters: number;
  }>;
  readmission: Array<{
    cluster: number;
    cluster_name: string;
    readmitted: string;
    encounters: number;
  }>;
  ageDistribution: Array<{
    cluster: number;
    cluster_name: string;
    age: string;
    encounters: number;
  }>;
  clusterExplanations: Array<{ cluster: number; name: string; description: string }>;
  hdbscan: {
    minClusterSize: number;
    sampleSize: number;
    nClusters: number;
    noiseEncounters: number;
    noiseRate: number;
    clusterSizes: Array<{ cluster: number; encounters: number }>;
    interpretation: string;
  };
  bootstrap: { samples: number; perCluster: BootstrapRow[] };
  externalValidation: {
    samples: number;
    nmi_medical_specialty?: number;
    ami_medical_specialty?: number;
    n_with_medical_specialty?: number;
    nmi_admission_type: number;
    ami_admission_type: number;
    nmi_diag_1_group: number;
    ami_diag_1_group: number;
    interpretation: string;
  };
  gammaSweep: Array<{ gamma: string | number; cost: number; ari_vs_primary: number }>;
  pca: {
    explainedVariance: number[];
    points: Array<{ pc1: number; pc2: number; cluster: number; cluster_name: string }>;
    totalSampled: number;
  };
  patientLevel: {
    totalPatients: number;
    totalEncounters: number;
    encountersPerPatientMean: number;
    encountersPerPatientP99: number;
    topDecileEncounterShare: number;
    patientLevelClusters: number;
    patientLevelClusterSizes: Array<{ cluster: number; patients: number }>;
    patientLevelSampleRows: number;
    interpretation: string;
  };
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const palette = [
  "#0f766e",
  "#ca8a04",
  "#2563eb",
  "#dc2626",
  "#7c3aed",
  "#ea580c",
  "#0891b2",
  "#65a30d",
];

const SLIDES = [
  { id: "intro", num: "00", label: "Intro" },
  { id: "question", num: "01", label: "The question" },
  { id: "dataset", num: "02", label: "Dataset" },
  { id: "methods", num: "03", label: "Methods" },
  { id: "features", num: "04", label: "Features" },
  { id: "k-selection", num: "05", label: "Choosing K" },
  { id: "phenotypes", num: "06", label: "The 6 phenotypes" },
  { id: "heatmap", num: "07", label: "Profile heatmap" },
  { id: "pca", num: "08", label: "PCA appendix" },
  { id: "agreement", num: "09", label: "Stability & validation" },
  { id: "readmission", num: "10", label: "Readmission overlay" },
  { id: "patient-level", num: "11", label: "Patient-level view" },
  { id: "limitations", num: "12", label: "Limitations" },
  { id: "next", num: "13", label: "What's next" },
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function percent(value: number, digits = 0) {
  return `${(value * 100).toFixed(digits)}%`;
}

function useDashboardData() {
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    fetch("/data/dashboard.json")
      .then((response) => {
        if (!response.ok) throw new Error(`Failed to load dashboard data: ${response.status}`);
        return response.json();
      })
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Unknown error"));
  }, []);

  return { data, error };
}

function useActiveSlide() {
  const [active, setActive] = React.useState<string>(SLIDES[0].id);
  React.useEffect(() => {
    const slideElements = SLIDES.flatMap((slide) => {
      const el = document.getElementById(slide.id);
      return el ? [{ id: slide.id, el }] : [];
    });

    let frame: number | null = null;

    function updateActiveSlide() {
      frame = null;

      // Use a fixed reading line instead of intersection ratio. Tall slides can
      // have a low visible percentage even while they are the current slide.
      const anchorY = Math.min(window.innerHeight * 0.35, 280);
      let current = slideElements[0]?.id ?? SLIDES[0].id;

      for (const { id, el } of slideElements) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY && rect.bottom > anchorY) {
          current = id;
          break;
        }
        if (rect.top <= anchorY) {
          current = id;
        }
      }

      setActive((previous) => (previous === current ? previous : current));
    }

    function requestUpdate() {
      if (frame === null) frame = window.requestAnimationFrame(updateActiveSlide);
    }

    updateActiveSlide();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    window.addEventListener("hashchange", requestUpdate);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      window.removeEventListener("hashchange", requestUpdate);
    };
  }, []);
  return active;
}

function useKeyboardNav(activeId: string) {
  React.useEffect(() => {
    function handler(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const idx = SLIDES.findIndex((s) => s.id === activeId);
      if (idx < 0) return;

      let target: string | null = null;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === "j") {
        if (idx < SLIDES.length - 1) target = SLIDES[idx + 1].id;
      } else if (e.key === "ArrowLeft" || e.key === "PageUp" || e.key === "k") {
        if (idx > 0) target = SLIDES[idx - 1].id;
      } else if (e.key === "Home") {
        target = SLIDES[0].id;
      } else if (e.key === "End") {
        target = SLIDES[SLIDES.length - 1].id;
      }

      if (target) {
        e.preventDefault();
        document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeId]);
}

// ---------------------------------------------------------------------------
// Generic UI primitives
// ---------------------------------------------------------------------------

function Slide({
  id,
  num,
  eyebrow,
  icon,
  title,
  lead,
  children,
}: {
  id: string;
  num: string;
  eyebrow: string;
  icon: React.ReactNode;
  title: React.ReactNode;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="slide">
      <header className="slide-header">
        <div className="slide-eyebrow">
          {icon}
          <span>{eyebrow}</span>
          <em>· {num}</em>
        </div>
        <h2 className="slide-title">{title}</h2>
        {lead && <p className="slide-lead">{lead}</p>}
      </header>
      <div className="slide-body">{children}</div>
    </section>
  );
}

function Disclosure({
  summary,
  defaultOpen = false,
  children,
  variant = "neutral",
}: {
  summary: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  variant?: "neutral" | "accent";
}) {
  return (
    <details className={`disclosure ${variant}`} open={defaultOpen}>
      <summary>
        <span className="disclosure-marker" aria-hidden="true">
          +
        </span>
        <span className="disclosure-summary">{summary}</span>
      </summary>
      <div className="disclosure-content">{children}</div>
    </details>
  );
}

function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "warning" | "good" | "info";
}) {
  return (
    <div className={`stat tone-${tone}`}>
      <strong>{value}</strong>
      <span className="stat-label">{label}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
}

function Tag({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "good" | "warning" }) {
  return <span className={`tag tone-${tone}`}>{children}</span>;
}

// ---------------------------------------------------------------------------
// Side navigation
// ---------------------------------------------------------------------------

function SideNav() {
  const active = useActiveSlide();
  useKeyboardNav(active);
  return (
    <aside className="side-nav" aria-label="Section navigation">
      <div className="side-nav-brand">
        <HeartPulse size={18} />
        <span>CareFlow Phenotypes</span>
      </div>
      <ol className="side-nav-list">
        {SLIDES.map((slide) => (
          <li key={slide.id} className={active === slide.id ? "is-active" : ""}>
            <a href={`#${slide.id}`}>
              <span className="num">{slide.num}</span>
              <span className="label">{slide.label}</span>
            </a>
          </li>
        ))}
      </ol>
      <div className="side-nav-foot">
        <p className="side-nav-hint" aria-hidden="true">
          Use <kbd>←</kbd> <kbd>→</kbd> to navigate
        </p>
        <div className="side-nav-actions">
          <a
            className="side-nav-action"
            href="https://github.com/Leorssouza/ml2-diabetes-care-phenotypes"
            target="_blank"
            rel="noreferrer"
            aria-label="View source on GitHub"
          >
            <Github size={14} aria-hidden="true" /> GitHub
          </a>
          <button
            type="button"
            className="side-nav-action"
            onClick={() => window.print()}
            aria-label="Print the deck as PDF"
          >
            Print
          </button>
        </div>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Slides
// ---------------------------------------------------------------------------

function IntroSlide({ data }: { data: DashboardData }) {
  return (
    <section id="intro" className="slide intro-slide">
      <div className="intro-frame">
        <div className="intro-eyebrow">
          <Sparkles size={16} />
          <span>ML2 Course Project · NOVA IMS · 2026</span>
        </div>
        <h1 className="intro-title">
          Care<em>Flow</em>
          <br />
          Phenotypes.
        </h1>
        <p className="intro-lead">
          An interactive analysis that uses unsupervised learning to discover{" "}
          <em>operational care phenotypes</em> in 99,340 diabetic hospital encounters, without using
          readmission as supervision.
        </p>
        <div className="intro-meta">
          <Stat label="Encounters" value={formatNumber(data.overview.rows)} />
          <Stat label="Phenotypes" value={String(data.overview.clusters)} />
          <Stat label="Methods" value={String(data.overview.methods.length)} />
          <Stat label="Readmitted" value={percent(data.overview.readmissionRate)} />
        </div>
        <div className="intro-actions">
          <a href="#question" className="intro-cta primary">
            Start the story <ArrowUpRight size={16} />
          </a>
          <a href="#phenotypes" className="intro-cta">
            Skip to results
          </a>
        </div>
        <p className="intro-fineprint">
          Exploratory analytics. Not a clinical decision tool: does not diagnose,
          predict treatment, or make clinical recommendations.
        </p>
      </div>
    </section>
  );
}

function QuestionSlide() {
  return (
    <Slide
      id="question"
      num="01"
      eyebrow="The question"
      icon={<Compass size={16} />}
      title={<>What if we ignore the outcome and look at how care happened?</>}
      lead="Most published work on this dataset predicts readmission. We are asking a different question, and the answer is reusable beyond a single outcome."
    >
      <div className="two-col">
        <div className="card">
          <h4>Default lens</h4>
          <p>
            The UCI Diabetes 130-US Hospitals dataset is famous for <strong>readmission prediction</strong>.
            It is the canonical benchmark. Strack et al. 2014 and dozens of follow-ups.
          </p>
          <p>That answers exactly one question.</p>
        </div>
        <div className="card accent">
          <h4>Our lens</h4>
          <p>
            We hold the outcome out and cluster encounters by <strong>care intensity, prior utilization
            and clinical-monitoring signals</strong>. The clusters that emerge are <em>operational</em>, they
            describe how the care system handled each visit.
          </p>
          <p>That output is reusable for staffing, protocol design, and equity audits, even before any outcome is on the table.</p>
        </div>
      </div>
      <Disclosure summary="Why phenotypes, not predictions?" variant="accent">
        <p>
          A predictor answers one question, locked to its label. A phenotype map is a vocabulary of
          recurring patterns: once it exists, you can overlay <em>any</em> outcome on top: readmission,
          length-of-stay variance, cost-per-encounter, monitoring gaps. We deliberately built the
          general-purpose object first.
        </p>
      </Disclosure>
    </Slide>
  );
}

function DatasetSlide({ data }: { data: DashboardData }) {
  return (
    <Slide
      id="dataset"
      num="02"
      eyebrow="Dataset"
      icon={<Database size={16} />}
      title={<>130 US hospitals, 10 years of diabetic care.</>}
      lead={
        <>
          De-identified hospital encounters, 1999-2008. Each row is a <em>visit</em>, so a patient may appear multiple times.
        </>
      }
    >
      <div className="metric-row">
        <Stat label="Raw encounters" value="101,766" hint="UCI release" />
        <Stat label="After cleanup" value={formatNumber(data.overview.rows)} hint="used in this app" tone="good" />
        <Stat label="Columns" value={String(data.overview.columns)} hint="50 raw → 15 used in fit" />
        <Stat label="Diabetes med rate" value={percent(data.overview.diabetesMedRate)} tone="info" />
        <Stat label="Insulin use rate" value={percent(data.overview.insulinUseRate)} tone="info" />
        <Stat label="A1C measured" value={percent(data.overview.a1cMeasuredRate)} tone="warning" hint="83% never measured" />
      </div>

      <Disclosure summary="What we removed before the fit, and why" variant="accent" defaultOpen>
        <ul className="bulleted">
          <li>
            <strong>Death &amp; hospice discharges</strong> (<code>discharge_disposition_id ∈ {`{`}11, 13, 14, 19, 20, 21{`}`}</code>).
            These patients cannot be readmitted, as leaving them in, pollutes the readmission overlay and
            inflates any "complex / dying" cluster artificially. Same exclusion as Strack et al. (2014).
          </li>
          <li>
            <strong>Gender = Unknown/Invalid</strong> (three rows) .
          </li>
        </ul>
        <p className="muted">{data.overview.exclusions}</p>
      </Disclosure>

      <Disclosure summary="Source and citation">
        <p>
          <strong>Source:</strong> {data.overview.source}.{" "}
          <a href="https://archive.ics.uci.edu/dataset/296/diabetes+130-us+hospitals+for+years+1999-2008" target="_blank" rel="noreferrer">
            UCI Machine Learning Repository <ArrowUpRight size={12} />
          </a>
        </p>
        <p>
          <strong>Reference:</strong> Strack, B., DeShazo, J. P., Gennings, C., Olmo, J. L., Ventura, S.,
          Cios, K. J., &amp; Clore, J. N. (2014). Impact of HbA1c measurement on hospital readmission rates.{" "}
          <em>BioMed Research International</em>.
        </p>
      </Disclosure>
    </Slide>
  );
}

function MethodsSlide({ data }: { data: DashboardData }) {
  return (
    <Slide
      id="methods"
      num="03"
      eyebrow="Why four methods"
      icon={<Layers size={16} />}
      title={<>Why Four Clustering Methods?</>}
      lead="The syllabus asks for two. We use four because one algorithm's structure is a hypothesis until a different distance assumption confirms or contradicts it. Three are partition-based; one is density-based."
    >
      <div className="method-grid four">
        <article className="method-card primary">
          <div className="method-num">01</div>
          <h3>K-Prototypes <Tag tone="good">primary</Tag></h3>
          <p>
            Huang's algorithm: native handling of mixed numeric + categorical features. Avoids the K-Means
            trap where one-hot dummies let categorical features with many levels dominate Euclidean
            distance.
          </p>
          <Disclosure summary="The K-Means + dummies anti-pattern">
            <p>
              If you take age (10 buckets) and ICD-9 group (9 levels) and one-hot them, you have 19
              binary columns. After standardisation each binary column has roughly equal variance,
              so age now has 10× the influence on Euclidean distance as a single numeric feature like
              <code> time_in_hospital</code>. K-Prototypes uses a different cost: Euclidean for numerics,
              simple dissimilarity for categoricals, weighted by γ.
            </p>
          </Disclosure>
          <Disclosure summary="γ sweep: robustness to the numeric/categorical balance">
            <table className="mini-table">
              <thead>
                <tr>
                  <th>γ</th>
                  <th>Cost</th>
                  <th>ARI vs. primary</th>
                </tr>
              </thead>
              <tbody>
                {data.gammaSweep.map((row, i) => (
                  <tr key={i}>
                    <td>{String(row.gamma)}</td>
                    <td>{formatNumber(Math.round(row.cost))}</td>
                    <td>{row.ari_vs_primary.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              ARI vs. primary stays in the 0.61-0.63 range across γ from 0.5 to 4.0. The partition is
              not fragile to this knob. Cost is convex with a soft minimum near γ = 0.5-1.0.
            </p>
          </Disclosure>
        </article>

        <article className="method-card">
          <div className="method-num">02</div>
          <h3>K-Means <Tag>contrast</Tag></h3>
          <p>
            Standardised one-hot features. Used to compute silhouette and Davies-Bouldin curves
            (K-Prototypes does not expose silhouette out of the box) and as a contrast partition.
          </p>
        </article>

        <article className="method-card">
          <div className="method-num">03</div>
          <h3>Agglomerative - Ward <Tag>third view</Tag></h3>
          <p>
            Fitted on a {formatNumber(data.overview.hierarchicalSampleRows)}-row sub-sample (memory cost is
            O(n²)). Provides an external sanity-check via ARI agreement with the primary partition.
          </p>
        </article>

        <article className="method-card">
          <div className="method-num">04</div>
          <h3>HDBSCAN <Tag tone="warning">density check</Tag></h3>
          <p>
            Density-based, does not force every point into a cluster. Sparse regions become
            <em> noise</em>. A direct test of whether the data has natural dense pockets or really is a
            continuum.
          </p>
          <Disclosure summary="What HDBSCAN found">
            <p>
              On a {formatNumber(data.hdbscan.sampleSize)}-row sub-sample with min_cluster_size ={" "}
              {data.hdbscan.minClusterSize}, HDBSCAN identified <strong>{data.hdbscan.nClusters}
              </strong> dense clusters covering <strong>{percent(1 - data.hdbscan.noiseRate)}</strong>
              {" "}of points. The remaining <strong>{percent(data.hdbscan.noiseRate)}</strong> are noise.
            </p>
            <p>{data.hdbscan.interpretation}</p>
          </Disclosure>
        </article>
      </div>

      <Disclosure summary="Why readmission is excluded from every fit" variant="accent">
        <p>
          If <code>readmitted</code> entered the feature matrix, we would be building a supervised
          classifier disguised as clustering. The whole point of asking the phenotype question is to
          generate a <em>label-free</em> structure that can later be cross-referenced against readmission
          (or any other outcome). It only appears as overlay <em>after</em> the clusters exist.
        </p>
      </Disclosure>
    </Slide>
  );
}

function FeaturesSlide() {
  type Row = {
    name: string;
    role: "Numeric" | "Categorical" | "Held out" | "Excluded";
    note: string;
    detail: React.ReactNode;
  };

  const rows: Row[] = [
    {
      name: "age → age_numeric",
      role: "Numeric",
      note: "Mid-point of decade bucket: [60-70) → 65",
      detail: (
        <p>
          The brackets are <em>ordered</em>. Treating them as nominal categories with 10 dummies would
          make age dominate the K-Means Euclidean distance through cardinality.
        </p>
      ),
    },
    {
      name: "A1Cresult → a1c_level",
      role: "Numeric",
      note: "Ordinal: 0 not measured, 1 Norm, 2 >7, 3 >8",
      detail: (
        <p>
          The values are clinically ordered by severity. We also keep <code>a1c_measured</code>
          (binary) for interpretation, <em>whether</em> the test was ordered is itself a phenotype signal:
          83% of encounters in this dataset never had A1C measured.
        </p>
      ),
    },
    {
      name: "max_glu_serum → max_glu_level",
      role: "Numeric",
      note: "Ordinal: 0 not measured, 1 Norm, 2 >200, 3 >300",
      detail: <p>Same logic as A1C.</p>,
    },
    {
      name: "diag_1 → diag_1_group",
      role: "Categorical",
      note: "9 ICD-9 groups via Strack 2014 mapping",
      detail: (
        <p>
          Raw ICD-9 has hundreds of unique values. The Strack grouping is the canonical reduction for this
          dataset: Circulatory (390-459, 785), Respiratory (460-519, 786), Digestive (520-579, 787),
          Diabetes (250.xx), Injury (800-999), Musculoskeletal (710-739), Genitourinary (580-629, 788),
          Neoplasms (140-239), Other (E/V codes + remainder).
        </p>
      ),
    },
    {
      name: "insulin → insulin_status",
      role: "Categorical",
      note: "3 states: none / steady / changed (Up or Down)",
      detail: (
        <p>
          Clinically the meaningful question is <em>whether the regimen was modified</em>, not the
          direction. Collapsing 4 → 3 states reduces categorical cardinality without losing the signal.
        </p>
      ),
    },
    {
      name: "diabetesMed",
      role: "Categorical",
      note: "Yes / No - kept as-is",
      detail: <p>Filters "diabetes pharmacology" vs. "diabetes only on the chart".</p>,
    },
    {
      name: "change",
      role: "Categorical",
      note: "No / Ch - any medication change in the encounter",
      detail: <p>Binary summary of pharmacological turbulence during the visit.</p>,
    },
    {
      name: "8 utilization counts",
      role: "Numeric",
      note: "time_in_hospital, num_lab_procedures, num_procedures, num_medications, number_outpatient, number_emergency, number_inpatient, number_diagnoses",
      detail: (
        <p>
          The core <em>care-intensity</em> signals how much the system was consumed by this encounter
          and what the patient's prior utilization history looked like.
        </p>
      ),
    },
    {
      name: "readmitted",
      role: "Held out",
      note: "Outcome label - never enters the fit",
      detail: <p>Appears only as a descriptive overlay after clustering.</p>,
    },
    {
      name: "weight, payer_code, medical_specialty",
      role: "Excluded",
      note: "97% / 40% / 53% missing",
      detail: <p>Imputing 97%-missing values is fabricating data. Out.</p>,
    },
    {
      name: "22 other drug columns",
      role: "Excluded",
      note: "metformin, glipizide, glyburide, etc.",
      detail: (
        <p>
          Highly redundant with <code>insulin</code> + <code>change</code>. Including them inflates
          categorical cardinality without measurable lift. <code>metformin</code> is kept available for
          the heatmap overlay.
        </p>
      ),
    },
    {
      name: "race, gender",
      role: "Held out",
      note: "Reserved for equity overlay",
      detail: (
        <p>
          Using race as a clustering feature in healthcare is ethically loaded; we keep it out of the fit
          and only as an interpretation overlay if downstream auditing requires it.
        </p>
      ),
    },
  ];

  return (
    <Slide
      id="features"
      num="04"
      eyebrow="Feature engineering"
      icon={<FlaskConical size={16} />}
      title={<>Encoding Care Intensity: Building the Feature Set.</>}
      lead="11 numeric + 4 categorical features in the fit. 
      Each decision has an explanation, click any row to be able to read it."
    >
      <div className="feature-table">
        <div className="feature-table-head">
          <div>Feature</div>
          <div>Role</div>
          <div>Note</div>
          <div className="hide-sm" />
        </div>
        {rows.map((row, i) => (
          <Disclosure
            key={row.name + i}
            summary={
              <span className="feature-row">
                <code>{row.name}</code>
                <Tag tone={row.role === "Held out" ? "warning" : row.role === "Excluded" ? "neutral" : "good"}>
                  {row.role}
                </Tag>
                <span className="feature-note">{row.note}</span>
              </span>
            }
          >
            {row.detail}
          </Disclosure>
        ))}
      </div>

      <Disclosure summary="One-screen summary of the clustering frame" variant="accent">
        <p>
          <strong>11 numeric:</strong> time_in_hospital, num_lab_procedures, num_procedures,
          num_medications, number_outpatient, number_emergency, number_inpatient, number_diagnoses,
          age_numeric, a1c_level, max_glu_level.
        </p>
        <p>
          <strong>4 categorical:</strong> diabetesMed, change, insulin_status, diag_1_group.
        </p>
        <p>
          <strong>Held out for interpretation:</strong> readmitted, race, gender, medical_specialty,
          admission_type_id, a1c_measured.
        </p>
      </Disclosure>
    </Slide>
  );
}

function KSelectionSlide({ data }: { data: DashboardData }) {
  const merged = data.kScores.map((k, i) => ({
    k: k.k,
    silhouette: k.silhouette,
    davies_bouldin: k.davies_bouldin,
    cost: data.kCostKPrototypes[i]?.cost ?? null,
  }));
  return (
    <Slide
      id="k-selection"
      num="05"
      eyebrow="Choosing K"
      icon={<Target size={16} />}
      title={<>Choosing K When Clusters Overlap.</>}
      lead={
        <>
          Three signals: K-Means silhouette, Davies-Bouldin, K-Prototypes cost - reconciled. We picked{" "}
          <strong>K = {data.overview.clusters}</strong> as the silhouette maximum within the interpretable
          range K∈[3,6].
        </>
      }
    >
      <div className="three-col">
        <div className="card">
          <h4>Silhouette (higher better)</h4>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={merged}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d9e5df" />
              <XAxis dataKey="k" stroke="#48645c" />
              <YAxis stroke="#48645c" domain={["dataMin", "dataMax"]} />
              <Tooltip />
              <Line type="monotone" dataKey="silhouette" stroke="#0f766e" strokeWidth={3} dot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <h4>Davies-Bouldin (lower better)</h4>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={merged}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d9e5df" />
              <XAxis dataKey="k" stroke="#48645c" />
              <YAxis stroke="#48645c" domain={["dataMin", "dataMax"]} />
              <Tooltip />
              <Line type="monotone" dataKey="davies_bouldin" stroke="#ca8a04" strokeWidth={3} dot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <h4>K-Prototypes cost (look for elbow)</h4>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={merged}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d9e5df" />
              <XAxis dataKey="k" stroke="#48645c" />
              <YAxis stroke="#48645c" domain={["dataMin", "dataMax"]} />
              <Tooltip />
              <Line type="monotone" dataKey="cost" stroke="#7c3aed" strokeWidth={3} dot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="callout">
        <Lightbulb size={20} />
        <div>
          <strong>The honest finding</strong>
          <p>
            Silhouette stays in <strong>0.10-0.13</strong> across K = 2.8. That means diabetic encounters
            do not separate into well-isolated clusters. The data lives on a <em>continuum</em> of care
            intensity. Picking K becomes partly an interpretability choice, as fewer than 3 is uninformative
            and more than 6 produces redundant micro-segments. Trying to force a higher silhouette would
            mean cherry-picking features that separate well, sacrificing honesty.
          </p>
        </div>
      </div>

      <Disclosure summary="Full rationale (verbatim from the pipeline)" variant="accent">
        <p className="rationale-quote">{data.overview.kSelectionRationale}</p>
      </Disclosure>
    </Slide>
  );
}

function PhenotypesSlide({ data }: { data: DashboardData }) {
  const baseline = {
    avg_time_in_hospital: data.clusters.reduce((s, c) => s + c.avg_time_in_hospital * c.encounters, 0)
      / data.clusters.reduce((s, c) => s + c.encounters, 0),
    avg_medications: data.clusters.reduce((s, c) => s + c.avg_medications * c.encounters, 0)
      / data.clusters.reduce((s, c) => s + c.encounters, 0),
    readmission_rate: data.clusters.reduce((s, c) => s + c.readmission_rate * c.encounters, 0)
      / data.clusters.reduce((s, c) => s + c.encounters, 0),
  };
  return (
    <Slide
      id="phenotypes"
      num="06"
      eyebrow="The 6 phenotypes"
      icon={<BrainCircuit size={16} />}
      title={<>The 6 Phenotypes: Automated Discovery.</>}
      lead="Each cluster's name is built from the dimensions where it deviates most from the global baseline."
    >
      <div className="phenotype-grid">
        {data.clusters.map((cluster, idx) => {
          const explanation = data.clusterExplanations.find((e) => e.cluster === cluster.cluster);
          const ci = data.bootstrap.perCluster.find((b) => b.cluster === cluster.cluster);
          const readmDelta = cluster.readmission_rate - baseline.readmission_rate;
          return (
            <article className="phenotype-card" key={cluster.cluster}>
              <div className="phenotype-head">
                <div
                  className="phenotype-dot"
                  style={{ background: palette[idx % palette.length] }}
                  aria-hidden="true"
                />
                <div className="phenotype-num">P{cluster.cluster}</div>
                <div className="phenotype-count">
                  {formatNumber(cluster.encounters)} encounters
                  {ci && (
                    <span className="ci-tag">
                      {ci.size_pct_low.toFixed(1)}-{ci.size_pct_high.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
              <h3>{cluster.cluster_name}</h3>
              <p className="phenotype-desc">{explanation?.description}</p>

              <div className="phenotype-stats">
                <div>
                  <span>Avg age</span>
                  <strong>{cluster.avg_age.toFixed(0)}y</strong>
                </div>
                <div>
                  <span>Stay</span>
                  <strong>{cluster.avg_time_in_hospital.toFixed(1)}d</strong>
                </div>
                <div>
                  <span>Meds</span>
                  <strong>{cluster.avg_medications.toFixed(0)}</strong>
                </div>
                <div>
                  <span>A1C measured</span>
                  <strong>{percent(cluster.a1c_measured_rate)}</strong>
                  {ci && (
                    <span className="ci">
                      95% CI {percent(ci.a1c_low)}-{percent(ci.a1c_high)}
                    </span>
                  )}
                </div>
                <div>
                  <span>Insulin titrated</span>
                  <strong>{percent(cluster.medication_change_rate)}</strong>
                </div>
                <div className={`readm ${readmDelta > 0.02 ? "high" : readmDelta < -0.02 ? "low" : ""}`}>
                  <span>Readmitted</span>
                  <strong>{percent(cluster.readmission_rate)}</strong>
                  {ci && (
                    <span className="ci">
                      95% CI {percent(ci.readmission_low)}-{percent(ci.readmission_high)}
                    </span>
                  )}
                </div>
              </div>

              <Disclosure summary="Deep dive">
                <ul className="bulleted small">
                  <li>
                    <strong>Top diagnosis group:</strong> {cluster.top_diagnosis}
                  </li>
                  <li>
                    <strong>Lab procedures avg:</strong> {cluster.avg_lab_procedures.toFixed(1)}
                  </li>
                  <li>
                    <strong>Prior emergency visits:</strong> {cluster.avg_emergency.toFixed(2)}
                  </li>
                  <li>
                    <strong>Prior inpatient stays:</strong> {cluster.avg_inpatient.toFixed(2)}
                  </li>
                  <li>
                    <strong>Diagnoses recorded:</strong> {cluster.avg_diagnoses.toFixed(1)}
                  </li>
                  <li>
                    <strong>Insulin use:</strong> {percent(cluster.insulin_rate)} ·{" "}
                    <strong>diabetes med:</strong> {percent(cluster.diabetes_med_rate)}
                  </li>
                </ul>
              </Disclosure>
            </article>
          );
        })}
      </div>

      <Disclosure summary={`Bootstrap confidence intervals (${data.bootstrap.samples} resamples)`} variant="accent">
        <p>
          The 95% intervals shown on each card come from <strong>{data.bootstrap.samples} bootstrap
          resamples</strong> (with replacement) of the clustered sample. Tight intervals (within ~1pp on
          size, ~3pp on readmission rate) tell us the per-cluster statistics are stable enough to
          interpret, the variation between phenotypes is bigger than the sampling noise.
        </p>
      </Disclosure>

      <Disclosure summary="How are these names generated?" variant="accent">
        <p>
          For each cluster, we compute the signed deviation of every numeric feature versus the global
          mean. The three features with the largest absolute deviation become the cluster's name tags
          (<em>e.g. lab-intensive, long-stay, A1C-monitored</em>). Age tier (<em>Younger / Elderly</em>)
          is added if the cluster's mean age is below 50 or at/above 75. The top diagnosis group is
          appended when it is not <em>Circulatory</em> (which dominates the dataset). Identical names get
          a discriminator suffix.
        </p>
        <p>
          The point: <strong>no name is hardcoded before the fit.</strong> If the random seed shuffles
          which centroid sits where, the names follow.
        </p>
      </Disclosure>
    </Slide>
  );
}

function HeatmapSlide({ data }: { data: DashboardData }) {
  const columns = [
    ["insulin", "Insulin"],
    ["diabetes_med", "Diabetes med"],
    ["a1c_measured", "A1C measured"],
    ["med_change", "Insulin titration"],
    ["metformin", "Metformin"],
    ["medications", "Total meds"],
    ["diagnoses", "Diagnoses"],
    ["hospital_stay", "Stay"],
  ] as const;
  return (
    <Slide
      id="heatmap"
      num="07"
      eyebrow="Profile heatmap"
      icon={<Activity size={16} />}
      title={<>Comparative Heatmap: Visualizing Deviations from the Mean.</>}
      lead="Red cells: above average. Blue cells: below average. White: indistinguishable from the dataset baseline."
    >
      <div className="card scrollable">
        <div className="heatmap">
          <div className="heatmap-row header">
            <div>Phenotype</div>
            {columns.map(([, label]) => (
              <div key={label}>{label}</div>
            ))}
          </div>
          {data.heatmap.map((row) => (
            <div className="heatmap-row" key={String(row.cluster)}>
              <div className="cluster-label">{String(row.cluster_name)}</div>
              {columns.map(([key]) => {
                const value = Number(row[key]);
                return (
                  <div className="heat-cell" style={{ background: heatColor(value) }} key={key}>
                    {value.toFixed(2)}×
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="legend-row">
        <span className="legend-swatch" style={{ background: heatColor(1.4) }} /> Above 1.30×
        <span className="legend-swatch" style={{ background: heatColor(1.18) }} /> 1.10-1.30×
        <span className="legend-swatch" style={{ background: heatColor(1) }} /> ~1.00×
        <span className="legend-swatch" style={{ background: heatColor(0.85) }} /> 0.75-0.90×
        <span className="legend-swatch" style={{ background: heatColor(0.5) }} /> Below 0.75×
      </div>

      <Disclosure summary="How to read this matrix in 30 seconds" variant="accent">
        <ol className="bulleted small">
          <li>Pick a row. That's one phenotype.</li>
          <li>Slide your eye along the row. Red = the system did <em>more</em> of that thing for this group; blue = <em>less</em>.</li>
          <li>The "A1C measured" column is the most diagnostic. It splits monitored vs. unmonitored profiles cleanly.</li>
          <li>Combine with the cluster name on the left: it tells you what the algorithm itself flagged as distinctive.</li>
        </ol>
      </Disclosure>
    </Slide>
  );
}

function PCASlide({ data }: { data: DashboardData }) {
  const totalVariance = data.pca.explainedVariance.reduce((a, b) => a + b, 0);
  const points = data.pca.points;
  return (
    <Slide
      id="pca"
      num="08"
      eyebrow="PCA appendix"
      icon={<Sparkles size={16} />}
      title={<>PCA Projection with Low Explained Variance.</>}
      lead={
        <>
          The first two principal components together explain only{" "}
          <strong>{percent(totalVariance)}</strong> of the variance in the standardised feature space.
          The 2D scatter is shown here for completeness, as it visually confirms the silhouette finding,
          rather than illuminating it.
        </>
      }
    >
      <div className="card scrollable">
        <h4>2D PCA projection of {formatNumber(data.pca.totalSampled)} encounters, coloured by phenotype</h4>
        <PCAScatter points={points} clusters={data.clusters} />
      </div>

      <div className="metric-row">
        <Stat label="PC1 explained" value={percent(data.pca.explainedVariance[0])} hint="First component" />
        <Stat label="PC2 explained" value={percent(data.pca.explainedVariance[1])} hint="Second component" />
        <Stat label="Combined" value={percent(totalVariance)} hint="PC1 + PC2" tone="warning" />
        <Stat label="Sampled points" value={formatNumber(data.pca.totalSampled)} />
      </div>

      <Disclosure summary="Why PCA is appendix and not headline" variant="accent" defaultOpen>
        <p>
          Two reasons:
        </p>
        <ol className="bulleted">
          <li>
            <strong>Low explained variance.</strong> Below 25% combined means the projection throws
            away three quarters of the structure. A reader looking at the scatter cannot trust visual
            adjacency as semantic similarity.
          </li>
          <li>
            <strong>Visual overlap matches the silhouette finding.</strong> The clusters bleed into each
            other in the PCA plane because they bleed into each other in the original feature space,
            the data is on a continuum. The plot is consistent with the rest of the analysis; it just
            does not <em>add</em> evidence.
          </li>
        </ol>
        <p>
          We kept it accessible for transparency: a reviewer who asks "did you try PCA?" can see exactly
          what we saw and exactly why we moved the heatmap to the front.
        </p>
      </Disclosure>
    </Slide>
  );
}

function PCAScatter({
  points,
  clusters,
}: {
  points: Array<{ pc1: number; pc2: number; cluster: number; cluster_name: string }>;
  clusters: Cluster[];
}) {
  const minX = Math.min(...points.map((p) => p.pc1));
  const maxX = Math.max(...points.map((p) => p.pc1));
  const minY = Math.min(...points.map((p) => p.pc2));
  const maxY = Math.max(...points.map((p) => p.pc2));
  const padX = (maxX - minX) * 0.05;
  const padY = (maxY - minY) * 0.05;
  const w = 760;
  const h = 380;

  const xScale = (x: number) => ((x - minX + padX) / (maxX - minX + 2 * padX)) * w;
  const yScale = (y: number) => h - ((y - minY + padY) / (maxY - minY + 2 * padY)) * h;

  return (
    <div className="pca-wrap">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="PCA scatter plot of phenotypes">
        {points.map((p, i) => (
          <circle
            key={i}
            cx={xScale(p.pc1)}
            cy={yScale(p.pc2)}
            r={2.4}
            fill={palette[p.cluster % palette.length]}
            opacity={0.55}
          />
        ))}
      </svg>
      <div className="pca-legend">
        {clusters.map((c, i) => (
          <span key={c.cluster} className="pca-legend-item">
            <span
              className="legend-dot"
              style={{ background: palette[i % palette.length] }}
              aria-hidden="true"
            />
            <span className="pca-legend-label">P{c.cluster} · {c.cluster_name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function PatientLevelSlide({ data }: { data: DashboardData }) {
  const p = data.patientLevel;
  return (
    <Slide
      id="patient-level"
      num="11"
      eyebrow="Granularity check"
      icon={<HeartPulse size={16} />}
      title={<>What changes if we cluster <em>patients</em> instead of <em>encounters</em>?</>}
      lead={
        <>
          The encounter-level analysis treats each visit independently. That over-weights frequent-flyer
          patients with many visits. This slide rebuilds the same K-Prototypes clustering at the
          patient level, using the most recent encounter per patient, as a complementary view.
        </>
      }
    >
      <div className="metric-row">
        <Stat label="Total encounters" value={formatNumber(p.totalEncounters)} />
        <Stat label="Unique patients" value={formatNumber(p.totalPatients)} tone="good" />
        <Stat label="Encounters / patient" value={p.encountersPerPatientMean.toFixed(2)} hint={`P99 = ${p.encountersPerPatientP99}`} />
        <Stat
          label="Top decile share"
          value={percent(p.topDecileEncounterShare)}
          hint="of all encounters generated by frequent flyers"
          tone="warning"
        />
      </div>

      <div className="callout">
        <Lightbulb size={20} />
        <div>
          <strong>The frequent-flyer effect</strong>
          <p>
            The top 10% of patients (by visit count) generate{" "}
            <strong>{percent(p.topDecileEncounterShare)}</strong> of all encounters. Encounter-level
            clustering therefore puts roughly half of its emphasis on a small subset of patients with
            unusual care trajectories. That is a real bias, and it is why a patient-level view is
            worth running.
          </p>
        </div>
      </div>

      <div className="card">
        <h4>Patient-level cluster sizes (K = {p.patientLevelClusters})</h4>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={p.patientLevelClusterSizes} margin={{ top: 8, right: 16, bottom: 24, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#d9e5df" />
            <XAxis dataKey="cluster" stroke="#48645c" tickFormatter={(v) => `P${v}`} />
            <YAxis stroke="#48645c" />
            <Tooltip />
            <Bar dataKey="patients" name="Patients">
              {p.patientLevelClusterSizes.map((_, i) => (
                <Cell key={i} fill={palette[i % palette.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <Disclosure summary="How this rebuild works (and what it does not solve)" variant="accent">
        <p>{p.interpretation}</p>
        <p>
          <strong>What it does not solve:</strong> picking the "most recent" encounter discards the
          patient's earlier trajectory. A serious patient-level analysis would either average features
          across the patient's encounters or use sequence-aware methods (e.g. trajectory clustering on
          the diagnosis sequence). This rebuild is a sanity check, not a replacement for the encounter
          view.
        </p>
      </Disclosure>
    </Slide>
  );
}

function AgreementSlide({ data }: { data: DashboardData }) {
  const columns = [...new Set(data.comparisonMatrix.map((item) => item.hierarchical_cluster))].sort(
    (a, b) => a - b,
  );
  const max = Math.max(...data.comparisonMatrix.map((item) => item.encounters));
  const ev = data.externalValidation;

  return (
    <Slide
      id="agreement"
      num="09"
      eyebrow="Stability & validation"
      icon={<Microscope size={16} />}
      title={<>How Stable Are These Phenotypes?</>}
      lead="Three diagnostics: stability under reseeding, cross-method partition agreement, and shared information with held-out variables."
    >
      <div className="metric-row">
        <Stat
          label="K-Means stability"
          value={data.overview.stabilityARI.toFixed(3)}
          hint="Mean pairwise ARI across 5 seeds"
          tone="good"
        />
        <Stat
          label="vs K-Means"
          value={data.overview.primaryVsKMeansARI.toFixed(3)}
          hint="K-Prototypes ARI vs K-Means"
          tone="warning"
        />
        <Stat
          label="vs Hierarchical"
          value={data.overview.clusterAgreementARI.toFixed(3)}
          hint={`On ${formatNumber(data.overview.hierarchicalSampleRows)}-row sub-sample`}
          tone="warning"
        />
        <Stat
          label="HDBSCAN noise rate"
          value={percent(data.hdbscan.noiseRate)}
          hint={`${data.hdbscan.nClusters} dense pockets found`}
          tone="warning"
        />
      </div>

      <div className="card narrative">
        <h4>External validation - NMI / AMI vs. held-out variables</h4>
        <p>
          NMI and AMI measure information shared between cluster labels and a held-out variable.
          AMI corrects for chance agreement (cluster size).
        </p>
        <div className="ext-grid">
          {ev.nmi_medical_specialty !== undefined && (
            <div className="ext-card">
              <span className="ext-label">Medical specialty</span>
              <strong>{ev.nmi_medical_specialty.toFixed(3)}</strong>
              <span className="ext-detail">
                AMI {ev.ami_medical_specialty?.toFixed(3)} · {formatNumber(ev.n_with_medical_specialty ?? 0)} rows
              </span>
              <Tag tone="good">held out</Tag>
            </div>
          )}
          <div className="ext-card">
            <span className="ext-label">Admission type</span>
            <strong>{ev.nmi_admission_type.toFixed(3)}</strong>
            <span className="ext-detail">AMI {ev.ami_admission_type.toFixed(3)}</span>
            <Tag tone="good">held out</Tag>
          </div>
          <div className="ext-card">
            <span className="ext-label">Diag-1 group</span>
            <strong>{ev.nmi_diag_1_group.toFixed(3)}</strong>
            <span className="ext-detail">AMI {ev.ami_diag_1_group.toFixed(3)}</span>
            <Tag tone="neutral">in fit</Tag>
          </div>
        </div>
        <p className="muted">
          <strong>Reading the numbers:</strong> NMI ≈ 0.05 against medical_specialty is small but
          non-zero, meaningful when the variable was never given to the algorithm. AMI is what we
          trust most because it adjusts for chance. The diag_1 column is shown for comparison; it was
          part of the fit, so any agreement there is internal, not external.
        </p>
      </div>

      <div className="two-col">
        <div className="card scrollable">
          <h4>K-Prototypes × Hierarchical contingency</h4>
          <div className="matrix">
            <div className="matrix-row header">
              <div>K-Prototypes phenotype</div>
              {columns.map((column) => (
                <div key={column}>H{column}</div>
              ))}
            </div>
            {data.clusters.map((cluster) => (
              <div className="matrix-row" key={cluster.cluster}>
                <div className="cluster-label">{cluster.cluster_name}</div>
                {columns.map((column) => {
                  const match = data.comparisonMatrix.find(
                    (item) =>
                      item.cluster === cluster.cluster && item.hierarchical_cluster === column,
                  );
                  const value = match?.encounters ?? 0;
                  return (
                    <div
                      className="matrix-cell"
                      style={{ background: matrixColor(value / max) }}
                      key={column}
                    >
                      {value}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="card narrative">
          <h4>What the near-zero ARI is telling us</h4>
          <p>
            ARI of <strong>{data.overview.primaryVsKMeansARI.toFixed(2)}</strong> between K-Prototypes and
            K-Means, and <strong>{data.overview.clusterAgreementARI.toFixed(2)}</strong> against
            Hierarchical, is essentially random-level agreement.
          </p>
          <p>
            That is an important limitation, not a broken result. It supports the central
            finding: the data is on a continuum, and different distance assumptions surface
            different decompositions of it. There is no single obvious partition.
          </p>
          <p>
            We chose K-Prototypes as primary because it does not penalise the categorical features
            unfairly, but the K-Means and Hierarchical partitions are equally legitimate views of the
            same continuum.
          </p>

          <Disclosure summary="What stability ARI = 0.749 means">
            <p>
              We re-ran K-Means with five different random seeds and computed pairwise ARI between
              every pair (10 pairs). The mean is 0.749 - high. So the algorithm is consistent with
              itself; it just doesn't agree with K-Prototypes or Ward.
            </p>
          </Disclosure>
        </div>
      </div>
    </Slide>
  );
}

function ReadmissionSlide({ data }: { data: DashboardData }) {
  const grouped: Record<string, { cluster_name: string; NO: number; ">30": number; "<30": number; total: number }> = {};
  data.readmission.forEach((row) => {
    const key = String(row.cluster);
    grouped[key] = grouped[key] || {
      cluster_name: row.cluster_name,
      NO: 0,
      ">30": 0,
      "<30": 0,
      total: 0,
    };
    grouped[key][row.readmitted as "NO" | ">30" | "<30"] = row.encounters;
    grouped[key].total += row.encounters;
  });
  const stacked = Object.entries(grouped).map(([cluster, v]) => ({
    cluster,
    cluster_name: v.cluster_name,
    no: v.NO / v.total,
    over30: v[">30"] / v.total,
    under30: v["<30"] / v.total,
  }));

  return (
    <Slide
      id="readmission"
      num="10"
      eyebrow="Readmission overlay"
      icon={<BarChart3 size={16} />}
      title={<>Methodological Triangulation: Stability & Partition Agreement</>}
      lead="That's evidence the phenotypes are coherent and not a causal claim."
    >
      <div className="card">
        <ResponsiveContainer width="100%" height={420}>
          <BarChart data={stacked} margin={{ top: 8, right: 16, bottom: 80, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#d9e5df" />
            <XAxis
              dataKey="cluster_name"
              stroke="#48645c"
              interval={0}
              angle={-22}
              textAnchor="end"
              height={120}
              tick={{ fontSize: 11 }}
            />
            <YAxis stroke="#48645c" tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} />
            <Tooltip formatter={(v) => percent(Number(v), 1)} />
            <Legend />
            <Bar dataKey="no" stackId="r" name="Not readmitted" fill="#0f766e" />
            <Bar dataKey="over30" stackId="r" name="Readmitted >30 days" fill="#ca8a04" />
            <Bar dataKey="under30" stackId="r" name="Readmitted <30 days" fill="#dc2626" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <Disclosure summary="Why this is descriptive, not predictive" variant="accent">
        <p>
          The clusters were not designed to predict readmission. We are not claiming that monitoring A1C
          <em> causes</em> higher readmission, or that short-stay encounters <em>cause</em> lower
          readmission.
        </p>
        <p>
          What this overlay does say is: the phenotype labels we generated <em>without seeing the
          outcome</em> nonetheless segment the dataset by outcome. That is evidence the phenotypes are
          coherent. They capture something real about how care happened, not arbitrary.
        </p>
        <p>
          A real predictive use case would need: time-to-readmission survival modelling, hospital-level
          fixed effects, propensity-score matching for confounding. None of that is in scope here.
        </p>
      </Disclosure>
    </Slide>
  );
}

function LimitationsSlide() {
  return (
    <Slide
      id="limitations"
      num="12"
      eyebrow="Limitations & responsible AI"
      icon={<ShieldCheck size={16} />}
      title={<>Where This Analysis Breaks Down.</>}
      lead="Listing limitations here, not in a footnote, because the project is portfolio-public."
    >
      <ul className="limitation-list">
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Silhouette ≈ 0.13.</strong> Clusters are statistical convenience, not natural
            separations. Any interpretation is probabilistic, not deterministic.
          </div>
        </li>
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Data is from 1999-2008.</strong> Clinical practice has changed: routine A1C
            measurement, newer drug classes, electronic-record interoperability. None of the conclusions
            generalise to current care.
          </div>
        </li>
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Encounters from the same patient are independent rows.</strong> Frequent-flyer
            patients are over-weighted relative to a true patient-level analysis.
          </div>
        </li>
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Cluster membership must not inform clinical decisions.</strong> The phenotypes can
            inform <em>operations</em>, like staffing, protocol design, monitoring audits. They cannot
            inform treatment.
          </div>
        </li>
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Dataset is de-identified but historically known to under-represent some demographic
            groups.</strong> Any equity claim would need additional analysis.
          </div>
        </li>
        <li>
          <AlertTriangle size={18} />
          <div>
            <strong>Readmission overlay is descriptive, not causal.</strong> Phenotype-level differences
            cannot be read as treatment effects.
          </div>
        </li>
      </ul>
    </Slide>
  );
}

function NextStepsSlide() {
  return (
    <Slide
      id="next"
      num="13"
      eyebrow="What's next"
      icon={<ListChecks size={16} />}
      title={<>Five extensions a follow-up project would tackle.</>}
      lead="The current pipeline is the minimum viable phenotype map. Each item below is a thesis-sized question."
    >
      <ol className="next-list">
        <li>
          <strong>Patient-level phenotype map.</strong> Aggregate to one row per patient and rebuild,
          then compare encounter-level vs. patient-level structure. Different abstractions surface
          different questions.
        </li>
        <li>
          <strong>UMAP-then-cluster.</strong> Project to a 2D non-linear embedding first, cluster on the
          embedding. Lets us see whether the continuum has any hidden manifold structure that Euclidean
          distance misses.
        </li>
        <li>
          <strong>Joint MCA on diag_1, diag_2, diag_3.</strong> Multiple correspondence analysis treats
          the diagnostic <em>sequence</em> as a single object instead of throwing diag_2 and diag_3 away.
        </li>
        <li>
          <strong>Broader uncertainty analysis.</strong> Extend the existing bootstrap intervals beyond
          cluster size and readmission rate to cross-method agreement and feature-set sensitivity.
        </li>
        <li>
          <strong>Replicate on MIMIC-IV.</strong> A modern dataset (MIT, 2008-2019) see which
          phenotypes survive a 20-year gap and which were artefacts of older clinical practice.
        </li>
      </ol>

      <Disclosure summary="If this were a thesis, the central question would be…" variant="accent">
        <p>
          <em>Are operational care phenotypes stable across time, hospital, and clinical practice
          regime?</em> The Strack 2014 dataset is one snapshot. MIMIC-IV is another. A research
          contribution would be a method for <strong>cross-cohort phenotype matching</strong>, given
          two phenotype maps from different periods, can we identify which clusters describe the same
          underlying care pattern? That is a real open problem in healthcare unsupervised learning.
        </p>
      </Disclosure>
    </Slide>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-grid">
        <div>
          <div className="footer-brand">
            <HeartPulse size={18} /> CareFlow Phenotypes
          </div>
          <p className="footer-tag">
            ML2 In-Class Unsupervised Learning Project · NOVA IMS · 2026.
          </p>
        </div>

        <div>
          <strong>Code &amp; data</strong>
          <ul>
            <li>
              <a href="https://github.com/Leorssouza/ml2-diabetes-care-phenotypes" target="_blank" rel="noreferrer">
                GitHub repo <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://archive.ics.uci.edu/dataset/296/diabetes+130-us+hospitals+for+years+1999-2008"
                target="_blank"
                rel="noreferrer"
              >
                UCI dataset page <ArrowUpRight size={12} />
              </a>
            </li>
            <li>
              <a
                href="https://onlinelibrary.wiley.com/doi/10.1155/2014/781670"
                target="_blank"
                rel="noreferrer"
              >
                Strack et al. 2014 <ArrowUpRight size={12} />
              </a>
            </li>
          </ul>
        </div>

        <div>
          <strong>Stack</strong>
          <ul>
            <li>Python 3.14 · scikit-learn · kmodes</li>
            <li>React 19 · Vite · Recharts</li>
            <li>UCI Diabetes 130-US Hospitals (101,766 rows)</li>
          </ul>
        </div>

        <div>
          <strong>About this project</strong>
          <p className="footer-about">
            In-class assignment for the ML2 (Machine Learning II) course at NOVA Information Management
            School. The dataset, methods, and findings are exploratory and aimed at teaching unsupervised
            learning rigour on real healthcare data.
          </p>
        </div>
      </div>
      <div className="footer-fineprint">
        Exploratory analytics, not a clinical decision tool. Does not diagnose, predict
        treatment, or make recommendations.
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// Color helpers
// ---------------------------------------------------------------------------

function heatColor(value: number) {
  if (value >= 1.35) return "rgba(220, 38, 38, 0.78)";
  if (value >= 1.12) return "rgba(202, 138, 4, 0.7)";
  if (value <= 0.75) return "rgba(15, 118, 110, 0.7)";
  if (value <= 0.9) return "rgba(37, 99, 235, 0.42)";
  return "rgba(255, 255, 255, 0.85)";
}

function matrixColor(intensity: number) {
  if (intensity > 0.72) return "rgba(15, 118, 110, 0.82)";
  if (intensity > 0.42) return "rgba(15, 118, 110, 0.58)";
  if (intensity > 0.18) return "rgba(202, 138, 4, 0.42)";
  if (intensity > 0.04) return "rgba(37, 99, 235, 0.22)";
  return "rgba(255, 255, 255, 0.76)";
}

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

function App() {
  const { data, error } = useDashboardData();

  if (error) {
    return (
      <main className="page">
        <div className="error">{error}</div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page">
        <div className="loading">Loading CareFlow Phenotypes…</div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <SideNav />
      <main className="deck">
        <IntroSlide data={data} />
        <QuestionSlide />
        <DatasetSlide data={data} />
        <MethodsSlide data={data} />
        <FeaturesSlide />
        <KSelectionSlide data={data} />
        <PhenotypesSlide data={data} />
        <HeatmapSlide data={data} />
        <PCASlide data={data} />
        <AgreementSlide data={data} />
        <ReadmissionSlide data={data} />
        <PatientLevelSlide data={data} />
        <LimitationsSlide />
        <NextStepsSlide />
        <Footer />
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
