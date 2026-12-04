# Typography System — Inter Compact Dark Scale

## 1. Pemilihan Font
Aplikasi menggunakan **Inter** (`app/src/main/res/font/inter.ttf` melalui `R.font.inter`) sebagai font tunggal untuk seluruh antarmuka:
- Dirancang khusus untuk keterbacaan UI layar kecil berdensitas tinggi dengan tall x-height.
- Mendukung fitur OpenType **Tabular Figures (`tnum`)** untuk menyelaraskan angka KPI, nominal Rupiah (`Rp 150.000`), kode sepatu (`RS-2026-001`), dan tombol keypad PIN.
- Di-bundle secara lokal (`.ttf`) sehingga selalu konsisten tanpa ketergantungan jaringan.

## 2. Skala Tipografi (`Type.kt`)
| Role | Material3 Token | Size | Weight | Line Height | Letter Spacing |
|---|---|---|---|---|---|
| Display | `displayLarge` | `28sp` | Bold (700) | `34sp` | `-0.4sp` |
| Page Hero | `headlineLarge` | `24sp` | Bold (700) | `30sp` | `-0.3sp` |
| Screen Title | `headlineMedium` | `22sp` | Bold (700) | `28sp` | `-0.25sp` |
| KPI Value | `headlineSmall` | `18sp` | Bold (700) | `24sp` | `-0.15sp` |
| Section Title | `titleLarge` | `16sp` | SemiBold (600) | `22sp` | `-0.1sp` |
| Card Title | `titleMedium` | `14sp` | SemiBold (600) | `20sp` | `0sp` |
| Compact Title | `titleSmall` | `13sp` | Medium (500) | `18sp` | `0sp` |
| Body | `bodyLarge` | `14sp` | Regular (400) | `20sp` | `0sp` |
| Secondary | `bodyMedium` | `13sp` | Regular (400) | `18sp` | `0sp` |
| Caption | `bodySmall` | `12sp` | Regular (400) | `16sp` | `0sp` |
| Button | `labelLarge` | `14sp` | SemiBold (600) | `20sp` | `0sp` |
| Chip / Meta | `labelMedium` | `12sp` | Medium (500) | `16sp` | `0sp` |
| Small Label | `labelSmall` | `11sp` | Medium (500) | `15sp` | `0sp` |

## 3. Aturan Penggunaan
1. **Tabular Figures**: Seluruh nominal Rupiah, persentase QC, angka KPI, kode order/sepatu, timestamp, dan digit keypad wajib menerapkan `.tabular()` (`fontFeatureSettings = "tnum"`).
2. **Ellipsis & Truncation**: Judul card, nama teknisi, dan label navigasi dibatasi `maxLines = 1` dengan `TextOverflow.Ellipsis` untuk mencegah overflow di layar `360dp`.
3. **Skalabilitas**: Seluruh ukuran teks memakai `sp` agar kompatibel dengan preferensi Dynamic Font Scaling Android.
