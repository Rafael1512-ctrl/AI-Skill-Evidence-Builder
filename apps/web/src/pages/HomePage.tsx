import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  type FileSearch,
  Quote,
  Scale,
  ShieldCheck,
  UserRoundSearch,
} from 'lucide-react';

import { PublicHeader } from '../components/PublicHeader.js';
import { useAuth } from '../lib/auth.js';

type Mode = 'job-seeker' | 'hrd';

interface Criterion {
  label: string;
  weight: number;
  status: 'FOUND' | 'UNCERTAIN' | 'NOT_FOUND';
  quote: string | null;
}

/** Illustrative demo data only — clearly labelled as a sample, never presented as a real person. */
const DEMO: Record<Mode, { title: string; source: string; criteria: Criterion[] }> = {
  hrd: {
    title: 'Contoh: Backend Engineer',
    source: 'cv-contoh.pdf',
    criteria: [
      {
        label: 'Pengalaman Node.js',
        weight: 40,
        status: 'FOUND',
        quote: 'Membangun layanan API Node.js untuk sistem pembayaran internal.',
      },
      {
        label: 'PostgreSQL',
        weight: 35,
        status: 'UNCERTAIN',
        quote: 'Familiar dengan database relasional.',
      },
      { label: 'Sertifikasi Cloud', weight: 25, status: 'NOT_FOUND', quote: null },
    ],
  },
  'job-seeker': {
    title: 'Contoh: Audit ATS',
    source: 'cv-saya.pdf',
    criteria: [
      {
        label: 'Ringkasan profesional',
        weight: 30,
        status: 'FOUND',
        quote: 'Software engineer dengan fokus pada sistem backend.',
      },
      {
        label: 'Kata kunci peran',
        weight: 40,
        status: 'UNCERTAIN',
        quote: 'Mengerjakan berbagai proyek aplikasi.',
      },
      { label: 'Bagian pendidikan', weight: 30, status: 'NOT_FOUND', quote: null },
    ],
  },
};

const POINTS: Record<Criterion['status'], number> = { FOUND: 100, UNCERTAIN: 50, NOT_FOUND: 0 };

const STATUS_STYLE: Record<Criterion['status'], { label: string; className: string }> = {
  FOUND: {
    label: 'FOUND',
    className:
      'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)]',
  },
  UNCERTAIN: {
    label: 'UNCERTAIN',
    className:
      'border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]',
  },
  NOT_FOUND: {
    label: 'NOT_FOUND',
    className:
      'border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] text-[var(--color-content-muted)]',
  },
};

const STAGES = ['Ekstraksi teks', 'Kutipan diverifikasi', 'Skor deterministik'] as const;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(media.matches);
    const listener = () => setReduced(media.matches);
    media.addEventListener?.('change', listener);
    return () => media.removeEventListener?.('change', listener);
  }, []);
  return reduced;
}

/**
 * Interactive "evidence pipeline" stage: shows how a CV becomes grounded quotes and a reproducible
 * score. Auto-advances through stages unless the visitor prefers reduced motion.
 */
function EvidencePipeline() {
  const [mode, setMode] = useState<Mode>('hrd');
  const [stage, setStage] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  const demo = DEMO[mode];

  useEffect(() => {
    if (reducedMotion) {
      setStage(STAGES.length - 1);
      return;
    }
    setStage(0);
    const timer = window.setInterval(() => {
      setStage((current) => (current + 1) % STAGES.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [mode, reducedMotion]);

  const score = useMemo(() => {
    const total = demo.criteria.reduce((sum, item) => sum + item.weight, 0);
    return Math.round(
      demo.criteria.reduce((sum, item) => sum + POINTS[item.status] * (item.weight / total), 0),
    );
  }, [demo]);

  return (
    <figure
      aria-label="Simulasi alur bukti: dari CV menjadi kutipan terverifikasi dan skor deterministik"
      className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[var(--color-content-muted)]">
          <span className="h-2 w-2 rounded-full bg-[var(--color-brand)] animate-beacon" />
          {demo.source}
        </div>
        <div
          role="group"
          aria-label="Pilih simulasi"
          className="flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-0.5 text-[11px] font-medium"
        >
          {(
            [
              ['hrd', 'Mode HRD'],
              ['job-seeker', 'Mode Kandidat'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`rounded px-2.5 py-1 transition-colors ${
                mode === value
                  ? 'bg-[var(--color-content)] text-[var(--color-surface)]'
                  : 'text-[var(--color-content-muted)] hover:text-[var(--color-content)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ol className="grid grid-cols-3 border-b border-[var(--color-border-subtle)] text-[11px]">
        {STAGES.map((label, index) => (
          <li
            key={label}
            aria-current={stage === index ? 'step' : undefined}
            className={`flex items-center gap-1.5 px-3 py-2 transition-colors ${
              index <= stage
                ? 'text-[var(--color-content)]'
                : 'text-[var(--color-content-muted)] opacity-60'
            } ${index > 0 ? 'border-l border-[var(--color-border-subtle)]' : ''}`}
          >
            <span
              className={`font-mono-tabular grid h-4 w-4 place-items-center rounded-sm text-[10px] ${
                index <= stage
                  ? 'bg-[var(--color-brand)] text-[var(--color-brand-contrast)]'
                  : 'border border-[var(--color-border-strong)]'
              }`}
            >
              {index + 1}
            </span>
            <span className="truncate font-medium">{label}</span>
          </li>
        ))}
      </ol>

      <div className="relative p-4 sm:p-5">
        {stage === 0 && !reducedMotion ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[var(--color-brand)]/15 to-transparent animate-scan-sweep"
          />
        ) : null}

        <p className="text-xs font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
          {demo.title}
        </p>

        <ul className="mt-3 flex flex-col gap-2.5">
          {demo.criteria.map((item, index) => {
            const style = STATUS_STYLE[item.status];
            const visible = stage >= 1 || reducedMotion;
            return (
              <li
                key={`${mode}-${item.label}`}
                className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3"
                style={{ transitionDelay: `${index * 80}ms` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{item.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] text-[var(--color-content-muted)]">
                      bobot {item.weight}%
                    </span>
                    <span
                      className={`font-mono-tabular rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-opacity duration-500 ${style.className} ${
                        visible ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      {style.label}
                    </span>
                  </span>
                </div>
                <div
                  className={`grid transition-all duration-500 ${
                    visible ? 'mt-2 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    {item.quote ? (
                      <p className="citation-quote text-xs leading-5 text-[var(--color-content-muted)]">
                        “{item.quote}”
                      </p>
                    ) : (
                      <p className="text-xs leading-5 text-[var(--color-content-muted)] italic">
                        Tidak ada bukti di dokumen — dilaporkan apa adanya, bukan dikarang.
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div
          className={`mt-4 flex items-end justify-between gap-4 rounded-lg border border-dashed border-[var(--color-border-strong)] p-3 transition-opacity duration-500 ${
            stage >= 2 || reducedMotion ? 'opacity-100' : 'opacity-40'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
              Rumus transparan
            </p>
            <p className="font-mono-tabular mt-1 truncate text-[11px] text-[var(--color-content-muted)]">
              Σ (poin × bobot) · FOUND 100 / UNCERTAIN 50 / NOT_FOUND 0
            </p>
          </div>
          <p className="font-mono-tabular shrink-0 text-3xl font-semibold tracking-tight">
            {stage >= 2 || reducedMotion ? score : '··'}
            <span className="text-sm font-normal text-[var(--color-content-muted)]">/100</span>
          </p>
        </div>
      </div>
      <figcaption className="border-t border-[var(--color-border-subtle)] px-4 py-2 text-[11px] text-[var(--color-content-muted)]">
        Data simulasi untuk ilustrasi. Skor dihitung mesin aturan, bukan oleh AI.
      </figcaption>
    </figure>
  );
}

interface RoleCardProps {
  role: Mode;
  signedIn: boolean;
  icon: typeof FileSearch;
  eyebrow: string;
  title: string;
  description: string;
  features: readonly string[];
}

function RoleCard({
  role,
  signedIn,
  icon: Icon,
  eyebrow,
  title,
  description,
  features,
}: RoleCardProps) {
  const destination = signedIn
    ? `/dashboard/${role}`
    : `/signin?next=${encodeURIComponent(`/dashboard/${role}`)}`;

  return (
    <article className="group flex flex-col rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-6 transition-colors hover:border-[var(--color-border-strong)]">
      <div className="flex items-center justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] text-[var(--color-brand-ink)]">
          <Icon aria-hidden className="h-5 w-5" />
        </span>
        <span className="font-mono-tabular text-[11px] tracking-wide text-[var(--color-content-muted)] uppercase">
          {eyebrow}
        </span>
      </div>
      <h3 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-[var(--color-content-muted)]">{description}</p>
      <ul className="mt-5 flex flex-1 flex-col gap-2.5 border-t border-[var(--color-border-subtle)] pt-5">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5 text-sm">
            <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-brand)]" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <Link
        to={destination}
        className="mt-6 inline-flex items-center justify-between gap-2 rounded-lg bg-[var(--color-content)] px-4 py-3 text-sm font-semibold text-[var(--color-surface)] transition-colors hover:bg-[var(--color-brand-strong)]"
      >
        {signedIn ? `Masuk ${title}` : `Pilih ${title}`}
        <ArrowRight
          aria-hidden
          className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </article>
  );
}

const PRINCIPLES = [
  {
    icon: Quote,
    index: '01',
    title: 'Kutipan dulu, kesimpulan kemudian',
    detail:
      'Setiap temuan wajib membawa kutipan dari dokumen. Kutipan yang tidak bisa ditemukan di sumber otomatis dibuang.',
  },
  {
    icon: Scale,
    index: '02',
    title: 'Skor dihitung aturan, bukan model',
    detail:
      'AI hanya mengekstrak bukti. Peringkat dihitung mesin deterministik yang dapat direproduksi dari data tersimpan.',
  },
  {
    icon: ShieldCheck,
    index: '03',
    title: 'Tidak ada fakta karangan',
    detail:
      'Peningkatan CV hanya merapikan bahasa. Tidak ada pengalaman, angka, atau sertifikasi baru yang ditambahkan.',
  },
] as const;

export function HomePage() {
  const { status } = useAuth();
  const signedIn = status === 'signed-in';

  return (
    <div className="min-h-dvh bg-[var(--color-surface)]">
      <PublicHeader />

      <main>
        <section className="relative overflow-hidden border-b border-[var(--color-border-subtle)]">
          <div
            aria-hidden
            className="dossier-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
            <div>
              <p className="animate-reveal-1 font-mono-tabular inline-flex items-center gap-2 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] px-2.5 py-1 text-[11px] font-medium tracking-wide text-[var(--color-content-muted)] uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
                Evidence before assumption
              </p>
              <h1 className="animate-reveal-2 mt-6 max-w-3xl text-4xl leading-[1.05] font-semibold tracking-[-0.035em] sm:text-6xl">
                Bangun karier dengan CV yang{' '}
                <span className="font-editorial font-normal italic text-[var(--color-brand-ink)]">
                  diperkuat AI.
                </span>
              </h1>
              <p className="animate-reveal-3 mt-6 max-w-xl text-base leading-7 text-[var(--color-content-muted)] sm:text-lg">
                Audit dan rapikan CV tanpa fakta karangan. Saring puluhan kandidat dengan kutipan
                bukti per kriteria. Satu akun, satu dompet kredit, dua workspace.
              </p>
              <div className="animate-reveal-3 mt-8 flex flex-wrap gap-3">
                <a
                  href="#pilih-workspace"
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-[var(--color-brand-contrast)] transition-colors hover:bg-[var(--color-brand-strong)]"
                >
                  Pilih workspace
                  <ArrowRight aria-hidden className="h-4 w-4" />
                </a>
                <a
                  href="#cara-kerja"
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-5 py-3 text-sm font-semibold transition-colors hover:bg-[var(--color-surface-muted)]"
                >
                  Lihat cara kerja
                </a>
              </div>
              <dl className="mt-10 grid max-w-lg grid-cols-3 divide-x divide-[var(--color-border-subtle)] border-y border-[var(--color-border-subtle)]">
                {[
                  ['5', 'audit gratis / hari'],
                  ['50', 'CV per batch HRD'],
                  ['0', 'fakta dikarang'],
                ].map(([value, label]) => (
                  <div key={label} className="px-3 py-3 first:pl-0">
                    <dt className="text-[11px] text-[var(--color-content-muted)]">{label}</dt>
                    <dd className="font-mono-tabular mt-0.5 text-2xl font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="animate-reveal-2">
              <EvidencePipeline />
            </div>
          </div>
        </section>

        <section
          id="cara-kerja"
          aria-labelledby="cara-kerja-heading"
          className="scroll-mt-20 py-20"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
              <div>
                <p className="font-mono-tabular text-[11px] tracking-[0.18em] text-[var(--color-accent-ink)] uppercase">
                  Metodologi
                </p>
                <h2
                  id="cara-kerja-heading"
                  className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
                >
                  AI menunjukkan bukti,{' '}
                  <span className="font-editorial font-normal italic">bukan menebak orangnya.</span>
                </h2>
                <p className="mt-4 text-sm leading-7 text-[var(--color-content-muted)]">
                  Ketiadaan bukti tidak pernah diartikan sebagai ketidakjujuran. Kandidat yang belum
                  memenuhi syarat wajib tetap terlihat, lengkap dengan alasannya.
                </p>
              </div>
              <ol className="grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-border-subtle)] sm:grid-cols-3">
                {PRINCIPLES.map(({ icon: Icon, index, title, detail }) => (
                  <li key={title} className="flex flex-col bg-[var(--color-surface-raised)] p-5">
                    <div className="flex items-center justify-between">
                      <Icon aria-hidden className="h-5 w-5 text-[var(--color-brand)]" />
                      <span className="font-mono-tabular text-xs text-[var(--color-content-muted)]">
                        {index}
                      </span>
                    </div>
                    <h3 className="mt-6 font-semibold leading-snug">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-[var(--color-content-muted)]">
                      {detail}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section
          id="pilih-workspace"
          aria-labelledby="pilih-workspace-heading"
          className="scroll-mt-20 border-y border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] py-20"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="font-mono-tabular text-[11px] tracking-[0.18em] text-[var(--color-accent-ink)] uppercase">
                Pintu masuk
              </p>
              <h2
                id="pilih-workspace-heading"
                className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
              >
                Dua dashboard, satu akun.
              </h2>
              <p className="mt-3 text-sm leading-6 text-[var(--color-content-muted)]">
                Pilih peran yang ingin Anda kerjakan hari ini. Akun yang sama dapat membuka kedua
                workspace kapan saja, memakai dompet kredit yang sama.
              </p>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-2">
              <RoleCard
                role="job-seeker"
                signedIn={signedIn}
                icon={UserRoundSearch}
                eyebrow="Job Seeker"
                title="Pencari Kerja"
                description="Perkuat CV, temukan celah, dan simpan riwayat pengembangan karier."
                features={[
                  'Audit ATS dengan 5 kuota gratis setiap hari',
                  'Peningkatan CV tanpa menambah fakta',
                  'Riwayat audit, peningkatan, dan ekspor PDF',
                ]}
              />
              <RoleCard
                role="hrd"
                signedIn={signedIn}
                icon={BriefcaseBusiness}
                eyebrow="Recruiter"
                title="HRD / Rekruter"
                description="Kelola sesi screening, batch CV, dan bukti kandidat dalam satu dashboard."
                features={[
                  'Lowongan dengan kriteria, bobot, dan syarat wajib',
                  'Batch hingga 50 PDF atau satu ZIP',
                  'Bukti per kriteria dan laporan CSV/PDF',
                ]}
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[var(--color-surface)]">
        <div className="mx-auto flex w-full max-w-7xl flex-col justify-between gap-4 px-5 py-8 text-sm text-[var(--color-content-muted)] sm:flex-row sm:items-center sm:px-8">
          <p className="font-mono-tabular text-xs">
            AI Skill Evidence Builder · Evidence before assumption.
          </p>
          <div className="flex gap-5">
            <Link to="/testimonials" className="hover:text-[var(--color-content)]">
              Testimoni
            </Link>
            <Link to="/credits" className="hover:text-[var(--color-content)]">
              Kredit
            </Link>
            <Link to="/signin" className="hover:text-[var(--color-content)]">
              Masuk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
