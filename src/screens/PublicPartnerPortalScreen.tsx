import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  Tag,
  Wrench,
} from 'lucide-react';

interface PortalStage {
  stageName: string;
  status: string;
}

interface PortalShoe {
  shoeCode: string;
  brand: string;
  model: string | null;
  color: string | null;
  serviceName: string;
  status: string;
  currentStageName: string;
  completedStages: number;
  totalStages: number;
  progressPct: number;
  stages: PortalStage[];
}

interface PortalOrder {
  orderNumber: string;
  status: string;
  createdAt: number;
  deadlineMillis: number;
  totalShoes: number;
  completedShoes: number;
  pricePending: boolean;
  totalBillRp: number | null;
  amountPaidRp: number | null;
  remainingRp: number | null;
  paymentStatus: string;
  shoes: PortalShoe[];
}

interface PartnerPortalData {
  partnerName: string;
  partnerCode: string;
  partnerType: string;
  paymentTerms: string;
  shopName: string;
  updatedAt: number;
  summary: {
    totalOrders: number;
    inProgressOrders: number;
    completedOrders: number;
    pricePendingOrders: number;
    totalShoes: number;
    completedShoes: number;
    totalUnpaidRp: number;
  };
  orders: PortalOrder[];
}

function formatRupiahSafe(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'Belum Ditentukan';
  return `Rp${Math.max(0, Math.round(val)).toLocaleString('id-ID')}`;
}

function formatDateId(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '-';
  }
}

function statusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case 'COMPLETED':
      return {
        label: 'Selesai & Siap Ambil',
        cls: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
      };
    case 'IN_PROGRESS':
      return {
        label: 'Sedang Dikerjakan',
        cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30',
      };
    case 'CANCELLED':
      return {
        label: 'Dibatalkan',
        cls: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      };
    default:
      return {
        label: 'Dalam Antrean',
        cls: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      };
  }
}

function stageBadgeText(status: string): string {
  switch (status) {
    case 'APPROVED':
      return 'Selesai';
    case 'PENDING_QC':
      return 'Dicek QC';
    case 'IN_PROGRESS':
    case 'CLAIMED':
      return 'Dikerjakan';
    case 'REWORK':
      return 'Perbaikan';
    case 'READY':
      return 'Siap Kerja';
    default:
      return 'Menunggu';
  }
}

function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_SERVER_URL ?? '').trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isNativeShell =
      host === 'appassets.androidplatform.net' ||
      window.location.protocol === 'file:' ||
      Boolean((window as unknown as { __RESHOES_NATIVE_APK__?: boolean }).__RESHOES_NATIVE_APK__);
    if (isNativeShell && configured) return configured;
  }
  return '';
}

export const PublicPartnerPortalScreen: React.FC<{ token: string }> = ({ token }) => {
  const [data, setData] = useState<PartnerPortalData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshSeq, setRefreshSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'IN_PROGRESS' | 'COMPLETED' | 'PRICE_PENDING'>('ALL');
  const [query, setQuery] = useState('');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [orderPage, setOrderPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const apiBase = resolveApiBase();
        const res = await fetch(
          `${apiBase}/api/public/partner-portal?token=${encodeURIComponent(token)}`,
          { cache: 'no-store' },
        );
        const json = (await res.json()) as PartnerPortalData & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setData(null);
          setError(json.error || 'Link portal mitra tidak valid.');
        } else {
          setData(json);
          setError(null);
        }
      } catch {
        if (cancelled) return;
        setData(null);
        setError('Gagal terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, refreshSeq]);

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.orders.filter((o) => {
      if (filter === 'COMPLETED' && o.status !== 'COMPLETED') return false;
      if (filter === 'IN_PROGRESS' && (o.status === 'COMPLETED' || o.status === 'CANCELLED')) return false;
      if (filter === 'PRICE_PENDING' && !o.pricePending) return false;
      if (!q) return true;
      const matchOrder = o.orderNumber.toLowerCase().includes(q);
      const matchShoe = o.shoes.some((s) =>
        `${s.shoeCode} ${s.brand} ${s.model || ''} ${s.serviceName}`.toLowerCase().includes(q),
      );
      return matchOrder || matchShoe;
    });
  }, [data, filter, query]);

  return (
    <div className="min-h-screen bg-[#F4F6F7] text-[#10202E]">
      <header className="border-b border-[#DCE3E8] bg-[#101C28] text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/images/reshoes-logo.png"
              alt="ReShoes Banjarbaru"
              className="h-10 w-10 shrink-0 rounded-xl border border-[#E5B339]/40 bg-[#07111A] object-cover"
            />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-[#E5B339]">
                Portal Mitra {data ? `• ${data.partnerName}` : ''}
              </div>
              <div className="truncate text-[11px] text-slate-300">
                {data?.shopName || 'ReShoes Banjarbaru'} • Pantau status semua order secara langsung
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshSeq((n) => n + 1);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-3 px-4 py-4 pb-6">
        {loading && !data ? (
          <div className="rounded-2xl border border-[#DCE3E8] bg-white p-8 text-center text-xs font-semibold text-[#667887]">
            Memuat data portal mitra...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
            <div className="text-sm font-bold text-rose-700">Portal Tidak Dapat Dibuka</div>
            <p className="mt-1 text-xs text-rose-600">{error}</p>
            <p className="mt-2 text-[11px] text-slate-600">
              Silakan minta link portal terbaru dari admin workshop.
            </p>
          </div>
        ) : data ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE3E8] bg-white px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#C68A1E]" />
                <span className="font-bold">{data.partnerName}</span>
                <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {data.partnerCode}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#667887]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Akses hanya-baca • Diperbarui {formatDateId(data.updatedAt)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl border border-[#DCE3E8] bg-white p-3.5">
                <div className="text-[11px] font-medium text-[#667887]">Total Order</div>
                <div className="font-mono-num mt-0.5 text-xl font-extrabold">{data.summary.totalOrders}</div>
                <div className="text-[10px] text-[#667887]">
                  {data.summary.completedShoes}/{data.summary.totalShoes} pasang selesai
                </div>
              </div>
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5">
                <div className="text-[11px] font-medium text-sky-700">Dalam Proses</div>
                <div className="font-mono-num mt-0.5 text-xl font-extrabold text-sky-800">
                  {data.summary.inProgressOrders}
                </div>
                <div className="text-[10px] text-sky-700/80">Sedang dikerjakan</div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="text-[11px] font-medium text-emerald-700">Siap Ambil</div>
                <div className="font-mono-num mt-0.5 text-xl font-extrabold text-emerald-800">
                  {data.summary.completedOrders}
                </div>
                <div className="text-[10px] text-emerald-700/80">Semua sepatu selesai</div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-[11px] font-medium text-amber-800">Harga Pending</div>
                <div className="font-mono-num mt-0.5 text-xl font-extrabold text-amber-900">
                  {data.summary.pricePendingOrders}
                </div>
                <div className="text-[10px] text-amber-800/80">
                  Tagihan aktif: {formatRupiahSafe(data.summary.totalUnpaidRp)}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'IN_PROGRESS', label: 'Proses' },
                    { id: 'COMPLETED', label: 'Siap Ambil' },
                    { id: 'PRICE_PENDING', label: 'Harga Belum Ditentukan' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setFilter(chip.id);
                      setOrderPage(1);
                    }}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      filter === chip.id
                        ? 'bg-[#101C28] text-white'
                        : 'border border-[#DCE3E8] bg-white text-[#4A5C6A] hover:bg-slate-50'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#667887]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOrderPage(1);
                  }}
                  placeholder="Cari no. order / merek sepatu..."
                  className="w-full rounded-xl border border-[#DCE3E8] bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-[#101C28]"
                />
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE3E8] bg-white p-8 text-center text-xs text-[#667887]">
                Tidak ada order yang cocok dengan filter saat ini.
              </div>
            ) : (() => {
              const pageSize = 4;
              const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
              const safePage = Math.min(Math.max(1, orderPage), totalPages);
              const pagedOrders = filteredOrders.slice((safePage - 1) * pageSize, safePage * pageSize);
              return (
              <div className="space-y-3">
                {pagedOrders.map((order) => {
                  const st = statusMeta(order.status);
                  const isOpen = expandedOrder === order.orderNumber;
                  return (
                    <div
                      key={order.orderNumber}
                      className="overflow-hidden rounded-2xl border border-[#DCE3E8] bg-white shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-num text-sm font-extrabold">{order.orderNumber}</span>
                            <span className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                              {st.label}
                            </span>
                            {order.pricePending && (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                <Tag className="h-3 w-3" />
                                Harga Belum Ditentukan
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#667887]">
                            <span>Masuk: {formatDateId(order.createdAt)}</span>
                            <span>Estimasi: {formatDateId(order.deadlineMillis)}</span>
                            <span className="font-semibold text-[#10202E]">
                              {order.completedShoes}/{order.totalShoes} pasang selesai
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-right">
                          <div className="text-xs">
                            <div className="text-[10px] text-[#667887]">
                              {order.pricePending ? 'Harga' : order.remainingRp && order.remainingRp > 0 ? 'Sisa Tagihan' : 'Pembayaran'}
                            </div>
                            <div className="font-mono-num font-extrabold">
                              {order.pricePending
                                ? 'Belum Ditentukan'
                                : order.remainingRp && order.remainingRp > 0
                                  ? formatRupiahSafe(order.remainingRp)
                                  : 'LUNAS'}
                            </div>
                          </div>
                          <a
                            href={`/?track=${encodeURIComponent(order.orderNumber)}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#DCE3E8] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Lacak
                          </a>
                          <button
                            type="button"
                            onClick={() => setExpandedOrder(isOpen ? null : order.orderNumber)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#101C28] px-2.5 py-1.5 text-[11px] font-bold text-white"
                          >
                            {isOpen ? (
                              <>
                                Tutup <ChevronUp className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                Detail ({order.shoes.length}) <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="space-y-2.5 border-t border-[#E6ECEF] bg-[#F8FAFB] p-4">
                          {order.shoes.map((shoe) => (
                            <div
                              key={shoe.shoeCode}
                              className="rounded-xl border border-[#DCE3E8] bg-white p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-mono-num mr-2 text-[10px] font-bold text-[#C68A1E]">
                                    {shoe.shoeCode}
                                  </span>
                                  <span className="font-bold">
                                    {shoe.brand} {shoe.model || ''}
                                  </span>
                                  <span className="ml-1.5 text-[11px] text-[#667887]">
                                    • {shoe.serviceName}
                                  </span>
                                </div>
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                                  {shoe.status === 'COMPLETED' ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : shoe.progressPct > 0 ? (
                                    <Wrench className="h-3.5 w-3.5 text-sky-600" />
                                  ) : (
                                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                                  )}
                                  {shoe.currentStageName}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    shoe.status === 'COMPLETED' ? 'bg-emerald-500' : 'bg-[#E5B339]'
                                  }`}
                                  style={{ width: `${Math.max(6, shoe.progressPct)}%` }}
                                />
                              </div>
                              {shoe.stages.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {shoe.stages.map((stItem, idx) => (
                                    <span
                                      key={`${shoe.shoeCode}-${idx}`}
                                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                        stItem.status === 'APPROVED'
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : stItem.status === 'IN_PROGRESS' || stItem.status === 'CLAIMED'
                                            ? 'bg-sky-50 text-sky-700'
                                            : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {stItem.stageName}: {stageBadgeText(stItem.status)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between rounded-2xl border border-[#DCE3E8] bg-white px-4 py-2.5 text-xs">
                    <span className="font-semibold text-[#667887]">
                      Order {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredOrders.length)} dari {filteredOrders.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-[#DCE3E8] px-3 py-1 font-bold disabled:opacity-40"
                      >
                        Sebelumnya
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setOrderPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded-lg bg-[#101C28] px-3 py-1 font-bold text-white disabled:opacity-40"
                      >
                        Berikutnya
                      </button>
                    </div>
                  </div>
                )}
              </div>
              );
            })()}
          </>
        ) : null}
      </main>
    </div>
  );
};
