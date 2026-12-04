# ReShoes Technician — Design System & Information Architecture

## 1. Design Direction
**Premium Minimalist Dark UI** terinspirasi standar aplikasi produktivitas modern (Linear, Stripe, Revolut, Raycast). Fokus utama:
- Hierarki visual yang tenang melalui **layered dark surfaces** (`#0B0F14` -> `#111821` -> `#151E29` -> `#1B2634` -> `#202C3B`) tanpa pure black `#000000`.
- Batas tipis `1.dp` (`#263241` / `#344357`) menggantikan shadow berat yang tidak efektif di mode gelap.
- Kepadatan informasi **compact** namun lega untuk pengoperasian satu tangan di layar 360–430dp maupun tablet (>=600dp).
- Satu warna aksen primer (`#4F8CFF`) dipakai secara selektif hanya untuk primary CTA dan status aktif.

## 2. Arsitektur Token Tunggal (Single Source of Truth)
Seluruh token dikelola terpusat di:
- `app/src/main/java/com/example/ui/theme/DesignTokens.kt`:
  1. `AppColors` (Background, Surface, Typography, Brand, Semantic, Border, Divider)
  2. `AppSpacing` (`4 / 8 / 12 / 16 / 20 / 24 / 32 dp`)
  3. `AppRadius` (`8 / 10 / 12 / 14 / 16 / 999 dp`)
  4. `AppElevation` (`0 / 1 / 2 / 4 dp`)
  5. `AppIconSize` (`14 / 16 / 20 / 22 / 24 / 28 dp`)
  6. `AppComponentSize` (`MinTouchTarget 48dp`, `ButtonHeight 48dp`, `TopBarHeight 56dp`, `BorderHairline 1dp`)
  7. `AppMotion` (`120ms / 200ms / 260ms`)
  8. `AppBreakpoints` (`360dp / 390dp / 430dp / 600dp`)
  9. `AppAccessibility` (WCAG 2.2 AA contrast thresholds & 48dp touch target)
- `app/src/main/java/com/example/ui/theme/Color.kt` (semantic aliases)
- `app/src/main/java/com/example/ui/theme/Type.kt` (Inter typography scale + `.tabular()`)
- `app/src/main/java/com/example/ui/theme/Theme.kt` (Material 3 `darkColorScheme` & `ReShoesShapes`)
- `app/src/main/res/values/themes.xml` (dark `#0B0F14` window background anti cold-start flash)

## 3. Information Architecture (Phase 4)

### 3.1 Sitemap & Screen Hierarchy
- **Auth Gate**: `AuthScreen` (Pemilihan 8 akun PIN lokal: Owner, Admin, 6 Teknisi + PIN 6 digit PBKDF2)
- **Primary Navigation (5 Tab Maksimal)**:
  - **Role Owner & Admin**: `Beranda (dashboard)` • `Antrean (waiting)` • `Tugas (tasks)` • `QC (qc)` • `Keuangan (finance)`
  - **Role Teknisi**: `Beranda (dashboard)` • `Antrean (waiting)` • `Tugas (tasks)` • `Upah (finance)` • `Akun (audit_profile)`
- **Secondary Screens (Sub-Menu Manajemen dari Dashboard)**:
  - `OrdersScreen` (+ `CreateOrderDialog`, `ShoeQrCodeDialog`)
  - `ServicesScreen` (+ `EditServiceTemplateDialog`)
  - `TechniciansScreen` (+ `TechnicianFormDialog`)
  - `ReportsScreen` (+ `PdfPreviewDialog`)
  - `ArchiveScreen` (Dry-run, Generate, Verify, Owner Approve, Owner Reset)
  - `AuditAndProfileScreen` (Kelola PIN, Pengaturan Workshop, Audit Log Permanen)

### 3.2 User Journeys Utama
1. **Login PIN Tanpa Google Sign-In**: Pilih akun (Owner/Admin/Teknisi) -> Masukkan 6 digit PIN -> Verifikasi PBKDF2 lokal -> Masuk Dashboard sesuai RBAC.
2. **Alur Produksi & Upah**: Manager buat Order -> Tahap pertama muncul di `WaitingListScreen` -> Teknisi klaim tugas secara atomik -> Mulai & unggah foto Before/Process/After di `TasksScreen` -> Kirim ke `QualityControlScreen` -> Inspektor menyetujui QC -> Upah otomatis tercatat di `FinanceScreen` dan tahap berikutnya terbuka.
3. **Penggajian & Pelaporan**: Manager generate payroll bulanan -> Review -> Owner approve -> Catat pembayaran (penuh/parsial + bukti) -> Preview/Unduh/Cetak Slip & 7 Laporan PDF di `ReportsScreen`.
4. **Siklus Arsip 2-Bulanan**: Jalankan Dry-Run -> Buat Arsip -> Verifikasi -> Owner Approve & Reset -> Data selesai dipindah ke Historical Archive tanpa menghapus data finansial & audit.

### 3.3 Component Mapping
| Screen | Komponen Reusable Utama |
|---|---|
| `AuthScreen` | `ReShoesCard`, `AccountSelectorTile`, `PinKeypadDigitButton`, `PinKeypadActionButton` |
| `DashboardScreen` | `ReShoesCard`, `PrimaryButton`, `SecondaryButton`, `SectionHeader`, `KpiMetricCard`, `QcPassRateCard`, `ServiceMixBarChart`, `QuickModuleTile` |
| `WaitingListScreen` | `DarkFilterChip`, `ReShoesCard`, `StatusBadge`, `PrimaryButton`, `EmptyStateCard` |
| `TasksScreen` | `DarkFilterChip`, `ReShoesCard`, `StatusBadge`, `WorkPhotoThumbnail`, `FullScreenPhotoDialog`, `PrimaryButton`, `SecondaryButton` |
| `QualityControlScreen` | `DarkFilterChip`, `ReShoesCard`, `StatusBadge`, `WorkPhotoThumbnail`, `PrimaryButton`, `DestructiveButton` |
| `FinanceScreen` | `DarkFilterChip`, `KpiMetricCard`, `ReShoesCard`, `StatusBadge`, `PrimaryButton`, `SecondaryButton` |
| `OrdersScreen` / `ServicesScreen` | `ReShoesTopBar`, `DarkFilterChip`, `ReShoesCard`, `StatusBadge`, `ShoeQrCodeDialog`, `reShoesInputColors()` |
| `TechniciansScreen` / `ReportsScreen` | `DarkFilterChip`, `ReShoesCard`, `StatusBadge`, `PrimaryButton`, `SecondaryButton`, `PdfPreviewDialog` |
| `ArchiveScreen` / `AuditAndProfileScreen` | `ReShoesTopBar`, `SectionHeader`, `ReShoesCard`, `StatusBadge`, `PrimaryButton`, `SecondaryButton`, `DestructiveButton` |
