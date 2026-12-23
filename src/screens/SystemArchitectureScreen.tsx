import React, { useMemo, useState } from 'react';
import {
  Cloud,
  Database,
  GitBranch,
  Layers,
  Pause,
  Play,
  Printer,
  Server,
  Smartphone,
  Workflow,
} from 'lucide-react';
import { CompactTabBar } from '../components/SharedComponents';
import { SystemArchitectureDiagrams } from '../components/SystemArchitectureDiagrams';
import { BusinessLogicErdKidFriendly } from '../components/BusinessLogicErdKidFriendly';
import { VisionMissionSystemShowcase } from '../components/VisionMissionSystemShowcase';
import { CheckMorph } from '../components/InteractiveUiEffects';
import { useReShoes } from '../store/ReShoesContext';

type ArchitectureSimpleTab = 'ANIMATED_ERD' | 'SYSTEM_FLOW' | 'MODULES_TOKENS';

interface SimpleArchLayer {
  id: string;
  step: string;
  title: string;
  roleLabel: string;
  simpleDesc: string;
  examples: string;
  accentHex: string;
  icon: React.ReactNode;
}

const SIMPLE_ARCH_LAYERS: SimpleArchLayer[] = [
  {
    id: 'client',
    step: '1',
    title: 'Layar HP & Komputer',
    roleLabel: 'Kasir, Teknisi, QC & Owner',
    simpleDesc:
      'Tempat tim mengetuk tombol order, absen GPS, foto sepatu, dan cek laporan secara langsung.',
    examples: 'Web Browser + APK Android',
    accentHex: '#38BDF8',
    icon: <Smartphone className="h-4 w-4" />,
  },
  {
    id: 'server',
    step: '2',
    title: 'Mesin Pengatur Antrean',
    roleLabel: 'Aturan FIFO 5 Slot & Upah',
    simpleDesc:
      'Mengatur giliran sepatu paling awal masuk, mengunci tahap berurutan, dan menghitung upah otomatis saat lulus QC.',
    examples: 'Server Express + Mesin Antrean',
    accentHex: '#F5C744',
    icon: <Server className="h-4 w-4" />,
  },
  {
    id: 'storage',
    step: '3',
    title: 'Brankas Data & Cloud',
    roleLabel: 'Simpan Aman & Sinkron',
    simpleDesc:
      'Menyimpan nota, foto sepatu di Cloud Storage, dan cadangan otomatis supaya data tidak hilang walau ganti HP.',
    examples: 'SQLite + Firebase + Google Drive',
    accentHex: '#22C55E',
    icon: <Cloud className="h-4 w-4" />,
  },
  {
    id: 'output',
    step: '4',
    title: 'Cetak & Kabar Tamu',
    roleLabel: 'Printer Bluetooth & WhatsApp',
    simpleDesc:
      'Mengirim struk langsung ke printer thermal Bluetooth dan menyiapkan pesan WhatsApp & PDF pengerjaan.',
    examples: 'Thermal ESC/POS + WA + PDF',
    accentHex: '#A78BFA',
    icon: <Printer className="h-4 w-4" />,
  },
];

export const SystemArchitectureScreen: React.FC = () => {
  const { state, setCurrentScreen } = useReShoes();
  const [activeTab, setActiveTab] = useState<ArchitectureSimpleTab>('ANIMATED_ERD');
  const [selectedLayerId, setSelectedLayerId] = useState<string>('client');
  const [animateArch, setAnimateArch] = useState<boolean>(true);
  const [showModules, setShowModules] = useState<boolean>(true);

  const selectedLayer = useMemo(
    () => SIMPLE_ARCH_LAYERS.find((l) => l.id === selectedLayerId) ?? SIMPLE_ARCH_LAYERS[0],
    [selectedLayerId]
  );

  const liveCounts = useMemo(
    () => ({
      orders: state.orders.filter((o) => !o.archived).length,
      shoes: state.shoes.filter((s) => !s.archived).length,
      readyTasks: state.assignments.filter((a) => !a.archived && a.status === 'READY').length,
      techs: state.technicians.filter((t) => t.active).length,
    }),
    [state.assignments, state.orders, state.shoes, state.technicians]
  );

  return (
    <div className="space-y-3 pb-4">
      {/* Compact Plain-Language Header */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
              <Workflow className="h-3.5 w-3.5" />
              <span>Workflow &amp; Arsitektur Sistem Sederhana</span>
            </div>
            <h1 className="mt-1 text-base font-extrabold tracking-tight text-[var(--text-primary)] sm:text-lg">
              Peta Cara Kerja Aplikasi &amp; Animasi ERD Sistem
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Penjelasan ringkas dan visual animasi tentang bagaimana data mengalir dari kasir, antrean teknisi, penyimpanan cloud, hingga cetak struk Bluetooth.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
              {liveCounts.orders} Order · {liveCounts.shoes} Sepatu · {liveCounts.techs} Teknisi
            </div>
            <button
              type="button"
              onClick={() => setCurrentScreen('dashboard')}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--brand-gold)]/50"
            >
              Ke Beranda
            </button>
          </div>
        </div>

        <CompactTabBar
          className="mt-3"
          ariaLabel="Navigasi arsitektur sederhana"
          tabs={[
            { id: 'ANIMATED_ERD', label: '1. Alur & ERD Animasi', icon: <GitBranch className="h-3.5 w-3.5" /> },
            { id: 'SYSTEM_FLOW', label: '2. Diagram Teknis', icon: <Workflow className="h-3.5 w-3.5" /> },
            { id: 'MODULES_TOKENS', label: '3. Daftar Modul', icon: <Layers className="h-3.5 w-3.5" /> },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        />
      </div>

      {activeTab === 'ANIMATED_ERD' && (
        <div className="space-y-3">
          {/* Animated 4-Layer System Architecture Strip */}
          <section
            aria-label="Animasi arsitektur sistem 4 lapis sederhana"
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[var(--brand-gold)]" />
                <div>
                  <h2 className="text-sm font-extrabold text-[var(--text-primary)]">
                    Animasi Arsitektur Sistem (4 Bagian Utama)
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Ketuk salah satu kotak di bawah untuk membaca penjelasan sederhananya
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAnimateArch((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  animateArch
                    ? 'border-sky-500/45 bg-sky-500/12 text-sky-600 dark:text-sky-300'
                    : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                {animateArch ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                <span>{animateArch ? 'Animasi Aktif' : 'Animasi Dijeda'}</span>
                <CheckMorph checked={animateArch} size={14} accent="info" />
              </button>
            </div>

            {/* Interactive Animated SVG System Diagram */}
            <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#061829] p-3">
              <svg
                viewBox="0 0 1000 175"
                className="mx-auto h-auto min-w-[680px] w-full select-none"
                role="img"
                aria-label="Animasi Alur Arsitektur Sistem 4 Lapis ReShoes"
              >
                <defs>
                  <marker id="sysArchArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
                  </marker>
                </defs>

                {[
                  { id: 'f1', path: 'M 225 84 L 272 84', color: '#38BDF8' },
                  { id: 'f2', path: 'M 477 84 L 524 84', color: '#F5C744' },
                  { id: 'f3', path: 'M 729 84 L 776 84', color: '#22C55E' },
                ].map((link) => (
                  <g key={link.id}>
                    <path
                      d={link.path}
                      fill="none"
                      stroke={link.color}
                      strokeWidth="2.5"
                      className={animateArch ? 'rn-erd-flow-line' : undefined}
                      markerEnd="url(#sysArchArrow)"
                    />
                    {animateArch && (
                      <circle r="4" fill={link.color} stroke="#FFFFFF" strokeWidth="1.2">
                        <animateMotion dur="1.35s" repeatCount="indefinite" path={link.path} />
                      </circle>
                    )}
                  </g>
                ))}

                {SIMPLE_ARCH_LAYERS.map((layer, idx) => {
                  const x = 18 + idx * 252;
                  const active = selectedLayerId === layer.id;
                  return (
                    <g
                      key={layer.id}
                      onClick={() => setSelectedLayerId(layer.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x}
                        y={22}
                        width={206}
                        height={126}
                        rx={14}
                        fill={active ? '#0F2E49' : '#092136'}
                        stroke={layer.accentHex}
                        strokeWidth={active ? 2.6 : 1.3}
                      />
                      <circle cx={x + 22} cy={46} r={11} fill={layer.accentHex} />
                      <text x={x + 22} y={50} textAnchor="middle" fill="#041524" fontSize="11" fontWeight="800">
                        {layer.step}
                      </text>
                      <text x={x + 40} y={50} fill="#FFFFFF" fontSize="12" fontWeight="800">
                        {layer.title}
                      </text>
                      <text x={x + 14} y={76} fill={layer.accentHex} fontSize="10.5" fontWeight="700">
                        {layer.roleLabel}
                      </text>
                      <text x={x + 14} y={102} fill="#CBD5E1" fontSize="10">
                        {layer.examples}
                      </text>
                      <rect
                        x={x + 14}
                        y={114}
                        width={178}
                        height={22}
                        rx={6}
                        fill={active ? layer.accentHex : 'rgba(255,255,255,0.06)'}
                        fillOpacity={active ? 0.22 : 1}
                      />
                      <text x={x + 103} y={128.5} textAnchor="middle" fill="#F8FAFC" fontSize="9.5" fontWeight="700">
                        {active ? 'Sedang Dibaca' : 'Ketuk untuk Info'}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Plain-Language Explanation Card for Selected Layer */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: `${selectedLayer.accentHex}22`,
                    color: selectedLayer.accentHex,
                  }}
                >
                  {selectedLayer.icon}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[var(--text-primary)]">
                    Bagian {selectedLayer.step}: {selectedLayer.title} ({selectedLayer.roleLabel})
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {selectedLayer.simpleDesc}
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)]">
                {selectedLayer.examples}
              </span>
            </div>
          </section>

          {/* Animated Kid-Friendly Business ERD */}
          <BusinessLogicErdKidFriendly />
        </div>
      )}

      {activeTab === 'SYSTEM_FLOW' && <SystemArchitectureDiagrams initialTab="workflow" />}

      {activeTab === 'MODULES_TOKENS' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowModules(true)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                showModules
                  ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#0B1C2D]'
                  : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
              }`}
            >
              Direktori Modul
            </button>
            <button
              type="button"
              onClick={() => setShowModules(false)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                !showModules
                  ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#0B1C2D]'
                  : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
              }`}
            >
              Standar Warna &amp; Token UI
            </button>
          </div>
          <VisionMissionSystemShowcase
            initialSection={showModules ? 'MODULE_DIRECTORY' : 'DESIGN_TOKENS'}
          />
        </div>
      )}
    </div>
  );
};
