import React, { useMemo, useState } from 'react';
import { Award, Compass, HeartHandshake, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { CompactTabBar } from '../components/SharedComponents';
import {
  BUSINESS_CORE_VALUES,
  BUSINESS_MISSION_PILLARS,
  BUSINESS_STRATEGY_DIAGRAM_NODES,
  BUSINESS_VISION_DATA,
} from '../data/companyVisionMissionData';

export const CompanyVisionMissionScreen: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [visionTab, setVisionTab] = useState<'VISI' | 'MISI' | 'PETA_ARAH' | 'NILAI'>('VISI');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('biz_visi');

  const selectedNode = useMemo(
    () =>
      BUSINESS_STRATEGY_DIAGRAM_NODES.find((node) => node.id === selectedNodeId) ??
      BUSINESS_STRATEGY_DIAGRAM_NODES[0],
    [selectedNodeId]
  );

  return (
    <div className={embedded ? 'space-y-3' : 'space-y-3 pb-3'}>
      <CompactTabBar
        ariaLabel="Tab visi dan misi perusahaan"
        activeTab={visionTab}
        onChange={setVisionTab}
        tabs={[
          { id: 'VISI', label: 'Visi Usaha', icon: <Compass className="h-3.5 w-3.5" /> },
          { id: 'MISI', label: '4 Pilar Misi', count: BUSINESS_MISSION_PILLARS.length, icon: <Target className="h-3.5 w-3.5" /> },
          { id: 'PETA_ARAH', label: 'Peta Arah Usaha', icon: <Sparkles className="h-3.5 w-3.5" /> },
          { id: 'NILAI', label: 'Nilai Inti', count: BUSINESS_CORE_VALUES.length, icon: <HeartHandshake className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* Header Visi Usaha */}
      {visionTab === 'VISI' && (
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-default)] pb-4">
          <div className="max-w-4xl space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
              <Compass className="h-4 w-4" />
              <span>Visi &amp; Misi Perusahaan · {BUSINESS_VISION_DATA.companyName}</span>
            </div>
            <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {BUSINESS_VISION_DATA.headline}
            </h1>
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {BUSINESS_VISION_DATA.positioningTag} · Banjarbaru &amp; Kalimantan Selatan
            </div>
          </div>

          <div className="rounded-lg border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/35 px-3 py-1.5 text-xs font-extrabold text-[var(--brand-gold)]">
            Kompas Usaha Bengkel Sepatu
          </div>
        </div>

        <div className="mt-4 space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 sm:p-5">
          <p className="text-xs leading-7 text-[var(--text-primary)] sm:text-sm sm:leading-7">
            {BUSINESS_VISION_DATA.leadNarrative}
          </p>
          <p className="text-xs leading-7 text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            {BUSINESS_VISION_DATA.longTermAspiration}
          </p>
        </div>
      </section>
      )}

      {/* Empat Pilar Misi Usaha */}
      {visionTab === 'MISI' && (
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
              <Target className="h-4 w-4" />
              <span>Empat Pilar Misi Usaha ReShoes Banjarbaru</span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Langkah nyata sehari hari yang dijalankan seluruh tim bengkel untuk mewujudkan visi perusahaan bagi pelanggan dan masyarakat sekitar.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {BUSINESS_MISSION_PILLARS.map((pillar) => (
            <article
              key={pillar.id}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-extrabold uppercase tracking-wider"
                    style={{ color: pillar.accentColorHex }}
                  >
                    {pillar.code} · {pillar.subtitle}
                  </span>
                </div>
                <h2 className="mt-1.5 text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                  {pillar.title}
                </h2>
                <p className="mt-2 text-xs leading-6 text-[var(--text-primary)] sm:text-sm sm:leading-7">
                  {pillar.narrative}
                </p>
              </div>

              <div className="mt-3.5 border-t border-[var(--border-default)] pt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <span className="font-extrabold text-[var(--text-primary)]">Wujud Nyata di Bengkel: </span>
                {pillar.practiceHighlight}
              </div>
            </article>
          ))}
        </div>
      </section>
      )}

      {/* Diagram Visual Modern Strategi Usaha (Murni Bisnis) */}
      {visionTab === 'PETA_ARAH' && (
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--info)]">
              <Sparkles className="h-4 w-4" />
              <span>Diagram Visual Peta Arah Usaha ReShoes Banjarbaru</span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Klik pada bagian mana saja di dalam peta arah usaha untuk membaca komitmen layanan bengkel dan manfaat nyata bagi pelanggan.
            </p>
          </div>
          <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-bold text-[var(--brand-gold)]">
            Visi · Misi · Keahlian Bengkel · Dampak Nyata
          </span>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#041A2B] p-3">
          <svg
            viewBox="0 0 1160 525"
            className="mx-auto h-auto min-w-[860px] w-full select-none"
            role="img"
            aria-label="Diagram Visual Visi Misi dan Peta Arah Usaha ReShoes Banjarbaru"
          >
            <defs>
              <linearGradient id="bizLayerGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#082841" stopOpacity="0.94" />
                <stop offset="100%" stopColor="#0B3352" stopOpacity="0.94" />
              </linearGradient>
              <marker
                id="bizArrowGold"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
              </marker>
            </defs>

            {[
              { y: 16, h: 116, label: 'LAPIS 1 · VISI UTAMA USAHA RESHOES BANJARBARU', color: '#F5C744' },
              { y: 142, h: 118, label: 'LAPIS 2 · EMPAT PILAR MISI USAHA', color: '#38BDF8' },
              { y: 270, h: 114, label: 'LAPIS 3 · LIMA KEAHLIAN LAYANAN BENGKEL SEPATU', color: '#A78BFA' },
              { y: 394, h: 116, label: 'LAPIS 4 · DAMPAK NYATA BAGI PELANGGAN, PENGRAJIN & LINGKUNGAN', color: '#22C55E' },
            ].map((band) => (
              <g key={band.label}>
                <rect
                  x={20}
                  y={band.y}
                  width={1120}
                  height={band.h}
                  rx={12}
                  fill="url(#bizLayerGrad)"
                  stroke="rgba(217, 224, 229, 0.18)"
                  strokeWidth={1}
                />
                <text
                  x={38}
                  y={band.y + 19}
                  fill={band.color}
                  fontSize="10"
                  fontWeight="800"
                  letterSpacing="0.08em"
                >
                  {band.label}
                </text>
              </g>
            ))}

            {[290, 580, 870].map((cx) => (
              <line
                key={`b-conn-1-${cx}`}
                x1={cx}
                y1={122}
                x2={cx}
                y2={164}
                stroke="#F5C744"
                strokeWidth={1.7}
                strokeDasharray="4 3"
                markerEnd="url(#bizArrowGold)"
              />
            ))}
            {[165, 440, 720, 995].map((cx) => (
              <line
                key={`b-conn-2-${cx}`}
                x1={cx}
                y1={250}
                x2={cx}
                y2={292}
                stroke="#F5C744"
                strokeWidth={1.7}
                strokeDasharray="4 3"
                markerEnd="url(#bizArrowGold)"
              />
            ))}
            {[300, 580, 860].map((cx) => (
              <line
                key={`b-conn-3-${cx}`}
                x1={cx}
                y1={374}
                x2={cx}
                y2={418}
                stroke="#F5C744"
                strokeWidth={1.7}
                strokeDasharray="4 3"
                markerEnd="url(#bizArrowGold)"
              />
            ))}

            {BUSINESS_STRATEGY_DIAGRAM_NODES.map((node) => {
              const isSelected = node.id === selectedNode.id;
              return (
                <g key={node.id} onClick={() => setSelectedNodeId(node.id)} className="cursor-pointer">
                  <rect
                    x={node.x}
                    y={node.y}
                    width={node.width}
                    height={node.height}
                    rx={10}
                    fill={isSelected ? '#103D60' : '#062236'}
                    stroke={isSelected ? node.accentHex : 'rgba(217, 224, 229, 0.25)'}
                    strokeWidth={isSelected ? 2.5 : 1.2}
                  />
                  <text
                    x={node.x + 14}
                    y={node.y + 22}
                    fill={node.accentHex}
                    fontSize="9.5"
                    fontWeight="800"
                    letterSpacing="0.06em"
                  >
                    {node.code}
                  </text>
                  <text
                    x={node.x + 14}
                    y={node.y + 44}
                    fill="#FFFFFF"
                    fontSize="12"
                    fontWeight="800"
                  >
                    {node.title}
                  </text>
                  <text
                    x={node.x + 14}
                    y={node.y + 64}
                    fill="#D9E0E5"
                    fontSize="10.5"
                    fontWeight="500"
                  >
                    {node.subtitle}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
            {selectedNode.layerLabel} · {selectedNode.code}
          </div>
          <h3 className="mt-0.5 text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
            {selectedNode.title}
          </h3>
          <p className="mt-2 text-xs leading-6 text-[var(--text-primary)] sm:text-sm sm:leading-7">
            {selectedNode.narrative}
          </p>
          <div className="mt-2 text-xs font-semibold text-[var(--text-secondary)]">
            Komitmen Utama: <span className="text-[var(--text-primary)]">{selectedNode.concreteCommitment}</span>
          </div>
        </div>
      </section>
      )}

      {/* Budaya & Nilai Inti Usaha */}
      {visionTab === 'NILAI' && (
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4">
        <div className="flex items-center gap-2 border-b border-[var(--border-default)] pb-3 text-xs font-extrabold uppercase tracking-wider text-[var(--success)]">
          <HeartHandshake className="h-4 w-4" />
          <span>Nilai Inti &amp; Budaya Kerja Bengkel ReShoes Banjarbaru</span>
        </div>

        <div className="mt-4 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {BUSINESS_CORE_VALUES.map((val) => (
            <div
              key={val.id}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[11px] font-extrabold uppercase tracking-wider"
                  style={{ color: val.accentColorHex }}
                >
                  {val.code}
                </span>
                {val.id === 'val_presisi' ? (
                  <Award className="h-4 w-4 text-[var(--brand-gold)]" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
                )}
              </div>
              <h3 className="mt-1.5 text-sm font-extrabold text-[var(--text-primary)]">{val.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{val.narrative}</p>
            </div>
          ))}
        </div>
      </section>
      )}
    </div>
  );
};
