# Component Guidelines

Seluruh komponen reusable inti tersedia di `app/src/main/java/com/example/ui/components/SharedComponents.kt` dan `WaitingListScreen.kt` (`DarkFilterChip`).

## 1. Core Reusable Primitives
- **`ReShoesTopBar`**: Header compact (`minHeight = 56dp`), background `#111821`, bottom hairline `#202B38`, opsional tombol kembali `48x48dp` dengan `Icons.AutoMirrored.Filled.ArrowBack`.
- **`ReShoesCard`**: Container seragam berbasis `Surface`, background `#111821`, border `1dp` `#263241`, radius `14dp`, padding standar `14–16dp`. Tanpa shadow berat.
- **`SectionHeader`**: Judul bagian `16sp SemiBold` + subtitle `12sp Muted` + trailing action opsional.
- **`PrimaryButton`**: Fill `#4F8CFF`, teks `#0B0F14` (kontras 6.2:1), radius `12dp`, tinggi minimal `48dp`. Batasi maksimal 1 primary button dominan per layar/card.
- **`SecondaryButton`**: Fill `#28374B`, border `1dp` `#344357`, teks `#F3F6FA`, radius `12dp`, tinggi minimal `48dp`.
- **`DestructiveButton`**: Fill `#2F181C`, border `#F06A73` 55%, teks `#F06A73`, tinggi minimal `48dp`. Wajib didahului dialog konfirmasi untuk aksi permanen/keluar.
- **`StatusBadge`**: Pill semantik dengan **ikon + teks singkat + warna container gelap** (tidak pernah bergantung pada warna saja).
- **`KpiMetricCard`**: Card metrik compact dengan icon chip `28dp` dan nilai angka `.tabular()`.
- **`DarkFilterChip`**: Filter chip dengan surface `#151E29` (idle) -> `#16253E` + border `#4F8CFF` (selected).
- **`reShoesInputColors()`**: Token warna konsisten untuk semua `OutlinedTextField` (container `#151E29`, border idle `#263241`, focus `#78A8FF`, error `#F06A73`).
- **`EmptyStateCard`**: Keadaan kosong terstruktur dengan icon badge `48dp`, judul singkat, dan arahan tindakan berikutnya.
- **`QcPassRateCard` & `ServiceMixBarChart`**: Visualisasi data dark-mode terkalibrasi tanpa efek neon.
- **`WorkPhotoThumbnail`, `FullScreenPhotoDialog`, `ShoeQrCodeDialog`**: Dokumentasi foto dan QR identitas sepatu (area QR menggunakan pad terang `#F8FAFC` di dalam modal gelap `#202C3B` demi keandalan pemindaian kamera).

## 2. Standar Ikon
- Menggunakan Material Icons vector (`Icons.Outlined.*` untuk default/unselected, `Icons.Filled.*` untuk tab navigasi terpilih, `Icons.AutoMirrored.*` untuk navigasi arah).
- **Dilarang keras** menggunakan emoji sebagai ikon UI.
- Ukuran konsisten: `14–16dp` inline metadata, `18–20dp` tombol/card, `22dp` bottom navigation bar.
