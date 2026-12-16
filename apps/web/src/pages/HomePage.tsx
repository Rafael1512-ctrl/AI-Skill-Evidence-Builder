import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Pause,
  Play,
  Quote,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';

import { PublicHeader } from '../components/PublicHeader.js';
import { useAuth } from '../lib/auth.js';

type Mode = 'job-seeker' | 'hrd';
type EvidenceStatus = 'FOUND' | 'UNCERTAIN' | 'NOT_FOUND';

interface Criterion {
  label: string;
  weight: number;
  status: EvidenceStatus;
  quotes: Record<EvidenceStatus, string | null>;
}

const DEMO: Record<Mode, { title: string; source: string; criteria: Criterion[] }> = {
  hrd: {
    title: 'Backend Engineer',
    source: 'cv-kandidat.pdf',
    criteria: [
      {
        label: 'Pengalaman Node.js',
        weight: 40,
        status: 'FOUND',
        quotes: {
          FOUND: 'Membangun layanan API Node.js untuk sistem pembayaran internal.',
          UNCERTAIN: 'Terlibat dalam proyek web menggunakan JavaScript.',
          NOT_FOUND: null,
        },
      },
      {
        label: 'PostgreSQL',
        weight: 35,
        status: 'UNCERTAIN',
        quotes: {
          FOUND: 'Mengelola skema PostgreSQL dan optimasi indeks query transaksi.',
          UNCERTAIN: 'Familiar dengan database relasional.',
          NOT_FOUND: null,
        },
      },
      {
        label: 'Sertifikasi Cloud',
        weight: 25,
        status: 'NOT_FOUND',
        quotes: {
          FOUND: 'AWS Certified Solutions Architect – Associate (2025).',
          UNCERTAIN: 'Pernah mengikuti pelatihan cloud computing.',
          NOT_FOUND: null,
        },
      },
    ],
  },
  'job-seeker': {
    title: 'Audit Struktur ATS',
    source: 'cv-saya.pdf',
    criteria: [
      {
        label: 'Ringkasan profesional',
        weight: 30,
        status: 'FOUND',
        quotes: {
          FOUND: 'Software engineer dengan fokus pada sistem backend dan API.',
          UNCERTAIN: 'Lulusan baru yang tertarik di bidang teknologi.',
          NOT_FOUND: null,
        },
      },
      {
        label: 'Kata kunci peran',
        weight: 40,
        status: 'UNCERTAIN',
        quotes: {
          FOUND: 'Node.js, TypeScript, PostgreSQL, Docker, REST API.',
          UNCERTAIN: 'Mengerjakan berbagai proyek aplikasi.',
          NOT_FOUND: null,
        },
      },
      {
        label: 'Bagian pendidikan',
        weight: 30,
        status: 'NOT_FOUND',
        quotes: {
          FOUND: 'S1 Teknik Informatika — IPK 3.72 (2021–2025).',
          UNCERTAIN: 'Menempuh pendidikan sarjana bidang komputer.',
          NOT_FOUND: null,
        },
      },
    ],
  },
};

const STATUS_CYCLE: readonly EvidenceStatus[] = ['FOUND', 'UNCERTAIN', 'NOT_FOUND'];
const POINTS: Record<EvidenceStatus, number> = { FOUND: 100, UNCERTAIN: 50, NOT_FOUND: 0 };

const STATUS_STYLE: Record<EvidenceStatus, { label: string; className: string }> = {
  FOUND: {
    label: 'FOUND',
    className:
      'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)] hover:border-[var(--color-success)]',
  },
  UNCERTAIN: {
    label: 'UNCERTAIN',
    className:
      'border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)] hover:border-[var(--color-warning)]',
  },
  NOT_FOUND: {
    label: 'NOT_FOUND',
    className:
      'border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] text-[var(--color-content-muted)] hover:border-[var(--color-content)]',
  },
};

const STAGES = ['Ekstraksi teks', 'Kutipan diverifikasi', 'Skor deterministik'] as const;

const WORKFLOW_STEPS: Record<
  Mode,
  readonly { step: string; title: string; detail: string; meta: string }[]
> = {
  'job-seeker': [
    {
      step: '01',
      title: 'Unggah CV PDF',
      detail: 'Teks diekstrak langsung dari dokumen asli tanpa mengubah struktur fakta.',
      meta: 'Audit ATS · 5 kuota gratis / hari',
    },
    {
      step: '02',
      title: 'Tinjau celah & saran',
      detail: 'Lihat skor kesiapan ATS, kata kunci yang belum muncul, dan kutipan bagian lemah.',
      meta: 'Berbasis bukti dokumen',
    },
    {
      step: '03',
      title: 'Rapikan & ekspor PDF',
      detail: 'Perbaiki phrasing secara profesional lalu unduh CV siap kirim dalam format PDF.',
      meta: '3 template profesional',
    },
  ],
  hrd: [
    {
      step: '01',
      title: 'Susun kriteria & bobot',
      detail: 'Tentukan syarat wajib dan bobot penilaian sesuai kebutuhan posisi yang dibuka.',
      meta: 'Konfigurasi per sesi lowongan',
    },
    {
      step: '02',
      title: 'Unggah PDF atau arsip ZIP',
      detail: 'Proses banyak CV sekaligus secara paralel lewat antrean latar belakang.',
      meta: 'Progres real-time per batch',
    },
    {
      step: '03',
      title: 'Bandingkan bukti & ekspor',
      detail:
        'Filter kandidat berdasarkan kelayakan, baca kutipan per kriteria, lalu ekspor CSV/PDF.',
      meta: 'Siap dibagikan ke hiring manager',
    },
  ],
};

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

function useAnimatedNumber(target: number, enabled: boolean): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (!enabled) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const start = currentRef.current;
    const delta = target - start;
    if (delta === 0) return;

    const duration = 360;
    const startedAt = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const next = Math.round(start + delta * eased);
      currentRef.current = next;
      setDisplay(next);
      if (elapsed < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [target, enabled]);

  return display;
}

function RevealSection({
  children,
  className = '',
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -32px 0px' },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      data-visible={visible ? 'true' : 'false'}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`reveal-section ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Interactive evidence pipeline: visitors can switch modes, jump between stages,
 * pause/resume playback, or click any criterion badge to watch the deterministic
 * score recalculate smoothly in real time.
 */
function EvidencePipeline() {
  const [mode, setMode] = useState<Mode>('hrd');
  const [stage, setStage] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [overrides, setOverrides] = useState<Partial<Record<number, EvidenceStatus>>>({});
  const reducedMotion = usePrefersReducedMotion();
  const demo = DEMO[mode];

  const isPlaying = autoPlay && !reducedMotion;
  const hasOverrides = Object.keys(overrides).length > 0;

  useEffect(() => {
    setOverrides({});
    if (reducedMotion) {
      setStage(STAGES.length - 1);
      return;
    }
    setStage(0);
    setAutoPlay(true);
  }, [mode, reducedMotion]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStage((current) => (current + 1) % STAGES.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isPlaying, mode]);

  const criteriaWithStatus = useMemo(
    () =>
      demo.criteria.map((item, index) => {
        const status = overrides[index] ?? item.status;
        return {
          ...item,
          status,
          quote: item.quotes[status],
        };
      }),
    [demo, overrides],
  );

  const score = useMemo(() => {
    const total = criteriaWithStatus.reduce((sum, item) => sum + item.weight, 0);
    return Math.round(
      criteriaWithStatus.reduce(
        (sum, item) => sum + POINTS[item.status] * (item.weight / total),
        0,
      ),
    );
  }, [criteriaWithStatus]);

  const showScore = stage >= 2 || reducedMotion;
  const animatedScore = useAnimatedNumber(showScore ? score : 0, !reducedMotion);

  const cycleStatus = (index: number, current: EvidenceStatus) => {
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
    setOverrides((prev) => ({ ...prev, [index]: next }));
    setAutoPlay(false);
    setStage(STAGES.length - 1);
  };

  const resetPlayground = () => {
    setOverrides({});
    if (!reducedMotion) {
      setAutoPlay(true);
    }
  };

  return (
    <figure
      aria-label="Pratinjau interaktif alur bukti CV menjadi kutipan terverifikasi dan skor terukur"
      className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] shadow-[0_28px_70px_-34px_rgba(15,23,42,0.38)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2 font-mono-tabular text-[11px] text-[var(--color-content-muted)]">
          <span
            className={`h-2 w-2 shrink-0 rounded-full bg-[var(--color-brand)] ${
              isPlaying ? 'animate-beacon' : ''
            }`}
          />
          <span className="truncate">{demo.source}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {!reducedMotion ? (
            <button
              type="button"
              onClick={() => setAutoPlay((playing) => !playing)}
              aria-label={isPlaying ? 'Jeda animasi tahap' : 'Lanjutkan animasi tahap'}
              title={isPlaying ? 'Jeda animasi' : 'Putar otomatis'}
              className="grid h-7 w-7 place-items-center rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-[var(--color-content-muted)] transition-colors hover:text-[var(--color-content)]"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          ) : null}
          <div
            role="group"
            aria-label="Pilih mode pratinjau"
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
      </div>

      <ol className="grid grid-cols-3 border-b border-[var(--color-border-subtle)] text-[11px]">
        {STAGES.map((label, index) => {
          const active = stage === index;
          const reached = index <= stage;
          return (
            <li
              key={label}
              aria-current={active ? 'step' : undefined}
              className={`relative ${index > 0 ? 'border-l border-[var(--color-border-subtle)]' : ''}`}
            >
              <button
                type="button"
                onClick={() => {
                  setStage(index);
                  setAutoPlay(false);
                }}
                className={`flex w-full items-center gap-1.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--color-surface-muted)]/60 ${
                  reached
                    ? 'text-[var(--color-content)]'
                    : 'text-[var(--color-content-muted)] opacity-60'
                }`}
              >
                <span
                  className={`font-mono-tabular grid h-4 w-4 shrink-0 place-items-center rounded-sm text-[10px] transition-colors ${
                    reached
                      ? 'bg-[var(--color-brand)] text-[var(--color-brand-contrast)]'
                      : 'border border-[var(--color-border-strong)]'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="truncate font-medium">{label}</span>
              </button>
              {active && isPlaying ? (
                <span
                  key={`${mode}-${stage}`}
                  aria-hidden
                  className="animate-stage-bar pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--color-brand)]"
                />
              ) : active ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-[var(--color-brand)]"
                />
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="relative p-4 sm:p-5">
        {stage === 0 && !reducedMotion ? (
          <span
            aria-hidden
            className="animate-scan-sweep pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-[var(--color-brand)]/15 to-transparent"
          />
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
            {demo.title}
          </p>
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-content-muted)]">
            <SlidersHorizontal aria-hidden className="h-3 w-3 text-[var(--color-brand)]" />
            Klik status untuk uji skor
          </span>
        </div>

        <ul className="mt-3 flex flex-col gap-2.5">
          {criteriaWithStatus.map((item, index) => {
            const style = STATUS_STYLE[item.status];
            const visible = stage >= 1 || reducedMotion;
            return (
              <li
                key={`${mode}-${item.label}`}
                className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3 transition-colors hover:border-[var(--color-border-strong)]"
                style={{ transitionDelay: `${index * 60}ms` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{item.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] text-[var(--color-content-muted)]">
                      bobot {item.weight}%
                    </span>
                    <button
                      type="button"
                      onClick={() => cycleStatus(index, item.status)}
                      title="Klik untuk mengganti status bukti"
                      className={`font-mono-tabular cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-all duration-300 ${style.className} ${
                        visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
                      }`}
                    >
                      {style.label}
                    </button>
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
                        Tidak ditemukan di dokumen.
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div
          className={`mt-4 rounded-lg border border-dashed border-[var(--color-border-strong)] p-3.5 transition-opacity duration-500 ${
            showScore ? 'opacity-100' : 'opacity-45'
          }`}
        >
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                  Skor tertimbang
                </p>
                {hasOverrides ? (
                  <button
                    type="button"
                    onClick={resetPlayground}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-brand-ink)] transition-colors hover:bg-[var(--color-brand-soft)]"
                  >
                    <RotateCcw aria-hidden className="h-2.5 w-2.5" />
                    Reset
                  </button>
                ) : null}
              </div>
              <p className="font-mono-tabular mt-1 truncate text-[11px] text-[var(--color-content-muted)]">
                {criteriaWithStatus
                  .map((item) => `${item.weight}%×${POINTS[item.status]}`)
                  .join(' + ')}
              </p>
            </div>
            <p className="font-mono-tabular shrink-0 text-3xl font-semibold tracking-tight">
              {showScore ? animatedScore : '··'}
              <span className="text-sm font-normal text-[var(--color-content-muted)]">/100</span>
            </p>
          </div>
          <div
            aria-hidden
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
          >
            <div
              className="h-full rounded-full bg-[var(--color-brand)] transition-all duration-500 ease-out"
              style={{ width: `${showScore ? score : 0}%` }}
            />
          </div>
        </div>
      </div>
    </figure>
  );
}

const WORKSPACE_META: Record<
  Mode,
  {
    index: string;
    audience: string;
    previewTitle: string;
    title: string;
    summary: string;
    capabilities: readonly string[];
  }
> = {
  'job-seeker': {
    index: '01',
    audience: 'Kandidat',
    previewTitle: 'Pratinjau Workspace Kandidat',
    title: 'Pencari Kerja',
    summary: 'Perkuat CV, temukan celah kata kunci, dan simpan riwayat pengembangan karier.',
    capabilities: ['Audit ATS 5×/hari', 'Peningkatan phrasing', 'Ekspor PDF'],
  },
  hrd: {
    index: '02',
    audience: 'Rekruter',
    previewTitle: 'Pratinjau Workspace HRD',
    title: 'HRD / Rekruter',
    summary: 'Kelola lowongan, batch CV, dan perbandingan bukti kandidat dalam satu layar.',
    capabilities: ['Kriteria & bobot', 'Batch PDF / ZIP', 'Laporan CSV & PDF'],
  },
};

const HRD_PREVIEW_CANDIDATES = [
  {
    rank: '#1',
    name: 'Raka Pratama',
    score: 92,
    status: 'Sesuai',
    statusClass:
      'border-[var(--color-success)]/40 bg-[var(--color-success-soft)] text-[var(--color-success-ink)]',
    criterion: 'Node.js & PostgreSQL',
    quote: 'Memimpin migrasi layanan API Node.js dengan PostgreSQL untuk 40k transaksi/hari.',
  },
  {
    rank: '#2',
    name: 'Nadia Putri',
    score: 76,
    status: 'Perlu tinjauan',
    statusClass:
      'border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]',
    criterion: 'PostgreSQL',
    quote: 'Berpengalaman mengelola query SQL dan skema database relasional pada proyek tim.',
  },
  {
    rank: '#3',
    name: 'Dimas Arya',
    score: 41,
    status: 'Kurang sesuai',
    statusClass:
      'border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] text-[var(--color-content-muted)]',
    criterion: 'Sertifikasi Cloud',
    quote: 'Belum ditemukan bukti pengalaman backend produksi atau sertifikasi terkait di CV.',
  },
] as const;

function WorkspaceShowcase({ signedIn }: { signedIn: boolean }) {
  const [activeRole, setActiveRole] = useState<Mode>('job-seeker');
  const [seekerPreviewTab, setSeekerPreviewTab] = useState<'audit' | 'enhance'>('audit');
  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState(0);

  const getDestination = (role: Mode) =>
    signedIn ? `/dashboard/${role}` : `/signin?next=${encodeURIComponent(`/dashboard/${role}`)}`;

  const activeMeta = WORKSPACE_META[activeRole];
  const selectedCandidate =
    HRD_PREVIEW_CANDIDATES[selectedCandidateIdx] ?? HRD_PREVIEW_CANDIDATES[0];

  return (
    <div className="mt-10 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] shadow-[0_24px_60px_-34px_rgba(15,23,42,0.28)]">
      <div className="grid lg:grid-cols-12">
        {/* Left editorial selector rail */}
        <div className="divide-y divide-[var(--color-border-subtle)] border-b border-[var(--color-border-subtle)] lg:col-span-5 lg:border-r lg:border-b-0">
          {(['job-seeker', 'hrd'] as const).map((role) => {
            const meta = WORKSPACE_META[role];
            const active = activeRole === role;
            return (
              <div
                key={role}
                onClick={() => setActiveRole(role)}
                className={`relative cursor-pointer p-6 transition-colors sm:p-7 ${
                  active
                    ? 'bg-[var(--color-surface-raised)]'
                    : 'bg-[var(--color-surface)]/75 hover:bg-[var(--color-surface-raised)]'
                }`}
              >
                <span
                  aria-hidden
                  className={`pointer-events-none absolute inset-y-0 left-0 w-1 transition-all duration-300 ${
                    active ? 'bg-[var(--color-brand)] opacity-100' : 'bg-transparent opacity-0'
                  }`}
                />
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`font-mono-tabular text-xs font-semibold ${
                      active ? 'text-[var(--color-brand-ink)]' : 'text-[var(--color-content-muted)]'
                    }`}
                  >
                    {meta.index}
                  </span>
                  <span className="font-mono-tabular rounded border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[10px] tracking-wide text-[var(--color-content-muted)] uppercase">
                    {meta.audience}
                  </span>
                </div>

                <h3 className="mt-4 text-2xl font-semibold tracking-tight">{meta.title}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--color-content-muted)]">
                  {meta.summary}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {meta.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-content-muted)]"
                    >
                      {cap}
                    </span>
                  ))}
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-4">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setActiveRole(role);
                    }}
                    aria-pressed={active}
                    className="font-mono-tabular text-[11px] font-medium text-[var(--color-content-muted)] transition-colors hover:text-[var(--color-content)]"
                  >
                    {active ? 'Pratinjau aktif' : 'Lihat pratinjau'}
                  </button>
                  <Link
                    to={getDestination(role)}
                    aria-label={signedIn ? `Masuk ${meta.title}` : `Pilih ${meta.title}`}
                    onClick={(event) => event.stopPropagation()}
                    className={`group inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--color-brand)] text-[var(--color-brand-contrast)] hover:bg-[var(--color-brand-strong)]'
                        : 'border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] text-[var(--color-content)] hover:bg-[var(--color-surface-muted)]'
                    }`}
                  >
                    {signedIn ? 'Masuk workspace' : 'Buka workspace'}
                    <ArrowUpRight
                      aria-hidden
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right interactive miniature workspace preview */}
        <div className="relative flex flex-col justify-between bg-[var(--color-surface-sunken)] p-5 sm:p-7 lg:col-span-7">
          <div
            aria-hidden
            className="dossier-grid pointer-events-none absolute inset-0 opacity-45"
          />

          <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-content)]">
                <span className="font-mono-tabular rounded border border-[var(--color-accent)]/35 bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--color-accent-ink)] uppercase">
                  Preview
                </span>
                <span className="text-[var(--color-content-muted)]">{activeMeta.previewTitle}</span>
              </div>
              <span className="font-mono-tabular text-[10px] tracking-wide text-[var(--color-content-muted)] uppercase">
                Interaktif
              </span>
            </div>

            {activeRole === 'job-seeker' ? (
              <div
                key="preview-job-seeker"
                className="animate-reveal-1 flex flex-1 flex-col justify-between p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-mono-tabular text-[10px] tracking-wider text-[var(--color-content-muted)] uppercase">
                        Workspace Kandidat
                      </p>
                      <p className="mt-0.5 text-base font-semibold">cv-backend-2026.pdf</p>
                    </div>
                    <div
                      role="group"
                      aria-label="Pratinjau fitur kandidat"
                      className="inline-flex rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-0.5 text-[11px] font-medium"
                    >
                      <button
                        type="button"
                        aria-pressed={seekerPreviewTab === 'audit'}
                        onClick={() => setSeekerPreviewTab('audit')}
                        className={`rounded px-2.5 py-1 transition-colors ${
                          seekerPreviewTab === 'audit'
                            ? 'bg-[var(--color-surface-raised)] text-[var(--color-content)] shadow-xs'
                            : 'text-[var(--color-content-muted)] hover:text-[var(--color-content)]'
                        }`}
                      >
                        Audit ATS
                      </button>
                      <button
                        type="button"
                        aria-pressed={seekerPreviewTab === 'enhance'}
                        onClick={() => setSeekerPreviewTab('enhance')}
                        className={`rounded px-2.5 py-1 transition-colors ${
                          seekerPreviewTab === 'enhance'
                            ? 'bg-[var(--color-surface-raised)] text-[var(--color-content)] shadow-xs'
                            : 'text-[var(--color-content-muted)] hover:text-[var(--color-content)]'
                        }`}
                      >
                        Peningkatan CV
                      </button>
                    </div>
                  </div>

                  {seekerPreviewTab === 'audit' ? (
                    <div key="seeker-audit" className="animate-reveal-1 mt-5 space-y-3">
                      <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-xs font-medium text-[var(--color-content-muted)]">
                            Kesiapan ATS
                          </span>
                          <span className="font-mono-tabular text-xl font-semibold">
                            84
                            <span className="text-xs font-normal text-[var(--color-content-muted)]">
                              /100
                            </span>
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--color-brand)]"
                            style={{ width: '84%' }}
                          />
                        </div>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3">
                          <span className="font-mono-tabular inline-block rounded border border-[var(--color-success)]/40 bg-[var(--color-success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-success-ink)]">
                            KUAT
                          </span>
                          <p className="mt-2 text-xs font-semibold">Struktur pengalaman jelas</p>
                          <p className="mt-1 text-xs leading-5 text-[var(--color-content-muted)]">
                            Kronologi peran, stack teknologi, dan hasil terukur terbaca oleh ATS.
                          </p>
                        </div>
                        <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3">
                          <span className="font-mono-tabular inline-block rounded border border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-warning-ink)]">
                            CELAH
                          </span>
                          <p className="mt-2 text-xs font-semibold">Kata kunci posisi kurang</p>
                          <p className="mt-1 text-xs leading-5 text-[var(--color-content-muted)]">
                            Tambahkan konteks API testing dan CI/CD jika relevan dengan proyekmu.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div key="seeker-enhance" className="animate-reveal-1 mt-5 space-y-3">
                      <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3.5">
                        <p className="font-mono-tabular text-[10px] tracking-wide text-[var(--color-content-muted)] uppercase">
                          Sebelum
                        </p>
                        <p className="mt-1 text-xs leading-5 text-[var(--color-content-muted)] line-through decoration-[var(--color-border-strong)]">
                          “Membantu tim backend mengurus database dan memperbaiki bug API.”
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--color-brand)]/40 bg-[var(--color-brand-soft)]/45 p-3.5">
                        <p className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                          Setelah dirapikan
                        </p>
                        <p className="citation-quote mt-1.5 text-xs leading-5 text-[var(--color-content)]">
                          “Memelihara skema database relasional dan menyelesaikan kendala endpoint
                          API bersama tim backend.”
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-content-muted)]">
                        <span>Template ekspor: ATS Minimal · Modern · Profesional</span>
                        <span className="font-mono-tabular text-[var(--color-brand-ink)]">
                          Siap ekspor PDF
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3.5 text-xs">
                  <span className="text-[var(--color-content-muted)]">
                    5 kuota audit gratis diperbarui setiap hari
                  </span>
                  <Link
                    to={getDestination('job-seeker')}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--color-brand-ink)] hover:underline"
                  >
                    Mulai audit
                    <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <div
                key="preview-hrd"
                className="animate-reveal-1 flex flex-1 flex-col justify-between p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono-tabular text-[10px] tracking-wider text-[var(--color-content-muted)] uppercase">
                        Contoh sesi screening
                      </p>
                      <p className="mt-0.5 text-base font-semibold">Backend Engineer</p>
                    </div>
                    <span className="font-mono-tabular rounded border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] text-[var(--color-content-muted)]">
                      Klik kandidat untuk lihat bukti
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {HRD_PREVIEW_CANDIDATES.map((candidate, idx) => {
                      const isSelected = idx === selectedCandidateIdx;
                      return (
                        <li key={candidate.name}>
                          <button
                            type="button"
                            onClick={() => setSelectedCandidateIdx(idx)}
                            aria-pressed={isSelected}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                              isSelected
                                ? 'border-[var(--color-brand)] bg-[var(--color-brand-soft)]/40'
                                : 'border-[var(--color-border-subtle)] bg-[var(--color-surface)] hover:border-[var(--color-border-strong)]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="font-mono-tabular text-xs font-semibold text-[var(--color-content-muted)]">
                                {candidate.rank}
                              </span>
                              <span className="truncate text-sm font-semibold">
                                {candidate.name}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${candidate.statusClass}`}
                              >
                                {candidate.status}
                              </span>
                              <span className="font-mono-tabular text-sm font-semibold">
                                {candidate.score}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-3 rounded-lg border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface)] p-3">
                    <p className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                      Kutipan bukti · {selectedCandidate.criterion}
                    </p>
                    <p className="citation-quote mt-1.5 text-xs leading-5 text-[var(--color-content-muted)]">
                      “{selectedCandidate.quote}”
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3.5 text-xs">
                  <span className="text-[var(--color-content-muted)]">
                    Ekspor peringkat ke CSV atau laporan PDF
                  </span>
                  <Link
                    to={getDestination('hrd')}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--color-brand-ink)] hover:underline"
                  >
                    Buat sesi screening
                    <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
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
    title: 'Tetap setia pada dokumen asli',
    detail:
      'Peningkatan CV hanya merapikan bahasa dan struktur tanpa menambahkan pengalaman atau angka baru.',
  },
] as const;

export function HomePage() {
  const { status } = useAuth();
  const signedIn = status === 'signed-in';
  const [workflowTab, setWorkflowTab] = useState<Mode>('job-seeker');
  const [scrollProgress, setScrollProgress] = useState(0);
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const updateScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / scrollable)));
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    return () => window.removeEventListener('scroll', updateScroll);
  }, []);

  const handleHeroMouseMove = (event: MouseEvent<HTMLElement>) => {
    const element = heroRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    element.style.setProperty('--mx', `${x.toFixed(1)}%`);
    element.style.setProperty('--my', `${y.toFixed(1)}%`);
  };

  return (
    <div className="min-h-dvh bg-[var(--color-surface)]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 bg-transparent"
      >
        <div
          className="h-full origin-left bg-[var(--color-brand)] transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      <PublicHeader />

      <main>
        <section
          ref={heroRef}
          onMouseMove={handleHeroMouseMove}
          className="relative overflow-hidden border-b border-[var(--color-border-subtle)]"
        >
          <div
            aria-hidden
            className="dossier-grid absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          />
          <div
            aria-hidden
            className="hero-spotlight pointer-events-none absolute inset-0 transition-opacity duration-500"
          />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-5 pt-14 pb-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
            <div>
              <p className="animate-reveal-1 font-mono-tabular inline-flex items-center gap-2 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] px-2.5 py-1 text-[11px] font-medium tracking-wide text-[var(--color-content-muted)] uppercase">
                <span className="animate-beacon h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
                Evidence before assumption
              </p>
              <h1 className="animate-reveal-2 mt-6 max-w-3xl text-4xl leading-[1.05] font-semibold tracking-[-0.035em] sm:text-6xl">
                Bangun karier dengan CV yang{' '}
                <span className="font-editorial font-normal italic text-[var(--color-brand-ink)]">
                  diperkuat AI.
                </span>
              </h1>
              <p className="animate-reveal-3 mt-6 max-w-xl text-base leading-7 text-[var(--color-content-muted)] sm:text-lg">
                Audit dan rapikan CV berbasis kutipan dokumen asli. Saring kandidat dengan bukti per
                kriteria yang terukur. Satu akun, satu dompet kredit, dua workspace.
              </p>
              <div className="animate-reveal-3 mt-8 flex flex-wrap gap-3">
                <a
                  href="#pilih-workspace"
                  className="group inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-5 py-3 text-sm font-semibold text-[var(--color-brand-contrast)] transition-all hover:bg-[var(--color-brand-strong)]"
                >
                  Pilih workspace
                  <ArrowRight
                    aria-hidden
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  />
                </a>
                <a
                  href="#cara-kerja"
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-5 py-3 text-sm font-semibold transition-colors hover:bg-[var(--color-surface-muted)]"
                >
                  Lihat cara kerja
                </a>
              </div>
              <div className="animate-reveal-3 mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--color-border-subtle)] pt-5 text-xs text-[var(--color-content-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Check aria-hidden className="h-3.5 w-3.5 text-[var(--color-brand)]" />
                  <strong className="font-mono-tabular font-semibold text-[var(--color-content)]">
                    5
                  </strong>{' '}
                  audit gratis / hari
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check aria-hidden className="h-3.5 w-3.5 text-[var(--color-brand)]" />
                  Ekspor PDF &amp; CSV
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check aria-hidden className="h-3.5 w-3.5 text-[var(--color-brand)]" />
                  Satu dompet kredit
                </span>
              </div>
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
            <RevealSection>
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
                    <span className="font-editorial font-normal italic">
                      bukan menebak orangnya.
                    </span>
                  </h2>
                  <p className="mt-4 text-sm leading-7 text-[var(--color-content-muted)]">
                    Ketiadaan bukti tidak pernah diartikan sebagai ketidakjujuran. Kandidat yang
                    belum memenuhi syarat wajib tetap terlihat, lengkap dengan alasannya.
                  </p>
                </div>
                <ol className="grid gap-4 sm:grid-cols-3">
                  {PRINCIPLES.map(({ icon: Icon, index, title, detail }) => (
                    <li
                      key={title}
                      className="card-interactive group flex flex-col rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 hover:border-[var(--color-border-strong)]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--color-brand-soft)] text-[var(--color-brand-ink)] transition-transform duration-200 group-hover:scale-105">
                          <Icon aria-hidden className="h-4 w-4" />
                        </span>
                        <span className="font-mono-tabular text-xs text-[var(--color-content-muted)]">
                          {index}
                        </span>
                      </div>
                      <h3 className="mt-5 font-semibold leading-snug">{title}</h3>
                      <p className="mt-2 text-sm leading-6 text-[var(--color-content-muted)]">
                        {detail}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </RevealSection>

            <RevealSection delayMs={100} className="mt-14">
              <div className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] pb-4">
                  <div>
                    <p className="font-mono-tabular text-[11px] tracking-[0.16em] text-[var(--color-content-muted)] uppercase">
                      Alur penggunaan
                    </p>
                    <h3 className="mt-1 text-lg font-semibold tracking-tight">
                      Lihat alur kerja dari unggah hingga laporan
                    </h3>
                  </div>
                  <div
                    role="tablist"
                    aria-label="Pilih alur kerja"
                    className="inline-flex rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-1 text-xs font-medium"
                  >
                    {(
                      [
                        ['job-seeker', 'Alur Kandidat'],
                        ['hrd', 'Alur Rekruter'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        role="tab"
                        type="button"
                        aria-selected={workflowTab === value}
                        onClick={() => setWorkflowTab(value)}
                        className={`rounded-md px-3 py-1.5 transition-all ${
                          workflowTab === value
                            ? 'bg-[var(--color-surface-raised)] text-[var(--color-content)] shadow-xs'
                            : 'text-[var(--color-content-muted)] hover:text-[var(--color-content)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <ol key={workflowTab} className="animate-reveal-1 mt-5 grid gap-4 md:grid-cols-3">
                  {WORKFLOW_STEPS[workflowTab].map((item) => (
                    <li
                      key={item.step}
                      className="flex flex-col justify-between rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
                    >
                      <div>
                        <span className="font-mono-tabular inline-flex rounded bg-[var(--color-brand-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-brand-ink)]">
                          Langkah {item.step}
                        </span>
                        <h4 className="mt-3 text-base font-semibold">{item.title}</h4>
                        <p className="mt-1.5 text-sm leading-6 text-[var(--color-content-muted)]">
                          {item.detail}
                        </p>
                      </div>
                      <p className="font-mono-tabular mt-4 border-t border-[var(--color-border-subtle)] pt-3 text-[11px] text-[var(--color-content-muted)]">
                        {item.meta}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </RevealSection>
          </div>
        </section>

        <section
          id="contoh-hasil"
          aria-labelledby="contoh-hasil-heading"
          className="scroll-mt-20 border-y border-[var(--color-border-subtle)] bg-[var(--color-surface)] py-20"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <RevealSection>
              <div className="grid items-end gap-6 lg:grid-cols-[0.72fr_1.28fr]">
                <div>
                  <p className="font-mono-tabular text-[11px] tracking-[0.18em] text-[var(--color-accent-ink)] uppercase">
                    Contoh hasil peningkatan
                  </p>
                  <h2
                    id="contoh-hasil-heading"
                    className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
                  >
                    Lebih jelas dan profesional,{' '}
                    <span className="font-editorial font-normal italic">tetap setia pada fakta.</span>
                  </h2>
                  <p className="mt-4 max-w-xl text-sm leading-7 text-[var(--color-content-muted)]">
                    Lihat satu CV demo yang sama sebelum dan sesudah dirapikan. Identitas
                    disamarkan, sementara pengalaman, pendidikan, dan keahlian tetap mengikuti
                    sumber aslinya.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    ['Tanpa fabrikasi', 'Teks baru dibangun hanya dari fakta dan konteks CV.'],
                    ['Lebih mudah dipindai', 'Peran, teknologi, dan tanggung jawab lebih terstruktur.'],
                    ['Siap diekspor', 'Pilih template lalu unduh hasil dalam format PDF.'],
                  ].map(([title, detail]) => (
                    <div
                      key={title}
                      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4"
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <Check
                          aria-hidden
                          className="h-3.5 w-3.5 text-[var(--color-success)]"
                        />
                        {title}
                      </span>
                      <p className="mt-2 text-xs leading-5 text-[var(--color-content-muted)]">
                        {detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </RevealSection>

            <RevealSection delayMs={100} className="mt-8">
              <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] shadow-[0_24px_60px_-38px_rgba(15,23,42,0.38)]">
                <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-5 py-3">
                  <span className="font-mono-tabular text-[11px] tracking-wide text-[var(--color-content-muted)] uppercase">
                    CV demo · Identitas disamarkan
                  </span>
                  <span className="rounded-full border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--color-brand-ink)]">
                    Before → After
                  </span>
                </div>

                <div className="grid items-start gap-5 bg-[var(--color-surface-sunken)] p-4 sm:p-6 lg:grid-cols-2 lg:gap-6">
                  <article className="p-5 sm:p-7">
                    <div className="flex items-center justify-between">
                      <p className="font-mono-tabular text-[11px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                        Sebelum
                      </p>
                      <span className="rounded border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[10px] text-[var(--color-content-muted)]">
                        Format sumber
                      </span>
                    </div>
                    <div className="mt-4 min-h-[42rem] rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5 shadow-sm sm:p-7">
                      <div className="border-b-2 border-[var(--color-border-strong)] pb-4">
                        <p className="text-base font-semibold tracking-tight">[NAMA DISAMARKAN]</p>
                        <p className="mt-1 text-xs text-[var(--color-content-muted)]">
                          Backend Engineer
                        </p>
                        <p className="mt-2 text-[10px] text-[var(--color-content-muted)]">
                          [EMAIL DISAMARKAN] · [LOKASI DISAMARKAN] · linkedin.com/in/xxx
                        </p>
                      </div>
                      <div className="space-y-5 py-5 text-xs leading-5">
                        <section>
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Profil
                          </h4>
                          <p className="mt-2">
                            Backend engineer dengan pengalaman lima tahun.
                          </p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Pengalaman kerja
                          </h4>
                          <p className="mt-2 font-semibold">
                            Software Engineer · PT XXX · [LOKASI DISAMARKAN]
                          </p>
                          <p className="text-[10px] text-[var(--color-content-muted)]">
                            2021 – Sekarang
                          </p>
                          <p className="mt-2">
                            Membangun layanan web untuk layanan publik.
                          </p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Proyek
                          </h4>
                          <p className="mt-2 font-semibold">Sistem XXX · Tech Lead</p>
                          <p className="mt-1">TypeScript, PostgreSQL</p>
                          <p className="mt-1">Memimpin migrasi basis data.</p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Pendidikan
                          </h4>
                          <p className="mt-2">S1 Ilmu Komputer · Universitas XXX · 2019</p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Keahlian teknis
                          </h4>
                          <p className="mt-2">TypeScript, Node.js, PostgreSQL, Docker, Kolaborasi</p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-content-muted)] uppercase">
                            Sertifikasi, bahasa &amp; organisasi
                          </h4>
                          <p className="mt-2">XXX · XXX · XXX</p>
                        </section>
                      </div>
                    </div>
                  </article>

                  <article className="p-5 sm:p-7">
                    <div className="flex items-center justify-between">
                      <p className="font-mono-tabular text-[11px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                        Setelah
                      </p>
                      <span className="rounded border border-[var(--color-success)]/40 bg-[var(--color-success-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-success-ink)]">
                        Lebih terarah
                      </span>
                    </div>
                    <div className="mt-4 min-h-[42rem] rounded-lg border border-[var(--color-brand)]/35 bg-[var(--color-surface-raised)] p-5 shadow-sm sm:p-7">
                      <div className="border-b-2 border-[var(--color-brand)] pb-4">
                        <p className="text-base font-semibold tracking-tight">[NAMA DISAMARKAN]</p>
                        <p className="mt-1 text-xs text-[var(--color-content-muted)]">
                          Backend Engineer
                        </p>
                        <p className="mt-2 text-[10px] text-[var(--color-content-muted)]">
                          [EMAIL DISAMARKAN] · [LOKASI DISAMARKAN] · linkedin.com/in/xxx
                        </p>
                      </div>
                      <div className="space-y-5 py-5 text-xs leading-5">
                        <section>
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Ringkasan profesional
                          </h4>
                          <p className="citation-quote mt-2">
                            Backend engineer dengan pengalaman lima tahun membangun layanan web
                            untuk layanan publik.
                          </p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Pengalaman kerja
                          </h4>
                          <div className="mt-2 flex items-start justify-between gap-3">
                            <p className="font-semibold">Software Engineer · PT XXX</p>
                            <span className="shrink-0 text-[10px] text-[var(--color-content-muted)]">
                              2021 – Sekarang
                            </span>
                          </div>
                          <p className="mt-1 text-[10px] text-[var(--color-content-muted)]">
                            [LOKASI DISAMARKAN]
                          </p>
                          <ul className="mt-3 list-disc space-y-1.5 pl-4">
                            <li>Membangun layanan web untuk layanan publik.</li>
                          </ul>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Proyek pilihan
                          </h4>
                          <div className="mt-2 flex items-start justify-between gap-3">
                            <p className="font-semibold">Sistem XXX</p>
                            <span className="text-[10px] text-[var(--color-content-muted)]">
                              Tech Lead
                            </span>
                          </div>
                          <p className="mt-1">Memimpin migrasi basis data.</p>
                          <p className="mt-1 text-[10px] text-[var(--color-content-muted)]">
                            Teknologi: TypeScript, PostgreSQL
                          </p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Pendidikan
                          </h4>
                          <p className="mt-2 font-semibold">S1 Ilmu Komputer</p>
                          <p className="text-[10px] text-[var(--color-content-muted)]">
                            Universitas XXX · 2019
                          </p>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Keahlian teknis
                          </h4>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {[
                              'TypeScript',
                              'Node.js',
                              'PostgreSQL',
                              'Docker',
                              'Kolaborasi',
                            ].map((skill) => (
                              <span
                                key={skill}
                                className="rounded border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-2 py-1 text-[10px]"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </section>
                        <section className="border-t border-[var(--color-border-subtle)] pt-4">
                          <h4 className="font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                            Sertifikasi, bahasa &amp; organisasi
                          </h4>
                          <p className="mt-2">XXX · XXX · XXX</p>
                        </section>
                      </div>
                    </div>
                  </article>
                </div>

                <div className="flex flex-col justify-between gap-3 border-t border-[var(--color-border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:px-7">
                  <p className="text-xs text-[var(--color-content-muted)]">
                    XXX menandai informasi yang disamarkan atau tidak tersedia.
                  </p>
                  <Link
                    to={signedIn ? '/enhance' : '/signin?next=%2Fenhance'}
                    className="group inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--color-brand-ink)] hover:underline"
                  >
                    Coba peningkatan CV
                    <ArrowRight
                      aria-hidden
                      className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    />
                  </Link>
                </div>
              </div>
            </RevealSection>
          </div>
        </section>

        <section
          id="pilih-workspace"
          aria-labelledby="pilih-workspace-heading"
          className="scroll-mt-20 border-y border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] py-20"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <RevealSection>
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                <div className="max-w-2xl">
                  <p className="font-mono-tabular text-[11px] tracking-[0.18em] text-[var(--color-accent-ink)] uppercase">
                    Pintu masuk
                  </p>
                  <h2
                    id="pilih-workspace-heading"
                    className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
                  >
                    Dua dashboard,{' '}
                    <span className="font-editorial font-normal italic">satu akun.</span>
                  </h2>
                </div>
                <p className="max-w-md text-sm leading-6 text-[var(--color-content-muted)]">
                  Pilih peran yang ingin dikerjakan hari ini. Akun yang sama bisa berpindah antara
                  kedua workspace kapan saja dengan saldo kredit yang menyatu.
                </p>
              </div>

              <WorkspaceShowcase signedIn={signedIn} />
            </RevealSection>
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
