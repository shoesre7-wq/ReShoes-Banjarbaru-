import React, { useState } from 'react';
import { CheckCircle2, Globe, ShieldAlert } from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../../components/SharedComponents';
import type { MarketingOverviewPayload } from '../../store/ReShoesContext';
import type { MarketingAgentSettings, MarketingSourceVerificationStatus } from '../../types/models';
import { formatDateTime } from '../../utils/formatters';
import type { MarketingSubmenuId } from './MarketingOverviewAndResearchPanel';

interface SourcesSettingsPanelProps {
  activeTab: MarketingSubmenuId;
  overview: MarketingOverviewPayload;
  onVerifySourceUrl: (params: { url: string; sourceId?: string; jobId?: string }) => Promise<void>;
  onUpdateSettings: (patch: Partial<MarketingAgentSettings>) => Promise<void>;
}

const VERIFY_TONE: Record<MarketingSourceVerificationStatus, 'success' | 'info' | 'warning' | 'error'> = {
  VERIFIED: 'success',
  REACHABLE: 'info',
  UNVERIFIED: 'warning',
  BLOCKED_OR_FAILED: 'error',
};

export const MarketingSourcesAndSettingsPanel: React.FC<SourcesSettingsPanelProps> = ({
  activeTab,
  overview,
  onVerifySourceUrl,
  onUpdateSettings,
}) => {
  const { sources, settings, logs, webStatus } = overview;

  const [manualUrl, setManualUrl] = useState('');
  const [verifyingUrl, setVerifyingUrl] = useState<string | null>(null);
  const [sourcesPage, setSourcesPage] = useState(1);
  const [logsPage, setLogsPage] = useState(1);
  const [settingsSubTab, setSettingsSubTab] = useState<'CONFIG' | 'LOGS'>('CONFIG');

  // Settings local form synced to settings.updatedAt
  const [syncedUpdatedAt, setSyncedUpdatedAt] = useState(settings.updatedAt);
  const [webEnabled, setWebEnabled] = useState(settings.webResearchEnabled);
  const [marketRegion, setMarketRegion] = useState(settings.marketRegion);
  const [domainsInput, setDomainsInput] = useState(settings.allowedSourceDomains.join(', '));
  const [schedDaily, setSchedDaily] = useState(settings.scheduleDailyEnabled);
  const [schedWeekly, setSchedWeekly] = useState(settings.scheduleWeeklyEnabled);
  const [schedMonthly, setSchedMonthly] = useState(settings.scheduleMonthlyEnabled);
  const [autoTriggers, setAutoTriggers] = useState(settings.autoTriggerScansEnabled);
  const [minDays, setMinDays] = useState(settings.minPredictiveDaysCoverage);
  const [minOrders, setMinOrders] = useState(settings.minPredictiveOrdersCount);
  const [piiMasking, setPiiMasking] = useState(settings.piiMaskingEnabled);
  const [retentionDays, setRetentionDays] = useState(settings.dataRetentionDays);
  const [savingSettings, setSavingSettings] = useState(false);

  if (settings.updatedAt !== syncedUpdatedAt) {
    setSyncedUpdatedAt(settings.updatedAt);
    setWebEnabled(settings.webResearchEnabled);
    setMarketRegion(settings.marketRegion);
    setDomainsInput(settings.allowedSourceDomains.join(', '));
    setSchedDaily(settings.scheduleDailyEnabled);
    setSchedWeekly(settings.scheduleWeeklyEnabled);
    setSchedMonthly(settings.scheduleMonthlyEnabled);
    setAutoTriggers(settings.autoTriggerScansEnabled);
    setMinDays(settings.minPredictiveDaysCoverage);
    setMinOrders(settings.minPredictiveOrdersCount);
    setPiiMasking(settings.piiMaskingEnabled);
    setRetentionDays(settings.dataRetentionDays);
  }

  if (activeTab === 'SOURCES') {
    const srcPageSize = 5;
    const safeSrcPage = Math.min(Math.max(1, sourcesPage), Math.max(1, Math.ceil(sources.length / srcPageSize)));
    const pagedSources = sources.slice((safeSrcPage - 1) * srcPageSize, safeSrcPage * srcPageSize);

    return (
      <div className="space-y-3">
        <ReShoesCard>
          <SectionHeader
            title="Verifikasi URL Publik Aman (SSRF-Hardened)"
            subtitle="Periksa halaman web pasar atau kompetitor publik secara langsung; host localhost/IP privat/metadata diblokir otomatis"
          />
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="https://contoh-situs-publik.com/artikel-atau-profil"
              className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={!manualUrl.trim() || verifyingUrl !== null}
              onClick={async () => {
                setVerifyingUrl(manualUrl.trim());
                await onVerifySourceUrl({ url: manualUrl.trim() });
                setVerifyingUrl(null);
                setManualUrl('');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-gold)] px-4 py-2 text-xs font-extrabold text-[#101C28] disabled:opacity-50"
            >
              <Globe className="h-3.5 w-3.5" />
              {verifyingUrl ? 'Memverifikasi...' : 'Verifikasi & Catat Sumber'}
            </button>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--warning)]" />
            <span>
              Konektor menolak skema non-http(s), redirect manual, alamat IP privat/loopback, serta domain di luar allowlist (jika diisi).
            </span>
          </div>
        </ReShoesCard>

        <ReShoesCard>
          <SectionHeader
            title="Daftar Sumber Riset Tercatat"
            subtitle="Setiap temuan internal maupun eksternal mencatat URL, domain, trust tier, status verifikasi, dan timestamp akses"
          />
          {sources.length === 0 ? (
            <div className="mt-4">
              <EmptyStateCard
                icon={<Globe className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Sumber Riset Tercatat"
                subtitle="Sumber akan tercatat otomatis setiap kali riset AI dijalankan atau URL publik diverifikasi manual."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {pagedSources.map((src) => (
                <div
                  key={src.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[var(--text-primary)]">{src.title}</div>
                      <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {src.sourceType} · {src.trustTier} · {src.domain || 'internal'} · Diakses {formatDateTime(src.accessedAt)}
                      </div>
                      {src.url && (
                        <div className="mt-1 truncate text-[11px] text-[var(--brand-gold)]">{src.url}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={src.verificationStatus} tone={VERIFY_TONE[src.verificationStatus]} />
                      {src.url && src.sourceType !== 'INTERNAL_DB' && (
                        <button
                          type="button"
                          disabled={verifyingUrl !== null}
                          onClick={async () => {
                            setVerifyingUrl(src.id);
                            await onVerifySourceUrl({ url: src.url!, sourceId: src.id, jobId: src.jobId });
                            setVerifyingUrl(null);
                          }}
                          className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold"
                        >
                          {verifyingUrl === src.id ? 'Cek...' : 'Re-Verifikasi'}
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{src.snippet}</p>
                  {src.relevanceNotes && (
                    <div className="mt-1 text-[10px] text-[var(--text-muted)]">Catatan: {src.relevanceNotes}</div>
                  )}
                </div>
              ))}
              <PaginationBar
                currentPage={safeSrcPage}
                totalItems={sources.length}
                pageSize={srcPageSize}
                onPageChange={setSourcesPage}
                itemLabel="sumber"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  // activeTab === 'SETTINGS'
  const logsPageSize = 6;
  const safeLogsPage = Math.min(Math.max(1, logsPage), Math.max(1, Math.ceil(logs.length / logsPageSize)));
  const pagedLogs = logs.slice((safeLogsPage - 1) * logsPageSize, safeLogsPage * logsPageSize);

  return (
    <div className="space-y-3">
      <CompactTabBar
        ariaLabel="Subtab Pengaturan dan Log Agent"
        activeTab={settingsSubTab}
        onChange={setSettingsSubTab}
        tabs={[
          { id: 'CONFIG', label: 'Pengaturan Agent & Guardrail' },
          { id: 'LOGS', label: 'Log Eksekusi & Audit Agent', count: logs.length },
        ]}
      />

      {settingsSubTab === 'CONFIG' && (
      <ReShoesCard>
        <SectionHeader
          title="Pengaturan & Tata Kelola AI Marketing Agent (Owner-Only)"
          subtitle="Kontrol riset web, batas domain publik, jadwal otomatis, privasi PII, dan ambang batas analisa prediktif"
        />

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/45 p-3.5 text-xs">
            <div className="font-extrabold text-[var(--text-primary)]">Konektor Riset Web & Wilayah Pasar</div>
            <label className="flex items-center justify-between gap-2">
              <span>Aktifkan Web Research (Google Search Grounding)</span>
              <input
                type="checkbox"
                checked={webEnabled}
                onChange={(e) => setWebEnabled(e.target.checked)}
                className="h-4 w-4 rounded"
              />
            </label>
            <div className="text-[11px] text-[var(--text-muted)]">
              Status Server: <strong>{webStatus.status}</strong> — {webStatus.reason}
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Wilayah Target Riset</label>
              <input
                type="text"
                value={marketRegion}
                onChange={(e) => setMarketRegion(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">
                Allowlist Domain Sumber Publik (pisahkan koma; kosong = semua domain publik aman)
              </label>
              <input
                type="text"
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder="bps.go.id, instagram.com, google.com"
                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/45 p-3.5 text-xs">
            <div className="font-extrabold text-[var(--text-primary)]">Jadwal, Privasi & Guardrail Prediktif</div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={schedDaily} onChange={(e) => setSchedDaily(e.target.checked)} />
                <span>Jadwal Harian</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={schedWeekly} onChange={(e) => setSchedWeekly(e.target.checked)} />
                <span>Jadwal Mingguan</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={schedMonthly} onChange={(e) => setSchedMonthly(e.target.checked)} />
                <span>Jadwal Bulanan</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={autoTriggers} onChange={(e) => setAutoTriggers(e.target.checked)} />
                <span>Auto Trigger Scan</span>
              </label>
            </div>
            <label className="flex items-center justify-between gap-2 pt-1">
              <span>Samarkan Identitas Pelanggan (PII Masking ke AI)</span>
              <input
                type="checkbox"
                checked={piiMasking}
                onChange={(e) => setPiiMasking(e.target.checked)}
                className="h-4 w-4 rounded"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold text-[var(--text-muted)]">Min Hari Prediktif</label>
                <input
                  type="number"
                  min={7}
                  max={90}
                  value={minDays}
                  onChange={(e) => setMinDays(Number(e.target.value) || 14)}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-[var(--text-muted)]">Min Order Prediktif</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={minOrders}
                  onChange={(e) => setMinOrders(Number(e.target.value) || 10)}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-[var(--text-muted)]">Retensi (Hari)</label>
                <input
                  type="number"
                  min={30}
                  max={730}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value) || 180)}
                  className="font-mono-num w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={savingSettings}
            onClick={async () => {
              setSavingSettings(true);
              const parsedDomains = domainsInput
                .split(',')
                .map((d) => d.trim().toLowerCase())
                .filter(Boolean);
              await onUpdateSettings({
                webResearchEnabled: webEnabled,
                searchProvider: webEnabled ? 'GEMINI_GOOGLE_SEARCH' : 'DISABLED',
                marketRegion,
                allowedSourceDomains: parsedDomains,
                scheduleDailyEnabled: schedDaily,
                scheduleWeeklyEnabled: schedWeekly,
                scheduleMonthlyEnabled: schedMonthly,
                autoTriggerScansEnabled: autoTriggers,
                minPredictiveDaysCoverage: minDays,
                minPredictiveOrdersCount: minOrders,
                piiMaskingEnabled: piiMasking,
                dataRetentionDays: retentionDays,
              });
              setSavingSettings(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-gold)] px-4 py-2 text-xs font-extrabold text-[#101C28] disabled:opacity-60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Agent'}
          </button>
        </div>
      </ReShoesCard>
      )}

      {settingsSubTab === 'LOGS' && (
      <ReShoesCard>
        <SectionHeader
          title="Log Eksekusi & Audit Agent"
          subtitle="Riwayat aktivitas riset, pemindaian pemicu, perubahan pengaturan, dan persetujuan Owner"
        />
        {logs.length === 0 ? (
          <div className="mt-3 text-xs text-[var(--text-muted)]">Belum ada log eksekusi Marketing Agent.</div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-default)] text-[10px] uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="py-2 pr-3">Waktu</th>
                    <th className="py-2 pr-3">Aktor</th>
                    <th className="py-2 pr-3">Aksi</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {pagedLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="font-mono-num py-2 pr-3 text-[11px] text-[var(--text-muted)]">
                        {formatDateTime(l.createdAt)}
                      </td>
                      <td className="py-2 pr-3 font-semibold">{l.actorName}</td>
                      <td className="py-2 pr-3 font-mono text-[11px]">{l.action}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge
                          label={l.status}
                          tone={l.status === 'SUCCESS' ? 'success' : l.status === 'PARTIAL' ? 'warning' : 'error'}
                        />
                      </td>
                      <td className="py-2 text-[11px] text-[var(--text-secondary)]">{l.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              currentPage={safeLogsPage}
              totalItems={logs.length}
              pageSize={logsPageSize}
              onPageChange={setLogsPage}
              itemLabel="log"
            />
          </div>
        )}
      </ReShoesCard>
      )}
    </div>
  );
};
