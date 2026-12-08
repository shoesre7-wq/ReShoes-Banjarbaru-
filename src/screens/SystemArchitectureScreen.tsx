import React from 'react';
import { ReShoesCard, SectionHeader } from '../components/SharedComponents';
import { SystemArchitectureDiagrams } from '../components/SystemArchitectureDiagrams';

export const SystemArchitectureScreen: React.FC = () => {
  return (
    <div className="space-y-4">
      <SectionHeader
        title="Workflow Logika Sistem & Arsitektur Framework"
        subtitle="Penjelasan ringkas alur bisnis workshop ReShoes beserta diagram interaktif produksi, proteksi order, dan ketahanan data."
      />

      <ReShoesCard className="p-4 sm:p-5">
        <div className="mb-3">
          <h2 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
            Ringkasan Alur Kerja Bisnis ReShoes
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Gambaran singkat bagaimana pesanan pelanggan diproses dari kasir sampai sepatu siap diambil.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">01. Input Order &amp; Antrean Adil</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Saat Admin mencatat sepatu pelanggan atau mitra B2B, tombol simpan otomatis terkunci agar order tidak
              masuk dua kali. Setiap sepatu langsung masuk ke jalur layanannya, dan sistem membatasi maksimal 5 pasang
              terdepan yang aktif dikerjakan supaya antrean tetap tertib sesuai urutan datang.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">02. Pengerjaan Teknisi, QC &amp; Upah</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Teknisi mengambil pekerjaan dari antrean, mengunggah foto sebelum dan sesudah pengerjaan, lalu mengirim
              hasilnya untuk diperiksa tim Quality Control. Jika lulus QC, tahap selanjutnya terbuka dan upah teknisi
              Rp20.000 otomatis tercatat; jika belum sesuai, sepatu dikembalikan untuk perbaikan ulang tanpa upah ganda.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">03. Pembayaran, Laporan &amp; Cadangan Data</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Setelah semua tahap selesai, kasir dapat mencetak struk thermal dan mengirim kabar siap ambil lewat
              WhatsApp. Pemasukan, biaya bahan, pengeluaran, dan gaji teknisi langsung terhitung ke laporan laba rugi
              Owner, sementara seluruh data tersimpan aman di server dan otomatis tersinkron ke cloud agar tidak hilang.
            </p>
          </div>
        </div>
      </ReShoesCard>

      <ReShoesCard className="p-3 sm:p-4">
        <SystemArchitectureDiagrams initialTab="workflow" />
      </ReShoesCard>
    </div>
  );
};
