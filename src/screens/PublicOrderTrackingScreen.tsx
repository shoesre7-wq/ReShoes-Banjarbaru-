import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, PackageCheck, RefreshCw, Search, ShieldCheck, Wrench } from 'lucide-react';

interface PublicTrackingStage {
  stageName: string;
  status: string;
}

interface PublicTrackingShoe {
  shoeCode: string;
  brand: string;
  model: string | null;
  color: string | null;
  serviceName: string;
  status: string;
  queueStatus: string;
  currentStageName: string;
  completedStages: number;
  totalStages: number;
  progressPct: number;
  deadlineMillis: number;
  stages: PublicTrackingStage[];
}

interface PublicOrderTrackingData {
  orderNumber: string;
  shopName: string;
  status: string;
  createdAt: number;
  deadlineMillis: number;
  totalShoes: number;
  completedShoes: number;
  shoes: PublicTrackingShoe[];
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
      return 'Perbaikan Ulang';
    case 'READY':
      return 'Siap Dikerjakan';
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

export const PublicOrderTrackingScreen: React.FC<{ initialOrderNumber: string }> = ({ initialOrderNumber }) => {
  const [query, setQuery] = useState(initialOrderNumber);
  const [activeCode, setActiveCode] = useState(initialOrderNumber.trim().toUpperCase());
  const [refreshSeq, setRefreshSeq] = useState(0);
  const [resolvedKey, setResolvedKey] = useState('');
  const [data, setData] = useState<PublicOrderTrackingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shoePage, setShoePage] = useState(1);
  const [expandedShoeStages, setExpandedShoeStages] = useState<Record<string, boolean>>({});

  const requestKey = activeCode ? `${activeCode}#${refreshSeq}` : '';
  const loading = Boolean(requestKey) && resolvedKey !== requestKey;

  useEffect(() => {
    if (!activeCode || !requestKey) return;
    let cancelled = false;
    const currentKey = requestKey;

    void (async () => {
      try {
        const apiBase = resolveApiBase();
        const res = await fetch(`${apiBase}/api/public/track/${encodeURIComponent(activeCode)}`, {
          cache: 'no-store',
        });
        const payload = (await res.json()) as PublicOrderTrackingData & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setData(null);
          setError(payload.error || 'Nomor order tidak ditemukan.');
        } else {
          setData(payload);
          setError(null);
        }
      } catch {
        if (cancelled) return;
        setData(null);
        setError('Gagal terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.');
      } finally {
        if (!cancelled) {
          setResolvedKey(currentKey);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeCode, requestKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCode = query.trim().replace(/^#+/, '').trim().toUpperCase();
    if (!nextCode) {
      setActiveCode('');
      setData(null);
      setError('Masukkan nomor order sesuai nota Anda.');
      return;
    }
    setQuery(nextCode);
    setError(null);
    setShoePage(1);
    if (nextCode === activeCode) {
      setRefreshSeq((prev) => prev + 1);
    } else {
      setActiveCode(nextCode);
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.pathname.toLowerCase().startsWith('/track/')) {
        url.pathname = '/';
      }
      url.searchParams.set('track', nextCode);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const allDone = data ? data.totalShoes > 0 && data.completedShoes >= data.totalShoes : false;

  return (
    <div className="min-h-screen bg-[#F4F6F7] px-3 py-4 text-[#06243A] sm:px-6">
      <div className="mx-auto max-w-xl space-y-3">
        {/* Header Brand */}
        <div className="flex items-center justify-between rounded-2xl bg-[#06243A] p-4 text-white shadow-sm">
          <div className="flex items-center gap-3">
            <img
              src="/images/reshoes-logo.png"
              alt="ReShoes Banjarbaru"
              className="h-11 w-11 rounded-xl border border-white/15 bg-[#031827] object-cover"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-[#F5C744]">
                {data?.shopName || 'ReShoes Banjarbaru'}
              </div>
              <div className="text-[11px] text-white/75">Pelacakan Status Sepatu</div>
            </div>
          </div>
          {activeCode && (
            <button
              type="button"
              disabled={loading}
              onClick={() => setRefreshSeq((prev) => prev + 1)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
              aria-label="Muat ulang status"
              title="Muat ulang status"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {/* Search Order Code */}
        <form
          onSubmit={handleSubmit}
          className="flex gap-2 rounded-2xl border border-[#D9E0E5] bg-white p-2.5 shadow-xs"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667887]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Contoh: ORD-2026-0001"
              className="w-full rounded-xl bg-[#EDF1F4] py-2.5 pl-9 pr-3 text-xs font-bold uppercase text-[#06243A] outline-none focus:ring-2 focus:ring-[#F5C744]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-[#06243A] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0B3452] disabled:opacity-60"
          >
            Cek Status
          </button>
        </form>

        {/* Loading */}
        {loading && (
          <div className="rounded-2xl border border-[#D9E0E5] bg-white p-8 text-center text-xs font-semibold text-[#667887]">
            Memuat status pengerjaan terbaru...
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        {/* Tracking Result */}
        {!loading && data && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[#D9E0E5] bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667887]">
                    Nomor Order
                  </div>
                  <div className="font-mono-num text-lg font-extrabold">{data.orderNumber}</div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    allDone
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {allDone ? <PackageCheck className="h-3.5 w-3.5" /> : <Wrench className="h-3.5 w-3.5" />}
                  {allDone ? 'Siap Diambil' : 'Sedang Diproses'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E6EBEF] pt-3 text-center text-xs">
                <div>
                  <div className="text-[10px] text-[#667887]">Masuk</div>
                  <div className="font-bold">{formatDateId(data.createdAt)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#667887]">Estimasi Selesai</div>
                  <div className="font-bold text-[#0369A1]">{formatDateId(data.deadlineMillis)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#667887]">Sepatu Selesai</div>
                  <div className="font-mono-num font-bold">
                    {data.completedShoes}/{data.totalShoes}
                  </div>
                </div>
              </div>
            </div>

            {(() => {
              const pageSize = 2;
              const totalPages = Math.max(1, Math.ceil(data.shoes.length / pageSize));
              const safePage = Math.min(Math.max(1, shoePage), totalPages);
              const pagedShoes = data.shoes.slice((safePage - 1) * pageSize, safePage * pageSize);
              return (
                <>
                  {pagedShoes.map((shoe) => {
                    const shoeDone = shoe.status === 'COMPLETED' || shoe.progressPct === 100;
                    const showStages = data.shoes.length === 1 || Boolean(expandedShoeStages[shoe.shoeCode]);
                    return (
                      <div
                        key={shoe.shoeCode}
                        className="space-y-2.5 rounded-2xl border border-[#D9E0E5] bg-white p-3.5 shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono-num text-[11px] font-bold text-[#667887]">
                              {shoe.shoeCode}
                            </div>
                            <div className="text-sm font-extrabold">
                              {shoe.brand} {shoe.model || ''}
                            </div>
                            <div className="text-xs font-semibold text-[#3E5263]">
                              {shoe.serviceName}
                              {shoe.color ? ` • ${shoe.color}` : ''}
                            </div>
                          </div>
                          <span
                            className={`font-mono-num shrink-0 rounded-lg px-2 py-1 text-xs font-extrabold ${
                              shoeDone ? 'bg-emerald-100 text-emerald-800' : 'bg-[#FEF6DC] text-[#B45309]'
                            }`}
                          >
                            {shoe.progressPct}%
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF1F4]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              shoeDone ? 'bg-emerald-600' : 'bg-[#06243A]'
                            }`}
                            style={{ width: `${Math.max(shoeDone ? 100 : 8, shoe.progressPct)}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 font-bold text-[#06243A]">
                            {shoeDone ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 text-amber-600" />
                            )}
                            {shoe.queueStatus === 'HOLD' ? 'Sementara Ditahan (Hold)' : shoe.currentStageName}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[#667887]">Est. {formatDateId(shoe.deadlineMillis)}</span>
                            {shoe.stages.length > 0 && data.shoes.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedShoeStages((prev) => ({
                                    ...prev,
                                    [shoe.shoeCode]: !prev[shoe.shoeCode],
                                  }))
                                }
                                className="rounded-lg border border-[#D9E0E5] px-2 py-0.5 text-[10px] font-bold text-[#06243A] hover:bg-[#F4F6F7]"
                              >
                                {showStages ? 'Tutup Tahapan' : `Tahapan (${shoe.stages.length})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Stage Timeline */}
                        {shoe.stages.length > 0 && showStages && (
                          <div className="space-y-1.5 border-t border-[#E6EBEF] pt-2.5">
                            {shoe.stages.map((st, idx) => {
                              const isApproved = st.status === 'APPROVED';
                              const isActive =
                                st.status === 'IN_PROGRESS' ||
                                st.status === 'CLAIMED' ||
                                st.status === 'PENDING_QC' ||
                                st.status === 'REWORK';
                              return (
                                <div key={`${shoe.shoeCode}_${idx}`} className="flex items-center justify-between text-xs">
                                  <span className="flex items-center gap-2">
                                    <span
                                      className={`h-2.5 w-2.5 rounded-full ${
                                        isApproved
                                          ? 'bg-emerald-600'
                                          : isActive
                                            ? 'bg-[#F5C744] ring-2 ring-[#F5C744]/40'
                                            : 'bg-[#CBD5E1]'
                                      }`}
                                    />
                                    <span className={isApproved ? 'font-semibold text-[#06243A]' : isActive ? 'font-bold text-[#06243A]' : 'text-[#667887]'}>
                                      {st.stageName}
                                    </span>
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold ${
                                      isApproved ? 'text-emerald-700' : isActive ? 'text-amber-700' : 'text-[#667887]'
                                    }`}
                                  >
                                    {stageBadgeText(st.status)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between rounded-2xl border border-[#D9E0E5] bg-white px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-[#667887]">
                        Sepatu {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, data.shoes.length)} dari {data.shoes.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setShoePage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-[#D9E0E5] px-2.5 py-1 font-bold disabled:opacity-40"
                        >
                          Sebelumnya
                        </button>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setShoePage((p) => Math.min(totalPages, p + 1))}
                          className="rounded-lg bg-[#06243A] px-2.5 py-1 font-bold text-white disabled:opacity-40"
                        >
                          Berikutnya
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            <div className="flex items-center justify-center gap-1.5 pt-2 text-center text-[11px] text-[#667887]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Untuk privasi Anda, harga &amp; data pribadi tidak ditampilkan di halaman ini.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
