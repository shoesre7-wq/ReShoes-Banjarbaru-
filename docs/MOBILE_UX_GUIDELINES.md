# Mobile UX, Responsive & Accessibility Guidelines

## 1. Layout & Breakpoints
| Kelas Layar | Lebar | Perilaku Tata Letak |
|---|---|---|
| Small Phone | `360dp` | Padding horizontal `16dp`, KPI grid 2 kolom, chip horizontal scroll (`LazyRow`), teks judul 1 baris + ellipsis |
| Standard Phone | `390dp` | Bottom `NavigationBar` 5 tab dengan hairline divider atas |
| Large Phone | `430dp` | Form Auth/PIN dibatasi `widthIn(max = 480.dp)` agar tetap ergonomis satu tangan |
| Tablet / Foldable | `>= 600dp` | Otomatis beralih dari `NavigationBar` bawah ke `NavigationRail` samping kiri (`VerticalDivider` `#202B38`) |

## 2. Safe Areas & Edge-to-Edge
- `enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(...), navigationBarStyle = SystemBarStyle.dark(...))` di `MainActivity.kt` menjaga ikon status bar & gesture bar tetap terang di atas canvas `#0B0F14`.
- `Scaffold(contentWindowInsets = WindowInsets.safeDrawing)` serta `.statusBarsPadding().navigationBarsPadding()` pada `AuthScreen` menjamin tidak ada konten tertutup notch atau system gesture bar.

## 3. Accessibility (WCAG 2.2 AA)
- **Touch Targets**: Seluruh tombol, `IconButton`, tile akun, dan tombol keypad PIN memenuhi minimum `48dp x 48dp`.
- **Contrast**: Seluruh pasangan teks/surface terverifikasi >= `4.5:1` (termasuk teks gelap `#0B0F14` pada tombol primary `#4F8CFF` sebesar `6.2:1`).
- **Non-Color Status Indicators**: Setiap `StatusBadge` menampilkan kombinasi ikon vektor + label teks + latar belakang semantik.
- **Content Descriptions & TestTags**: Semua ikon interaktif memiliki `contentDescription` deskriptif dan elemen utama memiliki `Modifier.testTag(...)` snake_case.

## 4. Anti-Patterns yang Dihindari
- Tidak ada pure black `#000000` atau latar putih menyilaukan pada UI layar utama.
- Tidak ada glassmorphism berlebihan, glow neon, atau gradien dekoratif mencolok.
- Tidak ada emoji yang dipakai sebagai ikon navigasi/tombol.
- Tidak ada teks menumpuk atau overflow horizontal pada perangkat 360dp.
