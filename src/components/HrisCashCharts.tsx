import React from 'react';
import { ReShoesCard, SectionHeader } from './SharedComponents';
import type { HrisAnalyticsSummary } from '../domain/hrisAttendanceEngine';
import type { KasDapurLedgerAnalytics } from '../domain/kasDapurEngine';
import type { AttendanceRecord } from '../types/models';
import { formatCompactRupiah, formatRupiah } from '../utils/formatters';

export const DailyAttendanceStackedChart: React.FC<{
  series: HrisAnalyticsSummary['dailyTrend'];
}> = ({ series }) => {
  if (series.length === 0) {
    return (
      <ReShoesCard>
        <SectionHeader title="Kehadiran Harian Bulan Berjalan" subtitle="Belum ada catatan absensi pada periode ini." />
      </ReShoesCard>
    );
  }
  const visible = series.slice(-20);
  const maxY = Math.max(4, ...visible.map((d) => d.present + d.late + d.absent));
  const width = 640;
  const height = 210;
  const padL = 32;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const barW = Math.max(8, Math.min(22, chartW / Math.max(1, visible.length) - 4));

  return (
    <ReShoesCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeader
          title="Grafik Kehadiran Harian (Stacked)"
          subtitle="Distribusi Hadir Tepat Waktu, Terlambat, dan Alpa per tanggal"
        />
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Hadir
          </span>
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Telat
          </span>
          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Alpa
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full min-w-[420px]">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + chartH * (1 - t);
            return (
              <g key={t}>
                <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--border-default)" strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--text-muted)">
                  {Math.round(maxY * t)}
                </text>
              </g>
            );
          })}
          {visible.map((d, idx) => {
            const step = chartW / Math.max(1, visible.length);
            const x = padL + idx * step + (step - barW) / 2;
            const hPresent = (d.present / maxY) * chartH;
            const hLate = (d.late / maxY) * chartH;
            const hAbsent = (d.absent / maxY) * chartH;
            const yPresent = padT + chartH - hPresent;
            const yLate = yPresent - hLate;
            const yAbsent = yLate - hAbsent;
            return (
              <g key={d.date}>
                {hPresent > 0 && <rect x={x} y={yPresent} width={barW} height={hPresent} rx={2} fill="#10b981" />}
                {hLate > 0 && <rect x={x} y={yLate} width={barW} height={hLate} rx={2} fill="#f59e0b" />}
                {hAbsent > 0 && <rect x={x} y={yAbsent} width={barW} height={hAbsent} rx={2} fill="#f43f5e" />}
                <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </ReShoesCard>
  );
};

export const MonthlyAttendanceTrendLineChart: React.FC<{
  series: HrisAnalyticsSummary['dailyTrend'];
}> = ({ series }) => {
  const visible = series.slice(-24);
  if (visible.length === 0) return null;

  const width = 640;
  const height = 195;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const points = visible.map((d, idx) => {
    const total = d.present + d.late + d.absent;
    const rate = total > 0 ? Math.round(((d.present + d.late) / total) * 100) : 100;
    const onTimeRate = total > 0 ? Math.round((d.present / total) * 100) : 100;
    const x = padL + (visible.length === 1 ? chartW / 2 : (idx / (visible.length - 1)) * chartW);
    return {
      ...d,
      x,
      yPresence: padT + chartH * (1 - rate / 100),
      yOnTime: padT + chartH * (1 - onTimeRate / 100),
    };
  });

  const pathPresence = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yPresence.toFixed(1)}`).join(' ');
  const pathOnTime = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yOnTime.toFixed(1)}`).join(' ');

  return (
    <ReShoesCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeader
          title="Tren Kedisiplinan & Kehadiran (%)"
          subtitle="Rasio kehadiran total vs rasio tepat waktu harian"
        />
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
            <span className="h-2 w-4 rounded-full bg-sky-500" /> Kehadiran Total
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="h-2 w-4 rounded-full bg-emerald-500" /> Tepat Waktu
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full min-w-[420px]">
          {[0, 50, 100].map((pct) => {
            const y = padT + chartH * (1 - pct / 100);
            return (
              <g key={pct}>
                <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--border-default)" strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--text-muted)">
                  {pct}%
                </text>
              </g>
            );
          })}
          <path d={pathPresence} fill="none" stroke="#0ea5e9" strokeWidth="2.5" strokeLinejoin="round" />
          <path d={pathOnTime} fill="none" stroke="#10b981" strokeWidth="2.2" strokeDasharray="4 2" strokeLinejoin="round" />
          {points.map((p) => (
            <g key={p.date}>
              <circle cx={p.x} cy={p.yPresence} r="3" fill="#0ea5e9" />
              <circle cx={p.x} cy={p.yOnTime} r="2.8" fill="#10b981" />
              <text x={p.x} y={height - 6} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
                {p.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </ReShoesCard>
  );
};

export const WeekdayLateChart: React.FC<{
  weekdayLateCounts: HrisAnalyticsSummary['weekdayLateCounts'];
}> = ({ weekdayLateCounts }) => {
  const maxVal = Math.max(1, ...weekdayLateCounts.map((w) => w.lateCount + w.absentCount));
  return (
    <ReShoesCard className="space-y-3">
      <SectionHeader
        title="Pola Keterlambatan & Alpa per Hari"
        subtitle="Deteksi hari paling rawan terlambat sepanjang bulan"
      />
      <div className="space-y-2.5">
        {weekdayLateCounts.map((item) => {
          const latePct = Math.round((item.lateCount / maxVal) * 100);
          const absentPct = Math.round((item.absentCount / maxVal) * 100);
          return (
            <div key={item.dayLabel} className="grid grid-cols-[44px_1fr_76px] items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">{item.dayLabel}</span>
              <div className="flex h-3 overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                {latePct > 0 && <div className="h-full bg-amber-500" style={{ width: `${latePct}%` }} />}
                {absentPct > 0 && <div className="h-full bg-rose-500" style={{ width: `${absentPct}%` }} />}
              </div>
              <span className="font-mono-num text-right text-[11px] text-[var(--text-muted)]">
                {item.lateCount}T / {item.absentCount}A
              </span>
            </div>
          );
        })}
      </div>
    </ReShoesCard>
  );
};

export const PenaltyFunnelCard: React.FC<{
  analytics: HrisAnalyticsSummary;
}> = ({ analytics }) => {
  const total = Math.max(1, analytics.totalPenaltiesCreatedRp);
  const collectedPct = Math.round((analytics.totalPenaltiesCollectedRp / total) * 100);
  const waivedPct = Math.round((analytics.totalPenaltiesWaivedRp / total) * 100);
  const pendingPct = Math.max(0, 100 - collectedPct - waivedPct);

  return (
    <ReShoesCard className="space-y-3">
      <SectionHeader
        title="Funnel Denda Absensi → Kas Dapur"
        subtitle="Denda tidak memotong payroll komisi; hanya masuk Kas Dapur saat disetor"
      />
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
        {collectedPct > 0 && <div className="h-full bg-emerald-500" style={{ width: `${collectedPct}%` }} />}
        {pendingPct > 0 && <div className="h-full bg-amber-500" style={{ width: `${pendingPct}%` }} />}
        {waivedPct > 0 && <div className="h-full bg-slate-400" style={{ width: `${waivedPct}%` }} />}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-default)] p-2.5">
          <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Terbentuk</div>
          <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
            {formatCompactRupiah(analytics.totalPenaltiesCreatedRp)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
          <div className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">Disetor Kas Dapur</div>
          <div className="font-mono-num mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {formatCompactRupiah(analytics.totalPenaltiesCollectedRp)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
          <div className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400">Menunggu Setor</div>
          <div className="font-mono-num mt-0.5 text-sm font-bold text-amber-600 dark:text-amber-400">
            {formatCompactRupiah(analytics.totalPenaltiesPendingRp)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] p-2.5">
          <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Dibebaskan (Waived)</div>
          <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-secondary)]">
            {formatCompactRupiah(analytics.totalPenaltiesWaivedRp)}
          </div>
        </div>
      </div>
    </ReShoesCard>
  );
};

export const KasDapurCashflowChart: React.FC<{
  analytics: KasDapurLedgerAnalytics;
}> = ({ analytics }) => {
  const visible = analytics.dailyCashflowSeries.slice(-18);
  if (visible.length === 0) {
    return (
      <ReShoesCard>
        <SectionHeader title="Arus Kas Masuk vs Keluar Kas Dapur" subtitle="Belum ada transaksi Kas Dapur bulan ini." />
      </ReShoesCard>
    );
  }

  const width = 640;
  const height = 220;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxFlow = Math.max(
    10000,
    ...visible.map((d) => Math.max(d.incomeRp, d.expenseRp, Math.abs(d.closingBalanceRp))),
  );
  const barW = Math.max(6, Math.min(14, chartW / Math.max(1, visible.length) / 2.4));

  const balPoints = visible
    .map((d, idx) => {
      const step = chartW / Math.max(1, visible.length);
      const x = padL + idx * step + step / 2;
      const y = padT + chartH * (1 - Math.max(0, d.closingBalanceRp) / maxFlow);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <ReShoesCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeader
          title="Kas Masuk vs Kas Keluar & Tren Saldo Akhir"
          subtitle="Monitoring pergerakan harian Kas Dapur (Setoran Owner, Denda, & Pengeluaran)"
        />
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Masuk
          </span>
          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Keluar
          </span>
          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
            <span className="h-2 w-4 rounded-full bg-sky-500" /> Saldo
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full min-w-[440px]">
          {[0, 0.5, 1].map((t) => {
            const y = padT + chartH * (1 - t);
            return (
              <g key={t}>
                <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="var(--border-default)" strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--text-muted)">
                  {formatCompactRupiah(Math.round(maxFlow * t))}
                </text>
              </g>
            );
          })}
          {visible.map((d, idx) => {
            const step = chartW / Math.max(1, visible.length);
            const centerX = padL + idx * step + step / 2;
            const hInc = (d.incomeRp / maxFlow) * chartH;
            const hExp = (d.expenseRp / maxFlow) * chartH;
            return (
              <g key={d.date}>
                {hInc > 0 && (
                  <rect
                    x={centerX - barW - 1}
                    y={padT + chartH - hInc}
                    width={barW}
                    height={hInc}
                    rx={2}
                    fill="#10b981"
                  />
                )}
                {hExp > 0 && (
                  <rect
                    x={centerX + 1}
                    y={padT + chartH - hExp}
                    width={barW}
                    height={hExp}
                    rx={2}
                    fill="#f43f5e"
                  />
                )}
                <text x={centerX} y={height - 8} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
                  {d.label}
                </text>
              </g>
            );
          })}
          <path d={balPoints} fill="none" stroke="#0ea5e9" strokeWidth="2.3" strokeLinejoin="round" />
        </svg>
      </div>
    </ReShoesCard>
  );
};

export const KasDapurCategoryAndSourceCharts: React.FC<{
  analytics: KasDapurLedgerAnalytics;
}> = ({ analytics }) => {
  const expenses = analytics.categoryBreakdown.filter((c) => c.direction === 'DEBIT').slice(0, 6);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      <ReShoesCard className="space-y-3">
        <SectionHeader
          title="Komposisi Pengeluaran Kas Dapur"
          subtitle="Top kategori belanja pantry & kebutuhan harian"
        />
        {expenses.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Belum ada pengeluaran tercatat pada periode ini.</p>
        ) : (
          <div className="space-y-2.5">
            {expenses.map((cat) => (
              <div key={cat.categoryId} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-[var(--text-primary)]">{cat.categoryName}</span>
                  <span className="font-mono-num shrink-0 text-[var(--text-secondary)]">
                    {formatRupiah(cat.totalRp)} ({cat.sharePct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.max(4, cat.sharePct)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </ReShoesCard>

      <ReShoesCard className="space-y-3">
        <SectionHeader
          title="Komposisi Sumber Pemasukan Kas Dapur"
          subtitle="Perbandingan Setoran Owner vs Alokasi Denda Absensi vs Lainnya"
        />
        <div className="flex h-5 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
          {analytics.sourceComposition.ownerDepositPct > 0 && (
            <div className="h-full bg-sky-500" style={{ width: `${analytics.sourceComposition.ownerDepositPct}%` }} />
          )}
          {analytics.sourceComposition.penaltyAllocationPct > 0 && (
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${analytics.sourceComposition.penaltyAllocationPct}%` }}
            />
          )}
          {analytics.sourceComposition.otherIncomePct > 0 && (
            <div className="h-full bg-purple-500" style={{ width: `${analytics.sourceComposition.otherIncomePct}%` }} />
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-2.5">
            <div className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400">
              Setoran Owner ({analytics.sourceComposition.ownerDepositPct}%)
            </div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {formatRupiah(analytics.monthOwnerDepositRp)}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5">
            <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
              Denda Absensi ({analytics.sourceComposition.penaltyAllocationPct}%)
            </div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {formatRupiah(analytics.monthPenaltyAllocationRp)}
            </div>
          </div>
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-2.5">
            <div className="text-[10px] font-bold uppercase text-purple-600 dark:text-purple-400">
              Lainnya ({analytics.sourceComposition.otherIncomePct}%)
            </div>
            <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--text-primary)]">
              {formatRupiah(analytics.monthOtherIncomeRp)}
            </div>
          </div>
        </div>
      </ReShoesCard>
    </div>
  );
};

export const GpsRadiusRadarChart: React.FC<{
  officeLat: number;
  officeLng: number;
  allowedRadiusMeters: number;
  records: AttendanceRecord[];
}> = ({ officeLat, officeLng, allowedRadiusMeters, records }) => {
  const geoRecs = records.filter((r) => r.checkInLat != null && r.checkInLng != null).slice(0, 24);
  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const maxPlotRadiusM = Math.max(allowedRadiusMeters * 2, 200);
  const rPx = 88;
  const allowedPx = Math.min(rPx, (allowedRadiusMeters / maxPlotRadiusM) * rPx);

  return (
    <ReShoesCard className="space-y-2.5">
      <SectionHeader
        title="Peta Sebaran Titik Check-In (Radius Workshop)"
        subtitle={`Titik tengah bengkel • Radius izin ${allowedRadiusMeters}m`}
      />
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-52 w-52 shrink-0 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50">
          <circle cx={cx} cy={cy} r={rPx} fill="none" stroke="var(--border-default)" strokeDasharray="3 3" />
          <circle cx={cx} cy={cy} r={allowedPx} fill="rgba(16,185,129,0.12)" stroke="#10b981" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r="4" fill="#0ea5e9" />
          <text x={cx + 6} y={cy - 4} fontSize="9" fontWeight="bold" fill="#0ea5e9">
            Bengkel
          </text>
          {geoRecs.map((rec) => {
            const dLatM = ((rec.checkInLat ?? officeLat) - officeLat) * 111320;
            const dLngM =
              ((rec.checkInLng ?? officeLng) - officeLng) * 111320 * Math.cos((officeLat * Math.PI) / 180);
            const pxX = cx + Math.max(-rPx, Math.min(rPx, (dLngM / maxPlotRadiusM) * rPx));
            const pxY = cy - Math.max(-rPx, Math.min(rPx, (dLatM / maxPlotRadiusM) * rPx));
            const isValid = rec.checkInGpsStatus === 'VALID';
            const isCritical = rec.checkInGpsStatus === 'MOCK_LOCATION' || rec.checkInGpsStatus === 'NEEDS_REVIEW';
            return (
              <circle
                key={rec.id}
                cx={pxX}
                cy={pxY}
                r="4.5"
                fill={isCritical ? '#f43f5e' : isValid ? '#10b981' : '#f59e0b'}
                stroke="#ffffff"
                strokeWidth="1"
              >
                <title>{`${rec.memberName} (${rec.attendanceDate}) · ${rec.checkInDistanceM ?? '-'}m · ${rec.checkInGpsStatus}`}</title>
              </circle>
            );
          })}
        </svg>
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-emerald-500" />
            <span className="text-[var(--text-primary)]">Hijau: Valid di dalam radius {allowedRadiusMeters}m</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-amber-500" />
            <span className="text-[var(--text-primary)]">Oranye: Di luar radius / akurasi rendah</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-rose-500" />
            <span className="text-[var(--text-primary)]">Merah: Indikasi Mock / Lompatan GPS ekstrem</span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Koordinat Pusat: <span className="font-mono-num">{officeLat.toFixed(5)}, {officeLng.toFixed(5)}</span>
          </p>
        </div>
      </div>
    </ReShoesCard>
  );
};
