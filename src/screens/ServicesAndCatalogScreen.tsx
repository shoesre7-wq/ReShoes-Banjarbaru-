import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Edit3, Layers, Package, Percent, Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
import {
  CompactTabBar,
  FilterChipRow,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../components/SharedComponents';
import { CATALOG_GROUP_NAMES } from '../data/masterData';
import { useReShoes } from '../store/ReShoesContext';
import {
  FINANCIAL_CATEGORIES,
  FINANCIAL_CATEGORY_LABELS,
  FinancialCategory,
  getServiceCategoryLabel,
  MasterServiceItem,
  SERVICE_CODE_LABELS,
  ServiceCode,
  ServiceStageConfig,
  ServiceTemplate,
  TemplateWageCalculationMode,
} from '../types/models';
import {
  computeStageWagesForTemplateLine,
  formatRupiah,
  getTemplateCategoryDisplay,
  resolveTemplateForService,
  sanitizeCode,
} from '../utils/formatters';

export const ServicesAndCatalogScreen: React.FC = () => {
  const {
    state,
    isManager,
    saveCatalogItem,
    deleteCatalogItem,
    saveServiceTemplate,
    deleteServiceTemplate,
    updateSystemSettings,
    syncActiveRates,
    showToast,
  } = useReShoes();
  const [tab, setTab] = useState<'CATALOG' | 'TEMPLATES'>('CATALOG');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [catPage, setCatPage] = useState(1);
  const [catPageSize, setCatPageSize] = useState(6);
  const [tplPage, setTplPage] = useState(1);
  const [tplPageSize, setTplPageSize] = useState(4);
  const [expandedTemplates, setExpandedTemplates] = useState<Record<string, boolean>>({});

  // Catalog Modal
  const [editingItem, setEditingItem] = useState<MasterServiceItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);

  // Template Modal
  const [editingTpl, setEditingTpl] = useState<ServiceTemplate | null>(null);
  const [isNewTpl, setIsNewTpl] = useState(false);
  const [syncActiveRatesFlag, setSyncActiveRatesFlag] = useState(true);
  const [savingTpl, setSavingTpl] = useState(false);
  const [syncingAllRates, setSyncingAllRates] = useState(false);
  const [simPriceRp, setSimPriceRp] = useState<number>(100_000);

  // Base Category Labels Modal / Inline editor
  const [editingCatLabels, setEditingCatLabels] = useState<Partial<Record<ServiceCode, string>> | null>(null);

  const workflowCategoryLabels = state.settings.workflowCategoryLabels;

  const filteredCatalog = useMemo(() => {
    if (groupFilter === 'ALL') return state.catalogItems;
    return state.catalogItems.filter((c) => c.groupName === groupFilter);
  }, [state.catalogItems, groupFilter]);

  const openNewCatalogModal = () => {
    const defaultTpl =
      state.templates.find((t) => t.code === 'DEEP_CLEAN' && t.active) ??
      state.templates.find((t) => t.active) ??
      state.templates[0];
    setIsNewItem(true);
    setEditingItem({
      catalogCode: '',
      displayName: '',
      groupName: CATALOG_GROUP_NAMES[0],
      financialCategory: 'DEEP_CLEANING',
      workshopServiceCode: defaultTpl?.code ?? 'DEEP_CLEAN',
      templateId: defaultTpl?.id ?? null,
      defaultPosPriceRp: 75_000,
      defaultDirectMaterialCostRp: 15_000,
      isAddon: false,
      linkedInventoryItemId: null,
      inventoryUsageQty: 0,
      active: true,
      sortOrder: state.catalogItems.length + 1,
    });
  };

  const handleSaveCatalog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.displayName.trim()) {
      showToast('Nama layanan wajib diisi.', 'warning');
      return;
    }
    const code = isNewItem
      ? sanitizeCode(editingItem.catalogCode || editingItem.displayName, 'SVC')
      : editingItem.catalogCode;
    saveCatalogItem({
      ...editingItem,
      catalogCode: code,
      inventoryUsageQty: editingItem.linkedInventoryItemId ? Math.max(1, editingItem.inventoryUsageQty || 1) : 0,
    });
    setEditingItem(null);
  };

  const openNewTemplateModal = () => {
    const now = Date.now();
    const firstCode: ServiceCode = 'REGLUE';
    setIsNewTpl(true);
    setSyncActiveRatesFlag(false);
    setSimPriceRp(100_000);
    setEditingTpl({
      id: `tpl_custom_${now.toString(36)}`,
      code: firstCode,
      categoryName: '',
      name: '',
      description: '',
      wageCalculationMode: 'FIXED_RP',
      wagePricePct: state.settings.defaultPriceWagePct ?? 40,
      wagePctSplitMode: 'EQUAL',
      version: 1,
      active: true,
      stageConfigs: [
        {
          stageCode: 'TAHAP_1',
          name: 'Tahap 1',
          description: 'Tahap awal pengerjaan',
          orderIndex: 0,
          tariffRp: 20_000,
          tariffPct: 20,
          estimatedMinutes: 30,
          requiredSkill: firstCode,
          requirePhotoBefore: true,
          requirePhotoProcess: false,
          requirePhotoAfter: true,
          requireQc: true,
          active: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
  };

  const openEditTemplateModal = (tpl: ServiceTemplate) => {
    const cloned = JSON.parse(JSON.stringify(tpl)) as ServiceTemplate;
    if (!cloned.wageCalculationMode) cloned.wageCalculationMode = 'FIXED_RP';
    if (cloned.wagePricePct === undefined) cloned.wagePricePct = state.settings.defaultPriceWagePct ?? 40;
    if (!cloned.wagePctSplitMode) cloned.wagePctSplitMode = 'EQUAL';
    const linkedCatalog = state.catalogItems.find(
      (c) => c.templateId === tpl.id || (!c.templateId && c.workshopServiceCode === tpl.code)
    );
    setSimPriceRp(linkedCatalog?.defaultPosPriceRp ?? 100_000);
    setIsNewTpl(false);
    setEditingTpl(cloned);
    setSyncActiveRatesFlag(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl || savingTpl) return;
    if (!editingTpl.name.trim()) {
      showToast('Nama template alur kerja wajib diisi.', 'warning');
      return;
    }
    if (editingTpl.stageConfigs.length === 0 || !editingTpl.stageConfigs.some((s) => s.active)) {
      showToast('Template wajib memiliki minimal 1 tahapan aktif.', 'warning');
      return;
    }
    if (
      editingTpl.wageCalculationMode === 'PERCENT_OF_PRICE' &&
      (editingTpl.wagePricePct ?? 0) <= 0 &&
      editingTpl.stageConfigs.filter((s) => s.active).every((s) => (s.tariffPct ?? 0) <= 0)
    ) {
      showToast('Masukkan persentase upah (> 0%) untuk mode persentase harga.', 'warning');
      return;
    }
    setSavingTpl(true);
    try {
      const res = await saveServiceTemplate(editingTpl, syncActiveRatesFlag);
      if (res.ok) {
        setEditingTpl(null);
      }
    } finally {
      setSavingTpl(false);
    }
  };

  const updateStage = (idx: number, patch: Partial<ServiceStageConfig>) => {
    if (!editingTpl) return;
    const nextStages = editingTpl.stageConfigs.map((st, i) => (i === idx ? { ...st, ...patch } : st));
    const nextWagePricePct =
      editingTpl.wageCalculationMode === 'PERCENT_OF_PRICE' &&
      editingTpl.wagePctSplitMode === 'CUSTOM_STAGE_PCT' &&
      patch.tariffPct !== undefined
        ? Math.round(
            nextStages.filter((s) => s.active).reduce((acc, s) => acc + Math.max(0, Number(s.tariffPct ?? 0)), 0) * 100
          ) / 100
        : editingTpl.wagePricePct;
    setEditingTpl({
      ...editingTpl,
      wagePricePct: nextWagePricePct,
      stageConfigs: nextStages,
    });
  };

  const distributePctEquallyToStages = (tpl: ServiceTemplate, totalPct: number): ServiceTemplate => {
    const activeCount = Math.max(1, tpl.stageConfigs.filter((s) => s.active).length);
    const each = Math.round((totalPct / activeCount) * 100) / 100;
    return {
      ...tpl,
      wagePricePct: totalPct,
      stageConfigs: tpl.stageConfigs.map((st) => ({
        ...st,
        tariffPct: st.active ? each : 0,
      })),
    };
  };

  const addTemplateStage = () => {
    if (!editingTpl) return;
    const nextIdx = editingTpl.stageConfigs.length + 1;
    const baseCode = `STAGE_${nextIdx}_${Date.now().toString().slice(-4)}`;
    const newStage: ServiceStageConfig = {
      stageCode: baseCode,
      name: `Tahap Baru ${nextIdx}`,
      description: 'Tahap pengerjaan tambahan',
      orderIndex: editingTpl.stageConfigs.length,
      tariffRp: 20_000,
      tariffPct: 0,
      estimatedMinutes: 20,
      requiredSkill: editingTpl.code,
      requirePhotoBefore: false,
      requirePhotoProcess: false,
      requirePhotoAfter: true,
      requireQc: true,
      active: true,
    };
    const nextTpl = {
      ...editingTpl,
      stageConfigs: [...editingTpl.stageConfigs, newStage],
    };
    setEditingTpl(
      nextTpl.wageCalculationMode === 'PERCENT_OF_PRICE' && (nextTpl.wagePctSplitMode ?? 'EQUAL') === 'EQUAL'
        ? distributePctEquallyToStages(nextTpl, nextTpl.wagePricePct ?? 40)
        : nextTpl
    );
  };

  const moveTemplateStage = (idx: number, dir: -1 | 1) => {
    if (!editingTpl) return;
    const target = idx + dir;
    if (target < 0 || target >= editingTpl.stageConfigs.length) return;
    const next = [...editingTpl.stageConfigs];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setEditingTpl({
      ...editingTpl,
      stageConfigs: next.map((st, orderIndex) => ({ ...st, orderIndex })),
    });
  };

  const removeTemplateStage = (idx: number) => {
    if (!editingTpl) return;
    if (editingTpl.stageConfigs.length <= 1) {
      showToast('Minimal harus ada 1 tahapan pada template.', 'warning');
      return;
    }
    const next = editingTpl.stageConfigs.filter((_, i) => i !== idx);
    const nextTpl = {
      ...editingTpl,
      stageConfigs: next.map((st, orderIndex) => ({ ...st, orderIndex })),
    };
    setEditingTpl(
      nextTpl.wageCalculationMode === 'PERCENT_OF_PRICE' && (nextTpl.wagePctSplitMode ?? 'EQUAL') === 'EQUAL'
        ? distributePctEquallyToStages(nextTpl, nextTpl.wagePricePct ?? 40)
        : nextTpl
    );
  };

  const simulatedStageWages = useMemo(() => {
    if (!editingTpl) return [];
    const active = [...editingTpl.stageConfigs].filter((s) => s.active).sort((a, b) => a.orderIndex - b.orderIndex);
    return computeStageWagesForTemplateLine({
      template: editingTpl,
      stages: active,
      linePosPriceRp: simPriceRp,
      settings: { wagePolicyMethod: state.settings.wagePolicyMethod, defaultPriceWagePct: state.settings.defaultPriceWagePct },
    });
  }, [editingTpl, simPriceRp, state.settings.defaultPriceWagePct, state.settings.wagePolicyMethod]);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Master Layanan & Katalog POS"
        subtitle="Kelola item katalog POS, tautkan ke template alur kerja spesifik, serta atur tarif tetap atau persentase upah teknisi"
        action={
          isManager ? (
            tab === 'CATALOG' ? (
              <button
                type="button"
                onClick={openNewCatalogModal}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-4 w-4" />
                Tambah Layanan POS
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCatLabels({ ...(state.settings.workflowCategoryLabels ?? {}) })}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)]"
                >
                  <Tag className="h-3.5 w-3.5" />
                  Edit Nama Kategori
                </button>
                <button
                  type="button"
                  onClick={openNewTemplateModal}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Template
                </button>
                <button
                  type="button"
                  disabled={syncingAllRates}
                  onClick={async () => {
                    setSyncingAllRates(true);
                    try {
                      await syncActiveRates('Sinkronisasi tarif template ke tugas aktif');
                    } finally {
                      setSyncingAllRates(false);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingAllRates ? 'animate-spin' : ''}`} />
                  {syncingAllRates ? 'Menyinkronkan...' : 'Sinkronkan Tarif ke Tugas Aktif'}
                </button>
              </div>
            )
          ) : null
        }
      />

      <CompactTabBar
        ariaLabel="Tab master layanan dan template"
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: 'CATALOG', label: 'Katalog Layanan POS', count: state.catalogItems.length },
          { id: 'TEMPLATES', label: 'Template Alur Kerja & Upah', count: state.templates.length },
        ]}
      />

      {tab === 'CATALOG' ? (
        <div className="space-y-3">
          <FilterChipRow
            options={[
              { value: 'ALL', label: 'Semua Grup', count: state.catalogItems.length },
              ...CATALOG_GROUP_NAMES.map((g) => ({
                value: g,
                label: g,
                count: state.catalogItems.filter((c) => c.groupName === g).length,
              })),
            ]}
            selected={groupFilter}
            onSelect={(val) => {
              setGroupFilter(val);
              setCatPage(1);
            }}
          />

          {(() => {
            const safeCatPage = Math.min(Math.max(1, catPage), Math.max(1, Math.ceil(filteredCatalog.length / catPageSize)));
            const pagedCatalog = filteredCatalog.slice((safeCatPage - 1) * catPageSize, safeCatPage * catPageSize);
            return (
              <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {pagedCatalog.map((item) => {
              const marginRp = item.defaultPosPriceRp - item.defaultDirectMaterialCostRp;
              const marginPct =
                item.defaultPosPriceRp > 0 ? Math.round((marginRp / item.defaultPosPriceRp) * 100) : 0;
              const linkedInv = item.linkedInventoryItemId
                ? state.inventoryItems.find((i) => i.id === item.linkedInventoryItemId)
                : null;
              const matchedTpl = resolveTemplateForService({
                templates: state.templates,
                templateId: item.templateId,
                serviceCode: item.workshopServiceCode,
                serviceCatalogCode: item.catalogCode,
                catalogItems: state.catalogItems,
              });
              const isPctTpl = matchedTpl?.wageCalculationMode === 'PERCENT_OF_PRICE';
              const estPctWageRp = isPctTpl
                ? Math.round((item.defaultPosPriceRp * (matchedTpl.wagePricePct ?? 0)) / 100)
                : null;
              const workflowBadgeLabel = item.active
                ? matchedTpl
                  ? `${matchedTpl.name}${isPctTpl ? ` (${matchedTpl.wagePricePct ?? 0}%)` : ''}`
                  : getServiceCategoryLabel(item.workshopServiceCode, workflowCategoryLabels)
                : 'Nonaktif';

              return (
                <ReShoesCard key={item.catalogCode} className="flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                        {item.groupName}
                      </span>
                      <StatusBadge
                        label={workflowBadgeLabel}
                        tone={item.active ? (isPctTpl ? 'gold' : 'info') : 'neutral'}
                      />
                    </div>
                    <h3 className="mt-1 text-sm font-bold">{item.displayName}</h3>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {FINANCIAL_CATEGORY_LABELS[item.financialCategory].label}
                      {matchedTpl?.categoryName?.trim() ? ` · Kategori: ${matchedTpl.categoryName}` : ''}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {estPctWageRp !== null && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-tint)]/40 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-gold)]">
                          <Percent className="h-3 w-3" />
                          Upah {matchedTpl?.wagePricePct}% = {formatRupiah(estPctWageRp)}
                        </span>
                      )}
                      {linkedInv && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--info-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--info)]">
                          <Package className="h-3 w-3" />
                          Auto-deduct: {linkedInv.name}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-[var(--divider-subtle)] pt-3">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Harga POS</span>
                      <span className="font-mono-num text-sm font-extrabold">{formatRupiah(item.defaultPosPriceRp)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>HPP Bahan: {formatRupiah(item.defaultDirectMaterialCostRp)}</span>
                      <span className="font-mono-num font-bold text-[var(--success)]">Margin {marginPct}%</span>
                    </div>

                    {isManager && (
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewItem(false);
                            setEditingItem({
                              ...item,
                              templateId: item.templateId ?? matchedTpl?.id ?? null,
                            });
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCatalogItem(item.catalogCode)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--error)]/30 px-2.5 py-1 text-[11px] font-semibold text-[var(--error)] hover:bg-[var(--error-bg)]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </ReShoesCard>
              );
            })}
          </div>
          <PaginationBar
            currentPage={safeCatPage}
            totalItems={filteredCatalog.length}
            pageSize={catPageSize}
            onPageChange={setCatPage}
            onPageSizeChange={(s) => {
              setCatPageSize(s);
              setCatPage(1);
            }}
            pageSizeOptions={[6, 9, 15, 24]}
            itemLabel="layanan POS"
          />
              </div>
            );
          })()}
        </div>
      ) : (
        (() => {
          const safeTplPage = Math.min(Math.max(1, tplPage), Math.max(1, Math.ceil(state.templates.length / tplPageSize)));
          const pagedTemplates = state.templates.slice((safeTplPage - 1) * tplPageSize, safeTplPage * tplPageSize);
          return (
        <div className="space-y-3">
          {pagedTemplates.map((tpl) => {
            const activeStages = tpl.stageConfigs.filter((s) => s.active);
            const totalTariff = activeStages.reduce((a, s) => a + s.tariffRp, 0);
            const totalMinutes = activeStages.reduce((a, s) => a + s.estimatedMinutes, 0);
            const isPctMode = tpl.wageCalculationMode === 'PERCENT_OF_PRICE';
            const catDisplay = getTemplateCategoryDisplay(tpl, state.settings);
            const baseTrackLabel = getServiceCategoryLabel(tpl.code, workflowCategoryLabels);
            return (
              <ReShoesCard key={tpl.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Layers className="h-4 w-4 text-[var(--primary)]" />
                      <h3 className="text-sm font-extrabold">{tpl.name}</h3>
                      <StatusBadge
                        label={catDisplay === baseTrackLabel ? catDisplay : `${catDisplay} (${baseTrackLabel})`}
                        tone="neutral"
                      />
                      <StatusBadge label={`v${tpl.version}`} tone="gold" />
                      <StatusBadge label={`${tpl.stageConfigs.length} Tahap`} tone="info" />
                      {isPctMode && (
                        <StatusBadge label={`Upah ${tpl.wagePricePct ?? 0}% dari Harga`} tone="success" />
                      )}
                      {!tpl.active && <StatusBadge label="Nonaktif" tone="warning" />}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{tpl.description || 'Belum ada deskripsi template'}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="mr-1 text-right text-xs">
                      {isPctMode ? (
                        <>
                          <div className="font-mono-num font-extrabold text-[var(--success)]">
                            Upah: {tpl.wagePricePct ?? 0}% dari Harga Layanan
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Contoh Rp100.000 → {formatRupiah(Math.round((100_000 * (tpl.wagePricePct ?? 0)) / 100))} • {totalMinutes} mnt
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="font-mono-num font-extrabold text-[var(--success)]">
                            Total Upah: {formatRupiah(totalTariff)}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">Estimasi {totalMinutes} menit</div>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedTemplates((prev) => ({ ...prev, [tpl.id]: !prev[tpl.id] }))}
                      className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
                    >
                      {expandedTemplates[tpl.id] ? (
                        <>
                          Tutup Tahap <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Lihat Tahap ({tpl.stageConfigs.length}) <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                    {isManager && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditTemplateModal(tpl)}
                          className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Template
                        </button>
                        {state.templates.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void deleteServiceTemplate(tpl.id)}
                            className="inline-flex min-h-[36px] items-center justify-center rounded-xl border border-[var(--error)]/30 px-2.5 py-1.5 text-xs font-semibold text-[var(--error)] hover:bg-[var(--error-bg)]"
                            title="Hapus template"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {expandedTemplates[tpl.id] && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {tpl.stageConfigs.map((st, idx) => {
                      const equalSharePct =
                        activeStages.length > 0 ? Math.round(((tpl.wagePricePct ?? 0) / activeStages.length) * 100) / 100 : 0;
                      const displayStagePct =
                        tpl.wagePctSplitMode === 'CUSTOM_STAGE_PCT' ? (st.tariffPct ?? 0) : st.active ? equalSharePct : 0;
                      return (
                        <div
                          key={st.stageCode}
                          className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold">
                              {idx + 1}. {st.name}
                            </span>
                            <span className="font-mono-num font-bold text-[var(--success)]">
                              {isPctMode ? `${displayStagePct}% harga` : formatRupiah(st.tariffRp)}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{st.description}</div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {!st.active && <StatusBadge label="Nonaktif" tone="neutral" />}
                            {st.requireQc && <StatusBadge label="Wajib QC" tone="warning" />}
                            {st.requirePhotoBefore && <StatusBadge label="Before" tone="neutral" />}
                            {st.requirePhotoProcess && <StatusBadge label="Proses" tone="neutral" />}
                            {st.requirePhotoAfter && <StatusBadge label="After" tone="neutral" />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ReShoesCard>
            );
          })}
          <PaginationBar
            currentPage={safeTplPage}
            totalItems={state.templates.length}
            pageSize={tplPageSize}
            onPageChange={setTplPage}
            onPageSizeChange={(s) => {
              setTplPageSize(s);
              setTplPage(1);
            }}
            pageSizeOptions={[4, 8, 12]}
            itemLabel="template"
          />
        </div>
          );
        })()
      )}

      {/* Edit/Create Catalog Item Modal */}
      <ModalDialog
        open={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={isNewItem ? 'Tambah Item Layanan POS' : `Edit ${editingItem?.displayName ?? ''}`}
      >
        {editingItem && (
          <form onSubmit={handleSaveCatalog} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-bold">Nama Layanan *</label>
              <input
                type="text"
                required
                value={editingItem.displayName}
                onChange={(e) => setEditingItem({ ...editingItem, displayName: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold">Grup Katalog</label>
                <select
                  value={editingItem.groupName}
                  onChange={(e) => setEditingItem({ ...editingItem, groupName: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  {CATALOG_GROUP_NAMES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold">Template &amp; Kategori Alur Kerja</label>
                <select
                  value={editingItem.templateId ?? ''}
                  onChange={(e) => {
                    const tplId = e.target.value;
                    const chosenTpl = state.templates.find((t) => t.id === tplId);
                    if (chosenTpl) {
                      setEditingItem({
                        ...editingItem,
                        templateId: chosenTpl.id,
                        workshopServiceCode: chosenTpl.code,
                      });
                    } else {
                      setEditingItem({ ...editingItem, templateId: null });
                    }
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  <option value="">Otomatis ikuti kategori dasar ({getServiceCategoryLabel(editingItem.workshopServiceCode, workflowCategoryLabels)})</option>
                  {state.templates.map((tpl) => {
                    const catDisplay = getTemplateCategoryDisplay(tpl, state.settings);
                    const activeCount = tpl.stageConfigs.filter((s) => s.active).length;
                    const wageTag =
                      tpl.wageCalculationMode === 'PERCENT_OF_PRICE'
                        ? `${tpl.wagePricePct ?? 0}% harga`
                        : `${activeCount} tahap`;
                    return (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} [{catDisplay}] • {wageTag}
                      </option>
                    );
                  })}
                </select>
                <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                  Jalur skill teknisi:{' '}
                  <strong>{getServiceCategoryLabel(editingItem.workshopServiceCode, workflowCategoryLabels)}</strong>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold">Kategori P&amp;L Akrual</label>
                <select
                  value={editingItem.financialCategory}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, financialCategory: e.target.value as FinancialCategory })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  {FINANCIAL_CATEGORIES.map((fc) => (
                    <option key={fc} value={fc}>
                      {FINANCIAL_CATEGORY_LABELS[fc].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold">Tautan SKU Persediaan</label>
                <select
                  value={editingItem.linkedInventoryItemId ?? ''}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, linkedInventoryItemId: e.target.value || null })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  <option value="">Tidak ada potong stok otomatis</option>
                  {state.inventoryItems.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.name} ({inv.currentStock} {inv.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold">Harga POS (Rp)</label>
                <NumericInput
                  min={0}
                  emptyFallback={0}
                  value={editingItem.defaultPosPriceRp}
                  onChange={(val) =>
                    setEditingItem({ ...editingItem, defaultPosPriceRp: val })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">HPP Bahan Langsung (Rp)</label>
                <NumericInput
                  min={0}
                  emptyFallback={0}
                  value={editingItem.defaultDirectMaterialCostRp}
                  onChange={(val) =>
                    setEditingItem({ ...editingItem, defaultDirectMaterialCostRp: val })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={editingItem.active}
                onChange={(e) => setEditingItem({ ...editingItem, active: e.target.checked })}
              />
              Aktif di POS
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
              >
                Simpan Item
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Edit Global Base Category Labels Modal */}
      <ModalDialog
        open={Boolean(editingCatLabels)}
        onClose={() => setEditingCatLabels(null)}
        title="Edit Nama Kategori Dasar Alur Kerja"
        subtitle="Sesuaikan nama kategori jalur antrean agar konsisten di seluruh order, antrean produksi, dan skill teknisi"
      >
        {editingCatLabels && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSystemSettings({ workflowCategoryLabels: editingCatLabels });
              setEditingCatLabels(null);
            }}
            className="space-y-3 text-xs"
          >
            {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
              <div key={sc}>
                <label className="mb-1 block text-[11px] font-bold">
                  Kode {sc} (Default: {SERVICE_CODE_LABELS[sc]})
                </label>
                <input
                  type="text"
                  placeholder={SERVICE_CODE_LABELS[sc]}
                  value={editingCatLabels[sc] ?? ''}
                  onChange={(e) =>
                    setEditingCatLabels((prev) => ({
                      ...(prev ?? {}),
                      [sc]: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            ))}
            <div className="flex justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCatLabels({})}
                className="rounded-xl border border-[var(--border-default)] px-3 py-2 font-semibold text-[var(--text-secondary)]"
              >
                Reset ke Default
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCatLabels(null)}
                  className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
                >
                  Simpan Label
                </button>
              </div>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Create/Edit Template Modal */}
      <ModalDialog
        open={Boolean(editingTpl)}
        onClose={() => setEditingTpl(null)}
        title={isNewTpl ? 'Tambah Template Alur Kerja & Upah' : `Edit Template • ${editingTpl?.name ?? ''}`}
        subtitle="Atur nama template, kategori alur kerja yang dapat diedit, daftar tahapan, serta tarif tetap atau persentase harga"
        maxWidthClass="max-w-2xl"
      >
        {editingTpl && (
          <form onSubmit={(e) => void handleSaveTemplate(e)} className="space-y-3 text-xs">
            <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Nama Template *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Reglue Minor / Deep Clean Express"
                    value={editingTpl.name}
                    onChange={(e) => setEditingTpl({ ...editingTpl, name: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">
                    Jalur Antrean &amp; Skill Dasar
                  </label>
                  <select
                    value={editingTpl.code}
                    onChange={(e) => setEditingTpl({ ...editingTpl, code: e.target.value as ServiceCode })}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                  >
                    {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                      <option key={sc} value={sc}>
                        {getServiceCategoryLabel(sc, workflowCategoryLabels)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-bold">
                    Kategori Alur Kerja (Bisa Diedit / Sesuaikan Template)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl({
                        ...editingTpl,
                        categoryName: editingTpl.name.trim() || getServiceCategoryLabel(editingTpl.code, workflowCategoryLabels),
                      })
                    }
                    className="text-[10px] font-bold text-[var(--primary)] hover:underline"
                  >
                    Samakan dgn Nama Template
                  </button>
                </div>
                <input
                  type="text"
                  placeholder={`Kosongkan untuk pakai "${getServiceCategoryLabel(editingTpl.code, workflowCategoryLabels)}" atau ketik misal: Reglue Minor`}
                  value={editingTpl.categoryName ?? ''}
                  onChange={(e) => setEditingTpl({ ...editingTpl, categoryName: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold">Deskripsi Alur Kerja</label>
                <input
                  type="text"
                  placeholder="Ringkasan urutan kerja & standar tarif upah"
                  value={editingTpl.description ?? ''}
                  onChange={(e) => setEditingTpl({ ...editingTpl, description: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                />
              </div>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={editingTpl.active}
                  onChange={(e) => setEditingTpl({ ...editingTpl, active: e.target.checked })}
                />
                Template Aktif (tersedia di pilihan katalog &amp; order POS)
              </label>
            </div>

            {/* Percentage vs Fixed Rp Wage Configuration Box */}
            <div className="space-y-2.5 rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  <Percent className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                  Skema Perhitungan Upah Template Ini
                </span>
                <div className="flex rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-0.5 text-[11px] font-bold">
                  {(
                    [
                      { id: 'FIXED_RP', label: 'Tarif Tetap (Rp)' },
                      { id: 'PERCENT_OF_PRICE', label: 'Persentase Harga (%)' },
                    ] as Array<{ id: TemplateWageCalculationMode; label: string }>
                  ).map((opt) => {
                    const active = (editingTpl.wageCalculationMode ?? 'FIXED_RP') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (opt.id === 'PERCENT_OF_PRICE') {
                            const pct = editingTpl.wagePricePct && editingTpl.wagePricePct > 0 ? editingTpl.wagePricePct : 40;
                            setEditingTpl(
                              distributePctEquallyToStages(
                                {
                                  ...editingTpl,
                                  wageCalculationMode: 'PERCENT_OF_PRICE',
                                  wagePctSplitMode: editingTpl.wagePctSplitMode ?? 'EQUAL',
                                },
                                pct
                              )
                            );
                          } else {
                            setEditingTpl({ ...editingTpl, wageCalculationMode: 'FIXED_RP' });
                          }
                        }}
                        className={`rounded-md px-2.5 py-1 transition ${
                          active
                            ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {editingTpl.wageCalculationMode === 'PERCENT_OF_PRICE' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">
                        Total Upah (% dari Harga)
                      </label>
                      <NumericInput
                        allowDecimal
                        min={0}
                        max={100}
                        emptyFallback={0}
                        disabled={(editingTpl.wagePctSplitMode ?? 'EQUAL') === 'CUSTOM_STAGE_PCT'}
                        value={editingTpl.wagePricePct ?? 40}
                        onChange={(val) => {
                          const clamped = Math.max(0, Math.min(100, val));
                          setEditingTpl(distributePctEquallyToStages(editingTpl, clamped));
                        }}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 font-bold disabled:opacity-65"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Pembagian Antar Tahap</label>
                      <select
                        value={editingTpl.wagePctSplitMode ?? 'EQUAL'}
                        onChange={(e) => {
                          const mode = e.target.value as 'EQUAL' | 'CUSTOM_STAGE_PCT';
                          if (mode === 'EQUAL') {
                            setEditingTpl(
                              distributePctEquallyToStages(
                                { ...editingTpl, wagePctSplitMode: 'EQUAL' },
                                editingTpl.wagePricePct ?? 40
                              )
                            );
                          } else {
                            const updated = distributePctEquallyToStages(
                              { ...editingTpl, wagePctSplitMode: 'CUSTOM_STAGE_PCT' },
                              editingTpl.wagePricePct ?? 40
                            );
                            setEditingTpl(updated);
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      >
                        <option value="EQUAL">Bagi Rata ke Tahap Aktif</option>
                        <option value="CUSTOM_STAGE_PCT">Atur % Tiap Tahap Manual</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Simulasi Harga Layanan (Rp)</label>
                      <NumericInput
                        min={0}
                        emptyFallback={100_000}
                        value={simPriceRp}
                        onChange={(val) => setSimPriceRp(Math.max(0, val))}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Simulasi Harga <strong>{formatRupiah(simPriceRp)}</strong> ×{' '}
                        <strong>{editingTpl.wagePricePct ?? 0}%</strong>:
                      </span>
                      <span className="font-mono-num font-extrabold text-[var(--success)]">
                        Total Upah = {formatRupiah(simulatedStageWages.reduce((a, w) => a + w.wageRp, 0))}
                      </span>
                    </div>
                    {simulatedStageWages.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-[var(--text-secondary)]">
                        {editingTpl.stageConfigs
                          .filter((s) => s.active)
                          .map((st, idx) => (
                            <span key={st.stageCode} className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5">
                              {st.name}: <strong>{formatRupiah(simulatedStageWages[idx]?.wageRp ?? 0)}</strong> (
                              {simulatedStageWages[idx]?.wagePercentSnapshot ?? 0}%)
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Mode <strong>Tarif Tetap (Rp)</strong> memakai nominal Rupiah di tiap tahapan (mengikuti kebijakan upah workshop). Ubah ke{' '}
                  <strong>Persentase Harga (%)</strong> jika layanan ini dihitung berdasarkan % harga jual (misal Reglue Minor = 40%).
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              <span className="font-bold">
                Total {editingTpl.stageConfigs.length} Tahap •{' '}
                {editingTpl.wageCalculationMode === 'PERCENT_OF_PRICE' ? (
                  <span className="font-mono-num text-[var(--success)]">
                    Total {editingTpl.wagePricePct ?? 0}% dari Harga
                  </span>
                ) : (
                  <>
                    Total Upah{' '}
                    <span className="font-mono-num text-[var(--success)]">
                      {formatRupiah(editingTpl.stageConfigs.reduce((acc, s) => acc + (s.active ? s.tariffRp : 0), 0))}
                    </span>
                  </>
                )}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {editingTpl.wageCalculationMode !== 'PERCENT_OF_PRICE' && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl({
                        ...editingTpl,
                        stageConfigs: editingTpl.stageConfigs.map((st) => ({ ...st, tariffRp: 20_000 })),
                      })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-bold hover:bg-[var(--surface-secondary)]"
                  >
                    Set Semua Rp20.000
                  </button>
                )}
                <button
                  type="button"
                  onClick={addTemplateStage}
                  className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[var(--primary)] px-3 py-1 text-[11px] font-bold text-[var(--text-inverted)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tahap Baru
                </button>
              </div>
            </div>

            {editingTpl.stageConfigs.map((st, idx) => {
              const isPctTemplate = editingTpl.wageCalculationMode === 'PERCENT_OF_PRICE';
              const isCustomStagePct = isPctTemplate && editingTpl.wagePctSplitMode === 'CUSTOM_STAGE_PCT';
              const activeCount = Math.max(1, editingTpl.stageConfigs.filter((s) => s.active).length);
              const autoPct = st.active ? Math.round(((editingTpl.wagePricePct ?? 0) / activeCount) * 100) / 100 : 0;

              return (
                <div
                  key={st.stageCode}
                  className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num rounded-md bg-[var(--primary)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--text-inverted)]">
                        #{idx + 1}
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold text-[var(--text-muted)]">
                        {st.stageCode}
                      </span>
                      {!st.active && <StatusBadge label="Nonaktif" tone="neutral" />}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTemplateStage(idx, -1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] disabled:opacity-35"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editingTpl.stageConfigs.length - 1}
                        onClick={() => moveTemplateStage(idx, 1)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] disabled:opacity-35"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={editingTpl.stageConfigs.length <= 1}
                        onClick={() => removeTemplateStage(idx)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--error)]/30 bg-[var(--surface-primary)] text-[var(--error)] disabled:opacity-35"
                        title="Hapus tahap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-bold">Nama Tahap</label>
                      <input
                        type="text"
                        required
                        value={st.name}
                        onChange={(e) => updateStage(idx, { name: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      {isPctTemplate ? (
                        <>
                          <label className="mb-1 block text-[11px] font-bold">
                            Porsi Upah (% Harga)
                          </label>
                          {isCustomStagePct ? (
                            <NumericInput
                              allowDecimal
                              min={0}
                              max={100}
                              emptyFallback={0}
                              value={st.tariffPct ?? 0}
                              onChange={(val) => updateStage(idx, { tariffPct: Math.max(0, Math.min(100, val)) })}
                              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                            />
                          ) : (
                            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)]/70 px-2.5 py-1.5 font-mono-num font-bold text-[var(--success)]">
                              {autoPct}% ({formatRupiah(Math.round((simPriceRp * autoPct) / 100))})
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <label className="mb-1 block text-[11px] font-bold">Tarif Upah (Rp)</label>
                          <NumericInput
                            min={0}
                            emptyFallback={0}
                            value={st.tariffRp}
                            onChange={(val) => updateStage(idx, { tariffRp: val })}
                            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                          />
                        </>
                      )}
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Estimasi (Menit)</label>
                      <NumericInput
                        min={5}
                        emptyFallback={15}
                        value={st.estimatedMinutes}
                        onChange={(val) => updateStage(idx, { estimatedMinutes: val })}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold">Keahlian Dibutuhkan</label>
                      <select
                        value={st.requiredSkill}
                        onChange={(e) => updateStage(idx, { requiredSkill: e.target.value as ServiceCode })}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      >
                        {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                          <option key={sc} value={sc}>
                            {getServiceCategoryLabel(sc, workflowCategoryLabels)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-bold">Deskripsi SOP Singkat</label>
                      <input
                        type="text"
                        value={st.description}
                        onChange={(e) => updateStage(idx, { description: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={st.active}
                        onChange={(e) => updateStage(idx, { active: e.target.checked })}
                      />
                      Aktif
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={st.requireQc}
                        onChange={(e) => updateStage(idx, { requireQc: e.target.checked })}
                      />
                      Wajib QC
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={st.requirePhotoBefore}
                        onChange={(e) => updateStage(idx, { requirePhotoBefore: e.target.checked })}
                      />
                      Foto Before
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={st.requirePhotoProcess}
                        onChange={(e) => updateStage(idx, { requirePhotoProcess: e.target.checked })}
                      />
                      Foto Proses
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={st.requirePhotoAfter}
                        onChange={(e) => updateStage(idx, { requirePhotoAfter: e.target.checked })}
                      />
                      Foto After
                    </label>
                  </div>
                </div>
              );
            })}

            <label className="flex items-start gap-2 rounded-xl border border-[var(--info)]/40 bg-[var(--info-bg)]/40 p-2.5 font-semibold text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={syncActiveRatesFlag}
                onChange={(e) => setSyncActiveRatesFlag(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Sinkronkan perubahan tarif upah (Rp / %) &amp; estimasi ke semua tugas antrean aktif (tahap yang sudah QC Approved tidak berubah).
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="min-h-[38px] rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingTpl}
                className="min-h-[38px] rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
              >
                {savingTpl ? 'Menyimpan...' : 'Simpan & Sinkronkan Template'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
