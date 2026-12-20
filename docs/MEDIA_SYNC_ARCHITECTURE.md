# ReShoes Enterprise Media Synchronization Architecture

## 1. Arsitektur Terpusat

```
ANDROID APK (WebView) ───┐
                         ├──> Image Optimizer (WebP / JPEG fallback: 280px / 1080px / ≤2048px + SHA-256 per varian)
WEB APPLICATION ─────────┘                │
                                          ▼
                            Persistent IndexedDB Upload Queue
                   (LOCAL_PENDING → WAITING_UPLOAD → UPLOADING →
                    SERVER_RECEIVED → STORAGE_VERIFIED →
                    METADATA_COMMITTED → COMPLETED | RETRYING | FAILED)
                                          │
                 ┌────────────────────────┴────────────────────────┐
                 ▼                                                 ▼
      Firebase Storage (Primary Object Storage)       ReShoes Central Server API
      workshops/{workshopId}/photos/{photoId}/        (/api/media/upload, durable SQLite
        - thumbnail.webp                               media_blobs + media_assets)
        - medium.webp                                              │
        - original.webp                                            ▼
                 │                                       Verifikasi 3 varian + SHA-256
                 └────────────────────────┬────────────────────────┘
                                          ▼
                                 Firestore Metadata Index
                            (HTTPS URL / storagePath tanpa Base64 ganda)
                                          │
                             Realtime WS `media:event` + bounded
                             Firestore `onSnapshot` (metadata saja)
                                          │
                          ┌───────────────┼───────────────┐
                          ▼               ▼               ▼
                        OWNER           ADMIN          TEKNISI
```

Google Drive tetap dipertahankan sebagai backup tambahan (mirror opsional) tanpa menghalangi alur utama antar perangkat.

## 2. Prioritas Resolusi Gambar (`SmartMediaImage`)

1. Cache lokal IndexedDB (`photoId:variant`).
2. Firebase Storage via `storagePath` kanonikal (`workshops/{workshopId}/photos/{photoId}/{variant}.webp`).
3. Endpoint server autentik (`/api/media/:photoId/{thumbnail,medium,original}`) yang otomatis self-heal dari `media_blobs` SQLite bila disk container restart.
4. Fallback tautan Google Drive (`thumbnail?id=...` dan `lh3.googleusercontent.com/d/...`).
5. Pemulihan legacy Firestore (`fetchPhotoDataUrlFromFirestore`) dengan validasi shard lengkap dan ketat.

## 3. Keamanan (`storage.rules`)

File `/storage.rules` menerapkan:
- Hanya pengguna terautentikasi dengan `email_verified == true`.
- Hanya staf workshop yang terdaftar di `staffAccess` atau email Owner (`shoesre7@gmail.com`).
- Validasi path `workshops/{workshopId}/photos/{photoId}/{thumbnail|medium|original}.{webp|jpg|jpeg|png}`.
- Validasi MIME (`image/webp|jpeg|jpg|png`) dan batas ukuran (`thumbnail <= 250KB`, `medium <= 2MB`, `original <= 15MB`).
- Default deny untuk seluruh path lain.

## 4. Deploy `storage.rules` & Aktivasi Firebase Storage

1. Buka Firebase Console project `serene-academy-zdrm3` → **Storage** → klik **Get started** jika bucket `serene-academy-zdrm3.firebasestorage.app` belum diaktifkan.
2. Deploy rules menggunakan Firebase CLI:
   ```bash
   firebase deploy --only storage
   ```
   (Atau salin isi `/storage.rules` ke tab **Storage → Rules** di Firebase Console lalu klik **Publish**.)
3. Pastikan CORS bucket mengizinkan origin `https://reshoesbanjarbaru.ai.studio` bila menggunakan `fetch()` langsung pada download URL.

## 5. Rollback Plan

- Seluruh perubahan database bersifat **aditif (non-destruktif)** — kolom baru ditambahkan lewat `ALTER TABLE` yang aman, `photoId` dan tabel `workPhotos`/`orderPhotos` lama tidak dihapus.
- Jika Firebase Storage belum aktif atau menolak akses, sistem otomatis menandai cooldown sementara dan memakai **Server Durable (`media_blobs`)** sebagai penyimpanan utama tanpa menghentikan operasional workshop.
- Jika diperlukan rollback, kembalikan versi aplikasi sebelumnya tanpa menghapus tabel `media_assets` atau `media_blobs`.

## 6. Panduan Pengujian Android & Web

1. **Android → Web**: Ambil foto sepatu lewat APK (Teknisi), pastikan status berpindah `WAITING_UPLOAD → UPLOADING → SERVER_RECEIVED → STORAGE_VERIFIED → METADATA_COMMITTED → COMPLETED`. Buka order yang sama di Web Owner/Admin → foto tampil otomatis.
2. **Web → Android**: Unggah foto order lewat Web Admin → buka antrean di APK → foto tampil di thumbnail dan modal detail.
3. **Offline Recovery**: Aktifkan mode pesawat, ambil foto, tutup aplikasi, nyalakan kembali internet & buka APK → `onResume()` memicu event `reshoes:app-resume` dan antrean otomatis diunggah.
4. **Control Center (Owner/Admin)**: Buka menu Owner → Monitoring Sinkronisasi → **Media Synchronization Control Center** → uji tombol **Verifikasi Media**, **Perbaiki Metadata**, **Deteksi Orphan & Broken Ref**, dan **Laporan Migrasi Media**.

## 7. Konfigurasi Eksternal yang Masih Diperlukan

- **Firebase Storage**: Aktifkan bucket `serene-academy-zdrm3.firebasestorage.app` & deploy `/storage.rules`.
- **Supabase Cloud Backup**: Ganti `SUPABASE_SERVICE_ROLE_KEY` di Secrets dari `sb_publishable_*` menjadi secret key (`sb_secret_...` atau legacy `service_role` JWT `eyJ...`).
- **Build Android APK Binary**: Lingkungan container ini tidak memiliki JDK/Gradle/Android SDK. Jalankan `npm run android:prepare` lalu build `.apk` di runner GitHub Actions atau mesin lokal ber-Android SDK.
- **46 Foto Lama (Pre-Repair)**: Byte file fisik lama sudah tidak ada di disk maupun `media_blobs`; Migration Report menandainya secara jujur sebagai `MISSING_SOURCE` agar Owner/Admin dapat mengunggah ulang bila diperlukan.
