import { useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useQueryClient } from '@tanstack/react-query';
import { CreditCard, Coins, ReceiptText, RefreshCw } from 'lucide-react';

import {
  formatCredits,
  formatDateTimeId,
  formatIdr,
  type CreditTransactionType,
  type PaymentStatus,
  type PaymentTransaction,
} from '@aseb/shared';

import { useAuth } from '../lib/auth.js';
import {
  useCreditTransactionsQuery,
  usePricingQuery,
  useTopUpPackagesQuery,
  useWalletQuery,
} from '../lib/credits.js';
import {
  useCreateTopUpMutation,
  usePaymentsQuery,
  useSimulateMockPaymentMutation,
} from '../lib/payments.js';

const TRANSACTION_LABELS: Record<CreditTransactionType, string> = {
  TOP_UP: 'Top-up',
  RESERVATION: 'Reservasi',
  RESERVATION_RELEASE: 'Reservasi dilepas',
  USAGE: 'Pemakaian',
  REFUND: 'Pengembalian',
  ADJUSTMENT: 'Penyesuaian',
};

const PAGE_SIZE = 20;

/** Credits are the only currency the user ever sees; rupiah appears only for top-up. */
function CreditAmount({ credits }: { credits: number }) {
  return <span className="font-medium">{credits === 0 ? 'Gratis' : formatCredits(credits)}</span>;
}

function WalletCard() {
  const { status } = useAuth();
  const wallet = useWalletQuery();
  const queryClient = useQueryClient();
  const [isRefreshing, setRefreshing] = useState(false);

  /**
   * The wallet is not the only thing that moves when a top-up settles: the ledger row and the
   * payment status change with it, so a manual refresh reloads all three. Nothing here can make a
   * pending gateway payment settle - only its verified webhook does that - but it removes the need
   * to reload the whole page once the notification has arrived.
   */
  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['credits'] }),
        queryClient.invalidateQueries({ queryKey: ['payments'] }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  if (status === 'signed-out') {
    return (
      <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5">
        <h2 className="font-medium">Dompet kredit</h2>
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">
          Masuk untuk melihat saldo, riwayat, dan sisa kredit Anda.{' '}
          <Link to="/signin" className="font-medium text-[var(--color-brand)]">
            Masuk
          </Link>
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="wallet-heading"
      className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="wallet-heading" className="font-medium">
          Dompet kredit
        </h2>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-subtle)] px-2.5 py-1 text-sm disabled:opacity-60"
        >
          <RefreshCw aria-hidden className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          {isRefreshing ? 'Memuat…' : 'Muat ulang'}
        </button>
      </div>

      {wallet.isPending ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">Memuat saldo…</p>
      ) : null}

      {wallet.isError ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          Saldo kredit tidak dapat dimuat.
        </p>
      ) : null}

      {wallet.data ? (
        <div className="mt-3 flex flex-col gap-4">
          <div>
            <p className="text-3xl font-semibold tracking-tight">
              {formatCredits(wallet.data.available)}
            </p>
            <p className="text-sm text-[var(--color-content-muted)]">tersedia untuk dipakai</p>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-[var(--color-content-muted)]">Saldo</dt>
              <dd className="font-medium">{formatCredits(wallet.data.balance)}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-content-muted)]">Ditahan reservasi</dt>
              <dd className="font-medium">{formatCredits(wallet.data.reserved)}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-content-muted)]">Total pernah masuk</dt>
              <dd className="font-medium">{formatCredits(wallet.data.lifetimeCreditsIn)}</dd>
            </div>
          </dl>
        </div>
      ) : null}
    </section>
  );
}

function PricingSection() {
  const pricing = usePricingQuery();

  return (
    <section aria-labelledby="pricing-heading">
      <h2 id="pricing-heading" className="text-lg font-medium">
        Harga fitur
      </h2>
      <p className="mt-1 text-sm text-[var(--color-content-muted)]">
        Harga dalam kredit. Lima audit CV pertama setiap hari gratis setelah Anda masuk.
      </p>

      {pricing.isPending ? (
        <p className="mt-3 text-sm text-[var(--color-content-muted)]">Memuat harga…</p>
      ) : null}

      {pricing.isError ? (
        <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">
          Daftar harga tidak dapat dimuat.
        </p>
      ) : null}

      <ul className="mt-3 flex flex-col gap-2">
        {pricing.data?.map((item) => (
          <li
            key={item.feature}
            className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4"
          >
            <div className="max-w-xl">
              <p className="font-medium">{item.label}</p>
              <p className="mt-1 text-sm text-[var(--color-content-muted)]">{item.description}</p>
            </div>
            <CreditAmount credits={item.credits} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  CREATED: 'Dibuat',
  PENDING: 'Menunggu pembayaran',
  PAID: 'Dibayar',
  PROCESSING: 'Sedang diproses',
  COMPLETED: 'Selesai',
  FAILED: 'Gagal',
  EXPIRED: 'Kedaluwarsa',
  REFUNDED: 'Dikembalikan',
};

/** Offline provider marker; the API additionally refuses simulation in production. */
function isOfflinePayment(payment: PaymentTransaction): boolean {
  return payment.provider === 'mock' && (payment.qrString?.startsWith('MOCKQRIS:') ?? false);
}

/**
 * A single top-up attempt: the order reference, how to pay, and (in development) the
 * button that drives the offline provider through the real webhook path.
 */
function PaymentPanel({ payment, onClose }: { payment: PaymentTransaction; onClose: () => void }) {
  const simulate = useSimulateMockPaymentMutation();
  const [error, setError] = useState<string | null>(null);

  const current = simulate.data ?? payment;
  const settled = current.status === 'COMPLETED';

  async function settleOffline() {
    setError(null);
    try {
      await simulate.mutateAsync({ paymentId: payment.id });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Simulasi pembayaran gagal.');
    }
  }

  return (
    <div
      aria-labelledby="payment-heading"
      className="mt-4 rounded-[var(--radius-card)] border border-[var(--color-brand)] bg-[var(--color-surface-raised)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="payment-heading" className="font-medium">
            Pembayaran top-up
          </h3>
          <p className="mt-1 text-sm text-[var(--color-content-muted)]">
            {PAYMENT_STATUS_LABELS[current.status]} &bull; {formatIdr(current.amountIdr)} untuk{' '}
            {formatCredits(current.credits)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm"
        >
          Tutup
        </button>
      </div>

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-[var(--color-content-muted)]">Kode pesanan</dt>
          <dd className="font-mono text-xs">{current.orderId}</dd>
        </div>
        <div>
          <dt className="text-[var(--color-content-muted)]">Berlaku sampai</dt>
          <dd>{current.expiresAt ? formatDateTimeId(current.expiresAt) : '—'}</dd>
        </div>
        <div>
          <dt className="text-[var(--color-content-muted)]">Penyedia</dt>
          <dd>{current.provider}</dd>
        </div>
      </dl>

      {current.paymentUrl ? (
        <a
          href={current.paymentUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block rounded-lg bg-[var(--color-brand)] px-3.5 py-2 text-sm font-semibold text-[var(--color-brand-contrast)] transition-colors hover:bg-[var(--color-brand-strong)]"
        >
          Buka halaman pembayaran
        </a>
      ) : null}

      {current.qrString ? (
        <p className="mt-3 break-all rounded-lg border border-[var(--color-border-subtle)] p-3 font-mono text-xs">
          {current.qrString}
        </p>
      ) : null}

      {settled ? (
        <p className="mt-3 text-sm text-[var(--color-success)]">
          Pembayaran selesai. {formatCredits(current.credits)} telah ditambahkan ke dompet Anda.
        </p>
      ) : null}

      {current.failureReason ? (
        <p className="mt-3 text-sm text-[var(--color-danger)]">{current.failureReason}</p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}

      {isOfflinePayment(current) && !settled ? (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => void settleOffline()}
            disabled={simulate.isPending}
            className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 text-sm disabled:opacity-60"
          >
            {simulate.isPending ? 'Memproses…' : 'Simulasikan pembayaran (mode pengembangan)'}
          </button>
          <p className="mt-1 text-xs text-[var(--color-content-muted)]">
            Tanpa gateway aktif, tombol ini menandai pembayaran lunas melalui jalur webhook yang
            sama. Kredit hanya bertambah setelah notifikasi terverifikasi.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function TopUpSection() {
  const { status } = useAuth();
  const packages = useTopUpPackagesQuery();
  const createTopUp = useCreateTopUpMutation();
  const [active, setActive] = useState<PaymentTransaction | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startTopUp(packageId: string) {
    setError(null);
    setActive(null);
    try {
      setActive(await createTopUp.mutateAsync({ packageId }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Top-up tidak dapat dimulai.');
    }
  }

  return (
    <section aria-labelledby="packages-heading">
      <h2 id="packages-heading" className="text-lg font-medium">
        Paket top-up
      </h2>

      {status !== 'signed-in' ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">
          <Link to="/signin" className="font-medium text-[var(--color-brand)]">
            Masuk
          </Link>{' '}
          untuk membeli kredit.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}

      {packages.isError ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          Paket top-up tidak dapat dimuat.
        </p>
      ) : null}

      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {packages.data?.map((item) => (
          <li
            key={item.id}
            className={`flex flex-col justify-between gap-3 rounded-[var(--radius-card)] border p-5 ${
              item.highlight
                ? 'border-[var(--color-brand)] bg-[var(--color-surface-raised)] ring-1 ring-[var(--color-brand)]/25'
                : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-semibold">{item.label}</p>
                {item.highlight ? (
                  <span className="rounded-full bg-[var(--color-brand-soft)] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-wide text-[var(--color-brand-ink)] uppercase">
                    Rekomendasi
                  </span>
                ) : null}
              </div>
              <p className="font-mono-tabular mt-1.5 text-lg font-semibold">
                {formatIdr(item.priceIdr)}
              </p>
            </div>
            {status === 'signed-in' ? (
              <button
                type="button"
                onClick={() => void startTopUp(item.id)}
                disabled={createTopUp.isPending}
                className={`mt-1 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
                  item.highlight
                    ? 'bg-[var(--color-brand)] text-[var(--color-brand-contrast)] hover:bg-[var(--color-brand-strong)]'
                    : 'border border-[var(--color-border-strong)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-muted)]'
                }`}
              >
                {createTopUp.isPending ? 'Memproses…' : `Top-up ${item.label}`}
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {active ? <PaymentPanel payment={active} onClose={() => setActive(null)} /> : null}
    </section>
  );
}

function PaymentHistorySection() {
  const { status } = useAuth();
  const payments = usePaymentsQuery(1);

  if (status !== 'signed-in') return null;

  return (
    <section aria-labelledby="payments-heading">
      <h2 id="payments-heading" className="text-lg font-medium">
        Riwayat top-up
      </h2>

      {payments.isPending ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">Memuat riwayat top-up…</p>
      ) : null}

      {payments.isError ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          Riwayat top-up tidak dapat dimuat.
        </p>
      ) : null}

      {payments.data && payments.data.total === 0 ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">
          Belum ada transaksi top-up.
        </p>
      ) : null}

      {payments.data && payments.data.items.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {payments.data.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4 text-sm"
            >
              <div>
                <p className="font-medium">{PAYMENT_STATUS_LABELS[item.status]}</p>
                <p className="text-[var(--color-content-muted)]">
                  {item.orderId} &bull; {formatDateTimeId(item.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-medium">{formatIdr(item.amountIdr)}</p>
                <p className="text-xs text-[var(--color-content-muted)]">
                  {formatCredits(item.credits)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TransactionHistory() {
  const { status } = useAuth();
  const [page, setPage] = useState(1);
  const transactions = useCreditTransactionsQuery(page, PAGE_SIZE);

  if (status !== 'signed-in') return null;

  const total = transactions.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section aria-labelledby="history-heading">
      <h2 id="history-heading" className="text-lg font-medium">
        Riwayat kredit
      </h2>

      {transactions.isPending ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">Memuat riwayat…</p>
      ) : null}

      {transactions.isError ? (
        <p role="alert" className="mt-2 text-sm text-[var(--color-danger)]">
          Riwayat kredit tidak dapat dimuat.
        </p>
      ) : null}

      {transactions.data && transactions.data.total === 0 ? (
        <p className="mt-2 text-sm text-[var(--color-content-muted)]">
          Belum ada perubahan kredit.
        </p>
      ) : null}

      {transactions.data && transactions.data.items.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {transactions.data.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-4 text-sm"
            >
              <div>
                <p className="font-medium">{TRANSACTION_LABELS[item.type]}</p>
                <p className="text-[var(--color-content-muted)]">{item.description}</p>
                <p className="text-xs text-[var(--color-content-muted)]">
                  {formatDateTimeId(item.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p
                  className={
                    item.amount < 0
                      ? 'font-medium text-[var(--color-danger)]'
                      : 'font-medium text-[var(--color-success)]'
                  }
                >
                  {item.amount > 0 ? `+${item.amount}` : item.amount}
                </p>
                <p className="text-xs text-[var(--color-content-muted)]">
                  saldo {item.balanceAfter}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Kept outside the list branch: a page can legitimately come back empty. */}
      {transactions.data && totalPages > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-3 text-sm">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
            className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 disabled:opacity-60"
          >
            Sebelumnya
          </button>
          <span className="text-[var(--color-content-muted)]">
            Halaman {transactions.data.page} dari {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page >= totalPages}
            className="rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 disabled:opacity-60"
          >
            Berikutnya
          </button>
        </div>
      ) : null}
    </section>
  );
}

type CreditsTab = 'summary' | 'credits' | 'topups';

const CREDITS_TABS: Array<{ id: CreditsTab; label: string; icon: typeof CreditCard }> = [
  { id: 'summary', label: 'Saldo & harga', icon: Coins },
  { id: 'credits', label: 'Riwayat kredit', icon: ReceiptText },
  { id: 'topups', label: 'Riwayat top-up', icon: CreditCard },
];

function parseCreditsTab(value: string | null): CreditsTab {
  if (value === 'credits' || value === 'topups' || value === 'summary') return value;
  return 'summary';
}

function CreditsTabs({ status }: { status: ReturnType<typeof useAuth>['status'] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tab = parseCreditsTab(searchParams.get('tab'));
  const signedIn = status === 'signed-in';

  function selectTab(nextTab: CreditsTab) {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('tab', nextTab);
        return next;
      },
      { replace: true },
    );
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = CREDITS_TABS.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    const target = CREDITS_TABS[nextIndex];
    if (!target) return;
    selectTab(target.id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Kredit dan riwayat">
      {signedIn ? (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kredit dan riwayat">
          {CREDITS_TABS.map((item, index) => {
            const Icon = item.icon;
            const selected = tab === item.id;

            return (
              <button
                key={item.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                id={`credits-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`credits-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                  selected
                    ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-[var(--color-brand-contrast)]'
                    : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] text-[var(--color-content-muted)] hover:text-[var(--color-content)]'
                }`}
              >
                <Icon aria-hidden className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {tab === 'credits' && signedIn ? (
        <div
          id="credits-panel-credits"
          role="tabpanel"
          aria-labelledby="credits-tab-credits"
          tabIndex={0}
        >
          <TransactionHistory />
        </div>
      ) : tab === 'topups' && signedIn ? (
        <div
          id="credits-panel-topups"
          role="tabpanel"
          aria-labelledby="credits-tab-topups"
          tabIndex={0}
        >
          <PaymentHistorySection />
        </div>
      ) : (
        <div
          id={signedIn ? 'credits-panel-summary' : undefined}
          role={signedIn ? 'tabpanel' : undefined}
          aria-labelledby={signedIn ? 'credits-tab-summary' : undefined}
          tabIndex={signedIn ? 0 : undefined}
        >
          <div className="flex flex-col gap-8">
            <WalletCard />
            <TopUpSection />
            <PricingSection />
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Credits and pricing.
 *
 * The price list is public; the wallet and the ledger need a session. Rupiah is shown
 * only for top-up packages, because credits are the only unit users spend.
 */
export function CreditsPage() {
  const { status } = useAuth();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
      <header>
        {/* Guests have no dashboard shell, so this is their way back. It sits at the top because
            the page is long, and a link at the bottom would be out of reach from the top-up panel. */}
        {status === 'signed-in' ? null : (
          <Link to="/" className="mb-4 inline-block text-sm font-medium text-[var(--color-brand)]">
            ← Kembali ke beranda
          </Link>
        )}
        <h1 className="text-3xl font-semibold tracking-tight">Kredit &amp; Harga</h1>
        <p className="mt-1 text-sm text-[var(--color-content-muted)]">
          Satu dompet kredit untuk pencarian kerja dan rekrutmen. Tanpa langganan.
        </p>
      </header>

      <CreditsTabs status={status} />
    </div>
  );
}
