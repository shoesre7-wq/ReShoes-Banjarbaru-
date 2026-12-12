import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Megaphone, RefreshCw, ShieldCheck } from 'lucide-react';
import { EmptyStateCard, ReShoesCard } from '../../components/SharedComponents';
import { type MarketingOverviewPayload, useReShoes } from '../../store/ReShoesContext';
import { FINANCIAL_PERIOD_LABELS, type FinancialPeriodFilter, type MarketingJobType } from '../../types/models';
import {
  MarketingOverviewAndResearchPanel,
  type MarketingSubmenuId,
} from './MarketingOverviewAndResearchPanel';
import { MarketingStrategyAndExecutionPanel } from './MarketingStrategyAndExecutionPanel';
import { MarketingSourcesAndSettingsPanel } from './MarketingSourcesAndSettingsPanel';
import { MarketingEconomicAndFrameworkPanel } from './MarketingEconomicAndFrameworkPanel';
import { SubModuleSystemInfoCard } from '../../components/VisionMissionSystemShowcase';

const SUBMENUS: Array<{ id: MarketingSubmenuId; label: string }> = [
  { id: 'OVERVIEW', label: '1. Overview' },
  { id: 'RESEARCH_CENTER', label: '2. AI Research' },
  { id: 'MARKET_INTELLIGENCE', label: '3. Market Intel' },
  { id: 'CUSTOMER_INSIGHTS', label: '4. Customers' },
  { id: 'COMPETITOR_INTELLIGENCE', label: '5. Competitors' },
  { id: 'ANALYSIS', label: '6. Analysis 4-Layer' },
  { id: 'RECOMMENDATIONS', label: '7. Rekomendasi ICE' },
  { id: 'CAMPAIGNS', label: '8. Campaigns' },
  { id: 'EXPERIMENTS', label: '9. Experiments' },
  { id: 'KPI', label: '10. KPI Funnel' },
  { id: 'SOURCES', label: '11. Sources URL' },
  { id: 'SETTINGS', label: '12. Settings & Logs' },
  { id: 'ECONOMIC_FRAMEWORK', label: '13. Riset Ekonomi & 7P' },
];

const PERIOD_OPTIONS: FinancialPeriodFilter[] = [
  'TODAY',
  'THIS_WEEK',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'THIS_YEAR',
];

export const OwnerMarketingScreen: React.FC = () => {
  const {
    isOwner,
    state,
    fetchMarketingOverview,
    runMarketingResearch,
    scanMarketingTriggers,
    verifyMarketingSourceUrl,
    decideMarketingRecommendation,
    upsertMarketingCampaign,
    upsertMarketingExperiment,
    updateMarketingSettings,
  } = useReShoes();

  const [activeTab, setActiveTab] = useState<MarketingSubmenuId>('OVERVIEW');
  const [periodFilter, setPeriodFilter] = useState<FinancialPeriodFilter>('THIS_MONTH');
  const [overview, setOverview] = useState<MarketingOverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [focusTopic, setFocusTopic] = useState('Pertumbuhan Repeat Order dan Optimasi Margin ReShoes Banjarbaru');
  const [queryText, setQueryText] = useState('');
  const [jobType, setJobType] = useState<MarketingJobType>('MANUAL_QUERY');
  const [includeWeb, setIncludeWeb] = useState(true);
  const [runningResearch, setRunningResearch] = useState(false);
  const [scanningTriggers, setScanningTriggers] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const autoSeededRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!isOwner) return;
    setLoading(true);
    setLoadError(null);
    const res = await fetchMarketingOverview(periodFilter);
    if (res.ok && res.data) {
      setOverview(res.data);
      if (res.data.reports.length > 0 && !selectedReportId) {
        setSelectedReportId(res.data.reports[0].id);
      }
    } else {
      setLoadError(res.error || 'Gagal memuat modul Marketing Intelligence.');
    }
    setLoading(false);
  }, [fetchMarketingOverview, isOwner, periodFilter, selectedReportId]);

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    void fetchMarketingOverview(periodFilter).then(async (res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setOverview(res.data);
        setLoadError(null);
        if (res.data.reports.length > 0) {
          setSelectedReportId((prev) => prev || res.data!.reports[0].id);
          setLoading(false);
        } else if (!autoSeededRef.current) {
          autoSeededRef.current = true;
          setLoading(false);
          setRunningResearch(true);
          const initRes = await runMarketingResearch({
            focusTopic: 'Strategi Pertumbuhan Repeat Order dan Positioning Reglue Specialist ReShoes Banjarbaru',
            queryText: 'tren layanan cuci sepatu reglue specialist shoe care Banjarbaru Kalimantan Selatan',
            jobType: 'MANUAL_QUERY',
            includeWebResearch: true,
            periodFilter,
          });
          if (!active) return;
          setRunningResearch(false);
          if (initRes.ok) {
            if (initRes.report) {
              setSelectedReportId(initRes.report.id);
            }
            const refreshed = await fetchMarketingOverview(periodFilter);
            if (active && refreshed.ok && refreshed.data) {
              setOverview(refreshed.data);
            }
          }
        } else {
          setLoading(false);
        }
      } else {
        setLoadError(res.error || 'Gagal memuat modul Marketing Intelligence.');
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchMarketingOverview, isOwner, periodFilter, runMarketingResearch]);

  const liveOverview = useMemo<MarketingOverviewPayload | null>(() => {
    if (!overview) return null;
    return {
      ...overview,
      reports: state.marketingReports ?? overview.reports,
      insights: state.marketingInsights ?? overview.insights,
      recommendations: state.marketingRecommendations ?? overview.recommendations,
      campaigns: state.marketingCampaigns ?? overview.campaigns,
      experiments: state.marketingExperiments ?? overview.experiments,
      jobs: state.marketingResearchJobs ?? overview.jobs,
      sources: state.marketingResearchSources ?? overview.sources,
      settings: state.marketingAgentSettings ?? overview.settings,
      logs: state.marketingAgentLogs ?? overview.logs,
    };
  }, [
    overview,
    state.marketingAgentLogs,
    state.marketingAgentSettings,
    state.marketingCampaigns,
    state.marketingExperiments,
    state.marketingInsights,
    state.marketingRecommendations,
    state.marketingReports,
    state.marketingResearchJobs,
    state.marketingResearchSources,
  ]);

  if (!isOwner) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <EmptyStateCard
          icon={<ShieldCheck className="h-8 w-8 text-[var(--error)]" />}
          title="Akses Khusus Owner"
          subtitle="Modul ReShoes AI Marketing Intelligence Agent dikunci penuh hanya untuk akun dengan role OWNER."
        />
      </div>
    );
  }

  const handleRunResearch = async (overrideTopic?: string, overrideQuery?: string) => {
    const activeTopic = (overrideTopic ?? focusTopic).trim();
    const activeQuery = (overrideQuery ?? queryText).trim();
    if (overrideTopic) setFocusTopic(activeTopic);
    if (overrideQuery !== undefined) setQueryText(activeQuery);
    setRunningResearch(true);
    const res = await runMarketingResearch({
      focusTopic: activeTopic,
      queryText: activeQuery,
      jobType,
      includeWebResearch: includeWeb,
      periodFilter,
    });
    setRunningResearch(false);
    if (res.ok) {
      if (res.report) {
        setSelectedReportId(res.report.id);
      }
      await loadData();
      setActiveTab('ANALYSIS');
    }
  };

  const handleScanTriggers = async () => {
    setScanningTriggers(true);
    await scanMarketingTriggers(periodFilter);
    setScanningTriggers(false);
    await loadData();
  };

  return (
    <div className="space-y-4">
      <ReShoesCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]">
              <Megaphone className="h-5 w-5 text-[var(--brand-gold)]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                  ReShoes AI Marketing Intelligence
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--warning)]">
                  <Crown className="h-3 w-3" /> Owner Only
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Riset pasar, analitik 4-layer jujur terhadap data, strategi retensi & kampanye berpersetujuan Owner
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as FinancialPeriodFilter)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold"
            >
              {PERIOD_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {FINANCIAL_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold hover:border-[var(--primary)] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>
        </div>

        {/* 12 Submenus Bar */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--divider-subtle)] pt-3">
          {SUBMENUS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-[var(--brand-gold)] text-[#101C28]'
                    : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </ReShoesCard>

      {/* Contextual System Information for Active Marketing Sub-Module */}
      <SubModuleSystemInfoCard subModuleKey={`mkt_sub_${activeTab}`} />

      {loadError && !liveOverview ? (
        <ReShoesCard>
          <div className="text-xs font-bold text-[var(--error)]">{loadError}</div>
        </ReShoesCard>
      ) : !liveOverview ? (
        <ReShoesCard>
          <div className="flex items-center gap-2 py-8 text-xs text-[var(--text-muted)]">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--brand-gold)] border-t-transparent" />
            <span>Menyiapkan data Marketing Intelligence...</span>
          </div>
        </ReShoesCard>
      ) : (
        <>
          {(activeTab === 'OVERVIEW' ||
            activeTab === 'RESEARCH_CENTER' ||
            activeTab === 'MARKET_INTELLIGENCE' ||
            activeTab === 'CUSTOMER_INSIGHTS' ||
            activeTab === 'COMPETITOR_INTELLIGENCE' ||
            activeTab === 'ANALYSIS') && (
            <MarketingOverviewAndResearchPanel
              activeTab={activeTab}
              overview={liveOverview}
              focusTopic={focusTopic}
              setFocusTopic={setFocusTopic}
              queryText={queryText}
              setQueryText={setQueryText}
              jobType={jobType}
              setJobType={setJobType}
              includeWeb={includeWeb}
              setIncludeWeb={setIncludeWeb}
              periodFilter={periodFilter}
              runningResearch={runningResearch}
              scanningTriggers={scanningTriggers}
              selectedReportId={selectedReportId}
              setSelectedReportId={setSelectedReportId}
              onRunResearch={(overrideTopic, overrideQuery) => void handleRunResearch(overrideTopic, overrideQuery)}
              onScanTriggers={() => void handleScanTriggers()}
              onJumpTab={setActiveTab}
            />
          )}

          {(activeTab === 'RECOMMENDATIONS' ||
            activeTab === 'CAMPAIGNS' ||
            activeTab === 'EXPERIMENTS' ||
            activeTab === 'KPI') && (
            <MarketingStrategyAndExecutionPanel
              activeTab={activeTab}
              overview={liveOverview}
              onDecideRecommendation={async (recId, status, ownerNotes) => {
                await decideMarketingRecommendation(recId, { status, ownerNotes });
                await loadData();
              }}
              onSaveCampaign={async (input) => {
                await upsertMarketingCampaign(input);
                await loadData();
              }}
              onSaveExperiment={async (input) => {
                await upsertMarketingExperiment(input);
                await loadData();
              }}
            />
          )}

          {(activeTab === 'SOURCES' || activeTab === 'SETTINGS') && (
            <MarketingSourcesAndSettingsPanel
              activeTab={activeTab}
              overview={liveOverview}
              onVerifySourceUrl={async (params) => {
                await verifyMarketingSourceUrl(params);
                await loadData();
              }}
              onUpdateSettings={async (patch) => {
                await updateMarketingSettings(patch);
                await loadData();
              }}
            />
          )}

          {activeTab === 'ECONOMIC_FRAMEWORK' && (
            <MarketingEconomicAndFrameworkPanel periodFilter={periodFilter} />
          )}
        </>
      )}
    </div>
  );
};
