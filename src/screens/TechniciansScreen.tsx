import React, { useState } from 'react';
import { Edit3, Plus, RefreshCw, Settings2, Users } from 'lucide-react';
import {
  CompactTabBar,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../components/SharedComponents';
import { DEFAULT_TECHNICIAN_LEVEL_RATES_RP } from '../data/masterData';
import { useReShoes } from '../store/ReShoesContext';
import {
  SERVICE_CODE_LABELS,
  ServiceCode,
  TECHNICIAN_LEVEL_LABELS,
  Technician,
  TechnicianLevelCode,
  WAGE_POLICY_METHOD_LABELS,
  WagePolicyMethod,
} from '../types/models';
import { formatRupiah, generateId } from '../utils/formatters';

export const TechniciansScreen: React.FC = () => {
  const { state, isManager, isOwner, isAdmin, saveTechnician, updateSystemSettings, syncActiveRates, showToast } = useReShoes();
  const [techTab, setTechTab] = useState<'TEAM' | 'POLICY'>('TEAM');
  const [techPage, setTechPage] = useState(1);
  const [techPageSize, setTechPageSize] = useState(6);
  const [editingTech, setEditingTech] = useState<Technician | null>(null);
  const [syncRatesOnTechSave, setSyncRatesOnTechSave] = useState(true);
  const [syncingPolicy, setSyncingPolicy] = useState(false);
  const [policyMethodDraft, setPolicyMethodDraft] = useState<WagePolicyMethod | null>(null);
  const [hybridPctDraft, setHybridPctDraft] = useState<number | null>(null);
  const [defaultPricePctDraft, setDefaultPricePctDraft] = useState<number | null>(null);
  const [levelRatesDraft, setLevelRatesDraft] = useState<Record<TechnicianLevelCode, number> | null>(null);

  const policyMethod = policyMethodDraft ?? state.settings.wagePolicyMethod ?? 'TECHNICIAN_BASED';
  const hybridPct = hybridPctDraft ?? state.settings.hybridStageSharePct ?? 50;
  const defaultPricePct = defaultPricePctDraft ?? state.settings.defaultPriceWagePct ?? 40;
  const levelRates = levelRatesDraft ?? state.settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP;

  const canConfigureWagePolicy = isOwner || isAdmin;

  const openNew = () => {
    setEditingTech({
      id: '',
      name: '',
      phone: '',
      roleTitle: 'TECHNICIAN',
      level: 'JUNIOR',
      baseWageRateRp: (state.settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP).JUNIOR,
      skills: ['DEEP_CLEAN', 'REGLUE'],
      active: true,
      maxActiveTasks: 3,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  const toggleSkill = (skill: ServiceCode) => {
    if (!editingTech) return;
    const has = editingTech.skills.includes(skill);
    setEditingTech({
      ...editingTech,
      skills: has ? editingTech.skills.filter((s) => s !== skill) : [...editingTech.skills, skill],
    });
  };

  const safeTechPage = Math.min(Math.max(1, techPage), Math.max(1, Math.ceil(state.technicians.length / techPageSize)));
  const pagedTechs = state.technicians.slice((safeTechPage - 1) * techPageSize, safeTechPage * techPageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Tim Teknisi & Kebijakan Upah"
        subtitle="Kelola level teknisi (Junior–Specialist), tarif dasar, kapasitas tugas, dan metode upah"
        action={
          isManager ? (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Tambah Teknisi
            </button>
          ) : null
        }
      />

      <CompactTabBar
        ariaLabel="Tab tim teknisi"
        activeTab={techTab}
        onChange={setTechTab}
        tabs={[
          { id: 'TEAM', label: 'Daftar Tim Teknisi', icon: <Users className="h-3.5 w-3.5" />, count: state.technicians.length },
          { id: 'POLICY', label: 'Kebijakan Penggajian', icon: <Settings2 className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* Workshop Wage Policy Card */}
      {techTab === 'POLICY' && (
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-[var(--primary)]" />
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                Kebijakan Penggajian Teknisi Aktif
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Mode dipilih workshop menentukan snapshot upah per tahap saat diklaim/QC tanpa penghitungan ganda.
              </p>
            </div>
          </div>
          <StatusBadge label={WAGE_POLICY_METHOD_LABELS[state.settings.wagePolicyMethod ?? 'TECHNICIAN_BASED']} tone="gold" />
        </div>

        {canConfigureWagePolicy && (
          <div className="space-y-3 border-t border-[var(--divider-subtle)] pt-3 text-xs">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold">Metode Perhitungan Upah</label>
                <select
                  value={policyMethod}
                  onChange={(e) => setPolicyMethodDraft(e.target.value as WagePolicyMethod)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                >
                  {(Object.keys(WAGE_POLICY_METHOD_LABELS) as WagePolicyMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {WAGE_POLICY_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
              {policyMethod === 'HYBRID' && (
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Bobot Tarif Tahap (%) vs Level Teknisi</label>
                  <NumericInput
                    min={0}
                    max={100}
                    value={hybridPct}
                    onChange={(val) => setHybridPctDraft(Math.max(0, Math.min(100, val)))}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                  />
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                    Tahap {hybridPct}% + Level Teknisi {100 - hybridPct}%
                  </div>
                </div>
              )}
              {policyMethod === 'PERCENTAGE_OF_PRICE' && (
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Persentase Default Upah dari Harga (%)</label>
                  <NumericInput
                    allowDecimal
                    min={0}
                    max={100}
                    value={defaultPricePct}
                    onChange={(val) => setDefaultPricePctDraft(Math.max(0, Math.min(100, val)))}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                  />
                  <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                    Dipakai jika template tidak menyetel % khusus (dapat diatur per-template di Master Layanan)
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(TECHNICIAN_LEVEL_LABELS) as TechnicianLevelCode[]).map((lvl) => (
                <div key={lvl}>
                  <label className="mb-1 block text-[10px] font-bold text-[var(--text-muted)]">
                    Tarif {TECHNICIAN_LEVEL_LABELS[lvl]}
                  </label>
                  <NumericInput
                    min={0}
                    value={levelRates[lvl] ?? 0}
                    onChange={(val) =>
                      setLevelRatesDraft((prev) => ({
                        ...(prev ?? levelRates),
                        [lvl]: Math.max(0, val),
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={syncingPolicy}
                onClick={() =>
                  setLevelRatesDraft({
                    JUNIOR: 20_000,
                    INTERMEDIATE: 20_000,
                    SENIOR: 20_000,
                    SPECIALIST: 20_000,
                  })
                }
                className="min-h-[38px] rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/30 px-3.5 py-2 text-xs font-bold text-[var(--brand-gold)] hover:opacity-90 disabled:opacity-60"
              >
                Set Semua Level Rp20.000
              </button>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={syncingPolicy}
                  onClick={async () => {
                    setSyncingPolicy(true);
                    try {
                      await updateSystemSettings({
                        wagePolicyMethod: policyMethod,
                        hybridStageSharePct: hybridPct,
                        defaultPriceWagePct: defaultPricePct,
                        levelRatesRp: levelRates,
                      });
                      setPolicyMethodDraft(null);
                      setHybridPctDraft(null);
                      setDefaultPricePctDraft(null);
                      setLevelRatesDraft(null);
                    } finally {
                      setSyncingPolicy(false);
                    }
                  }}
                  className="min-h-[38px] rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-bold hover:bg-[var(--surface-secondary)] disabled:opacity-60"
                >
                  Simpan Kebijakan Upah
                </button>
                <button
                  type="button"
                  disabled={syncingPolicy}
                  onClick={async () => {
                    setSyncingPolicy(true);
                    try {
                      await updateSystemSettings({
                        wagePolicyMethod: policyMethod,
                        hybridStageSharePct: hybridPct,
                        defaultPriceWagePct: defaultPricePct,
                        levelRatesRp: levelRates,
                      });
                      await syncActiveRates(`Sinkronisasi kebijakan upah (${policyMethod})`);
                      setPolicyMethodDraft(null);
                      setHybridPctDraft(null);
                      setDefaultPricePctDraft(null);
                      setLevelRatesDraft(null);
                    } finally {
                      setSyncingPolicy(false);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingPolicy ? 'animate-spin' : ''}`} />
                  Simpan &amp; Sinkronkan Tugas Aktif
                </button>
              </div>
            </div>
          </div>
        )}
      </ReShoesCard>
      )}

      {techTab === 'TEAM' && (
      <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        {pagedTechs.map((tech) => {
          const activeLoad = state.assignments.filter(
            (a) =>
              !a.archived &&
              a.technicianId === tech.id &&
              (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK')
          ).length;
          const techQc = state.qcInspections.filter((q) => q.technicianId === tech.id);
          const passRate =
            techQc.length > 0
              ? `${Math.round((techQc.filter((q) => q.result === 'APPROVED').length / techQc.length) * 100)}%`
              : 'N/A';
          const totalEarnings = state.earnings
            .filter((e) => e.technicianId === tech.id)
            .reduce((sum, e) => sum + e.amountRp, 0);
          const lvl = tech.level ?? 'JUNIOR';
          const rate = tech.baseWageRateRp ?? (state.settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP)[lvl];

          return (
            <ReShoesCard key={tech.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-secondary)] text-[var(--primary)]">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-extrabold">{tech.name}</span>
                      <StatusBadge label={TECHNICIAN_LEVEL_LABELS[lvl]} tone="gold" />
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {tech.phone || 'No. HP belum diisi'} • Tarif dasar {formatRupiah(rate)}/tahap
                    </div>
                  </div>
                </div>
                <StatusBadge
                  label={tech.active ? 'Aktif' : 'Nonaktif'}
                  tone={tech.active ? 'success' : 'neutral'}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {tech.skills.map((sk) => (
                  <StatusBadge key={sk} label={SERVICE_CODE_LABELS[sk]} tone="info" />
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5 text-xs">
                <div>
                  <span className="text-[10px] text-[var(--text-muted)]">Beban Aktif</span>
                  <div className="font-mono-num font-bold">
                    {activeLoad} / {tech.maxActiveTasks}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--text-muted)]">QC Pass Rate</span>
                  <div className="font-mono-num font-bold">{passRate}</div>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--text-muted)]">Total Upah</span>
                  <div className="font-mono-num font-bold text-[var(--success)]">
                    {formatRupiah(totalEarnings)}
                  </div>
                </div>
              </div>

              {isManager && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTech({
                        ...tech,
                        level: tech.level ?? 'JUNIOR',
                        baseWageRateRp:
                          tech.baseWageRateRp ??
                          (state.settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP)[tech.level ?? 'JUNIOR'],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Level, Tarif & Skill
                  </button>
                </div>
              )}
            </ReShoesCard>
          );
        })}
      </div>
      <PaginationBar
        currentPage={safeTechPage}
        totalItems={state.technicians.length}
        pageSize={techPageSize}
        onPageChange={setTechPage}
        onPageSizeChange={(s) => {
          setTechPageSize(s);
          setTechPage(1);
        }}
        pageSizeOptions={[6, 10, 16]}
        itemLabel="teknisi"
      />
      </div>
      )}

      <ModalDialog
        open={Boolean(editingTech)}
        onClose={() => setEditingTech(null)}
        title={editingTech?.id ? `Edit Teknisi • ${editingTech.name}` : 'Tambah Teknisi Baru'}
        maxWidthClass="max-w-md"
      >
        {editingTech && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingTech.name.trim()) {
                showToast('Nama teknisi wajib diisi.', 'warning');
                return;
              }
              await saveTechnician({
                ...editingTech,
                id: editingTech.id || generateId('tech'),
              });
              if (syncRatesOnTechSave) {
                await syncActiveRates(`Pembaruan tarif dasar teknisi ${editingTech.name}`);
              }
              setEditingTech(null);
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-bold">Nama Teknisi *</label>
              <input
                type="text"
                required
                value={editingTech.name}
                onChange={(e) => setEditingTech({ ...editingTech, name: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold">Level Teknisi</label>
                <select
                  value={editingTech.level ?? 'JUNIOR'}
                  onChange={(e) => {
                    const nextLevel = e.target.value as TechnicianLevelCode;
                    setEditingTech({
                      ...editingTech,
                      level: nextLevel,
                      baseWageRateRp: (state.settings.levelRatesRp ?? DEFAULT_TECHNICIAN_LEVEL_RATES_RP)[nextLevel],
                    });
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  {(Object.keys(TECHNICIAN_LEVEL_LABELS) as TechnicianLevelCode[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {TECHNICIAN_LEVEL_LABELS[lvl]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold">Tarif Dasar Teknisi (Rp)</label>
                <NumericInput
                  min={0}
                  value={editingTech.baseWageRateRp ?? 0}
                  onChange={(val) =>
                    setEditingTech({ ...editingTech, baseWageRateRp: Math.max(0, val) })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold">No. Telepon / WA</label>
                <input
                  type="text"
                  value={editingTech.phone ?? ''}
                  onChange={(e) => setEditingTech({ ...editingTech, phone: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Maks. Tugas Aktif</label>
                <NumericInput
                  min={1}
                  max={10}
                  emptyFallback={3}
                  value={editingTech.maxActiveTasks}
                  onChange={(val) =>
                    setEditingTech({ ...editingTech, maxActiveTasks: Math.max(1, val) })
                  }
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block font-bold">Keahlian Layanan</label>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((code) => {
                  const checked = editingTech.skills.includes(code);
                  return (
                    <label
                      key={code}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold ${
                        checked
                          ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                          : 'border-[var(--border-default)] bg-[var(--surface-secondary)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSkill(code)}
                        className="hidden"
                      />
                      {SERVICE_CODE_LABELS[code]}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={editingTech.active}
                  onChange={(e) => setEditingTech({ ...editingTech, active: e.target.checked })}
                />
                Status Teknisi Aktif
              </label>
              <label className="flex items-start gap-2 rounded-xl border border-[var(--info)]/30 bg-[var(--info-bg)]/40 p-2 font-semibold">
                <input
                  type="checkbox"
                  checked={syncRatesOnTechSave}
                  onChange={(e) => setSyncRatesOnTechSave(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Sinkronkan perubahan tarif dasar ke tugas aktif yang belum QC Approved</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTech(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
              >
                Simpan Teknisi
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
