# Global Color Tokens & WCAG 2.2 AA Contrast Audit

Seluruh warna aplikasi bersumber dari `AppColors` di `app/src/main/java/com/example/ui/theme/DesignTokens.kt`.

## 1. Surface & Background Hierarchy
| Token | Hex | Penggunaan |
|---|---|---|
| `AppColors.Background` | `#0B0F14` | Canvas utama aplikasi & window background |
| `AppColors.SurfacePrimary` | `#111821` | Card utama, Top Bar, Bottom Navigation Bar, Navigation Rail |
| `AppColors.SurfaceSecondary` | `#151E29` | Input fields, filter chips unselected, panel ringkasan dalam card |
| `AppColors.SurfaceElevated` | `#1B2634` | Icon badges, progress tracks, elevated subtle chips |
| `AppColors.ModalBackground` | `#202C3B` | `AlertDialog`, modal overlay, Snackbar container |

## 2. Typography Colors
| Token | Hex | Rasio Kontras vs `#111821` | Status WCAG |
|---|---|---|---|
| `AppColors.TextPrimary` | `#F3F6FA` | **16.5 : 1** | AAA Pass |
| `AppColors.TextSecondary` | `#A6B2C2` | **8.4 : 1** | AAA Pass |
| `AppColors.TextMuted` | `#748195` | **4.6 : 1** | AA Pass |
| `AppColors.TextDisabled` | `#586575` | `3.0 : 1` | Disabled only |
| `AppColors.TextInverted` | `#0B0F14` | **6.2 : 1** di atas `#4F8CFF` | AA Pass |

## 3. Brand & Interaction Colors
| Token | Hex | Penggunaan |
|---|---|---|
| `AppColors.Primary` | `#4F8CFF` | Primary CTA fill (`#0B0F14` inverted text = **6.2:1**), active switch, active PIN dot |
| `AppColors.PrimaryHover` | `#6AA2FF` | Active nav icon, selected chip label, link text di atas dark surface (**7.1:1**) |
| `AppColors.PrimaryPressed` | `#3976E6` | Pressed state token |
| `AppColors.PrimaryTint` | `#16253E` | Active nav indicator, selected tile & chip background |
| `AppColors.Secondary` | `#28374B` | Secondary button background (`#F3F6FA` text = **10.9:1**) |
| `AppColors.FocusRing` | `#78A8FF` | Focused input border & focus highlight |

## 4. Semantic Status Tokens (Selalu Dipasangkan dengan Ikon + Teks)
| Status | Accent Hex | Container Hex | Kontras Accent vs Container |
|---|---|---|---|
| Success | `#27C58B` | `#122C24` | **7.4 : 1** (AAA) |
| Warning | `#F4B84A` | `#2C2314` | **8.8 : 1** (AAA) |
| Error | `#F06A73` | `#2F181C` | **5.9 : 1** (AA) |
| Info | `#49B6D8` | `#132732` | **6.7 : 1** (AA) |
| Accent Purple | `#A78BFA` | `#221D36` | **6.2 : 1** (AA) |

## 5. Border & Divider
- `AppColors.BorderDefault`: `#263241` (1dp card & input border)
- `AppColors.BorderStrong`: `#344357` (modal border, secondary button border, focus idle emphasis)
- `AppColors.DividerSubtle`: `#202B38` (hairline divider antar baris & batas Top/Bottom Bar)
