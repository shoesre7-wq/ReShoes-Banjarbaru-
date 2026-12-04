# MASTER PROMPT — TECHNICIAN PRODUCTION QUEUE & WORKFLOW CONTROL  
**ReShoes Technician App**  
**1. PERAN DAN TUJUAN**  
Bertindak sebagai Senior Software Architect, Full-Stack Engineer, Database Architect, UI/UX Designer, dan Production Workflow Specialist.  
Saya ingin mengembangkan fitur **Technician Production Queue & Workflow Control** pada aplikasi ReShoes Technician App.  
Tujuan utama fitur:  
Membuat sistem antrean produksi sepatu yang terstruktur berdasarkan urutan order masuk, tahapan pekerjaan, penugasan teknisi, dan penyelesaian setiap tahapan.  
Sistem harus memastikan teknisi tidak dapat mendahului order lain yang memiliki prioritas antrean lebih tinggi tanpa otorisasi supervisor.  
Fitur harus terintegrasi dengan sistem aplikasi yang sudah berjalan dan tidak boleh merusak fungsi, database, autentikasi, transaksi, maupun modul yang telah tersedia.  
**2. ATURAN WAJIB SEBELUM CODING**  
Lakukan audit repository terlebih dahulu.  
Identifikasi:  
1. Framework frontend dan backend.  
2. Struktur folder dan komponen aplikasi.  
3. Sistem autentikasi dan role pengguna.  
4. Struktur tabel Supabase/PostgreSQL.  
5. Struktur tabel order dan detail pasangan sepatu.  
6. Sistem penugasan teknisi.  
7. Sistem upah per tahapan pekerjaan.  
8. Sistem QC.  
9. Sistem notifikasi yang sudah tersedia.  
10. Sistem sinkronisasi Android dan Web.  
11. Database relationship dan foreign key.  
12. RLS policies, RPC, Edge Functions, dan Realtime subscriptions.  
ATURAN:  
* Jangan membuat ulang fitur yang sudah tersedia.  
* Gunakan tabel yang sudah ada apabila struktur dan fungsinya sesuai.  
* Jangan menghapus atau mengganti nama kolom existing tanpa kebutuhan yang benar-benar terbukti.  
* Jangan membuat dummy data menjadi transaksi produksi.  
* Jangan mengubah sistem penghitungan payroll.  
* Jangan mengubah struktur order utama tanpa analisis dampak.  
* Jangan mengubah sistem autentikasi.  
* Jangan membuat endpoint API yang bertentangan dengan routing existing.  
* Gunakan migration yang aman dan dapat ditelusuri.  
* Pastikan Android dan Web menggunakan sumber data terpusat yang sama.  
Buat audit report dan implementation plan sebelum melakukan perubahan kode.  
**3. KONSEP SISTEM ANTREAN**  
Gunakan metode FIFO (First In, First Out).  
Setiap pasangan sepatu mempunyai satu nomor Work Order (WO) yang unik.  
Nomor WO menjadi identitas utama untuk menghubungkan:  
* Data pelanggan.  
* Informasi sepatu.  
* Jenis layanan.  
* Antrean produksi.  
* Tahapan pekerjaan.  
* Teknisi/PIC.  
* Foto pekerjaan.  
* Catatan teknisi.  
* QC.  
* Status penyelesaian.  
Setiap pasangan sepatu harus mempunyai antrean dan riwayat tahapan masing-masing.  
Sistem harus memiliki dua jenis pengaturan urutan:  
A. GLOBAL ORDER QUEUE  
Mengatur urutan order masuk berdasarkan waktu order diterima dan dikonfirmasi.  
B. STAGE QUEUE  
Mengatur urutan pengerjaan pada setiap tahapan pekerjaan.  
Penerapan FIFO dilakukan secara independen pada setiap tahapan.  
Contoh:  
Order RS-001:  
* Buffing: Selesai.  
* Bonding: Menunggu giliran.  
* Assembling: Belum dapat dimulai.  
Order RS-002:  
* Buffing: Menunggu giliran.  
* Bonding: Belum dapat dimulai.  
* Assembling: Belum dapat dimulai.  
Order RS-003:  
* Buffing: Menunggu giliran.  
* Bonding: Belum dapat dimulai.  
* Assembling: Belum dapat dimulai.  
RS-002 tidak boleh mengambil giliran Buffing sebelum RS-001 mendapatkan giliran sesuai aturan antrean.  
Setelah RS-001 menyelesaikan Buffing, sistem dapat memberikan giliran Buffing kepada RS-002, sedangkan RS-001 dapat melanjutkan ke antrean Bonding.  
Dengan demikian, produksi dapat berjalan paralel antar tahapan tanpa melanggar FIFO pada masing-masing tahapan.  
**4. WORKFLOW BERDASARKAN JENIS LAYANAN**  
Jangan menerapkan satu workflow untuk seluruh layanan.  
Gunakan workflow yang sesuai dengan jenis layanan dan konfigurasi proses existing.  
Contoh workflow:  
REGLUE:  
1. Buffing.  
2. Bonding.  
3. Assembling.  
4. QC.  
DEEP CLEAN:  
1. Inspection.  
2. Dry Cleaning.  
3. Wet Cleaning.  
4. Finishing.  
5. QC.  
REPAINT:  
1. Inspection.  
2. Preparation.  
3. Repaint.  
4. Finishing.  
5. QC.  
UNYELLOWING:  
1. Inspection.  
2. Preparation.  
3. Treatment.  
4. Finishing.  
5. QC.  
SWAP SOLE:  
1. Inspection.  
2. Disassembly.  
3. Preparation.  
4. Bonding.  
5. Assembling.  
6. QC.  
Daftar tersebut merupakan rancangan awal. Cocokkan dengan workflow dan SOP yang telah digunakan aplikasi.  
Workflow harus dapat dikonfigurasi tanpa mengubah kode utama setiap kali tahapan baru ditambahkan.  
**5. DESAIN QUEUE CARD**  
Buat halaman utama bernama:  
TECHNICIAN PRODUCTION QUEUE  
Tampilkan antrean dalam bentuk card modern, responsif, dan mudah dibaca.  
Setiap card harus memuat:  
A. INFORMASI ORDER  
* Nomor WO.  
* Nomor urut antrean.  
* Nama pelanggan.  
* Nomor telepon sesuai kebijakan privasi existing.  
* Merek sepatu.  
* Warna sepatu.  
* Foto sepatu.  
* Jenis layanan.  
* Tanggal dan waktu order masuk.  
B. INFORMASI ANTREAN  
* Posisi antrean.  
* Tahapan saat ini.  
* Estimasi waktu pengerjaan jika tersedia.  
* Status antrean.  
* Lama waktu menunggu.  
* Indikator giliran saat ini.  
C. INFORMASI TEKNISI  
Tampilkan PIC setiap tahapan:  
* PIC Buffing.  
* PIC Bonding.  
* PIC Assembling.  
* PIC tahapan lainnya sesuai workflow.  
* PIC QC.  
Setiap PIC harus menampilkan nama teknisi, status pekerjaan, dan waktu aktivitas.  
D. PROGRESS TRACKER  
Gunakan progress tracker horizontal atau vertikal.  
Contoh:  
Buffing → Bonding → Assembling → QC  
Gunakan indikator:  
* Abu-abu: Waiting.  
* Biru: Ready.  
* Kuning: In Progress.  
* Hijau: Completed / Approved.  
* Merah: Blocked / Rework.  
Jangan hanya mengandalkan warna. Sertakan label status.  
**6. TOGGLE DAN TOMBOL AKSI TEKNISI**  
Buat mekanisme status berbasis tombol aksi yang terkontrol.  
STATUS 1 — WAITING  
Tampilkan: "Menunggu Giliran"  
Teknisi belum dapat memulai pekerjaan.  
STATUS 2 — READY  
Tampilkan tombol: "AMBIL ANTREAN"  
Ketika diklik:  
* Validasi posisi FIFO.  
* Validasi kelayakan tahapan.  
* Validasi hak akses.  
* Validasi ketersediaan teknisi.  
* Lakukan atomic claim di server.  
* Simpan identitas teknisi dan waktu claim.  
Jika sudah diklaim teknisi lain, tampilkan pemberitahuan bahwa pekerjaan telah diambil.  
STATUS 3 — CLAIMED  
Tampilkan tombol: "MULAI PENGERJAAN"  
Ketika diklik:  
* Simpan waktu mulai.  
* Ubah status menjadi IN_PROGRESS.  
* Catat PIC aktual.  
* Aktifkan timer pengerjaan.  
STATUS 4 — IN_PROGRESS  
Tampilkan tombol: "SELESAI TAHAPAN"  
Ketika diklik:  
* Wajib mengisi hasil pekerjaan.  
* Wajib mengisi catatan jika ada.  
* Lampirkan foto sesuai ketentuan SOP.  
* Simpan waktu selesai.  
* Kirim hasil tahapan untuk validasi berikutnya.  
STATUS 5 — SUBMITTED  
Tampilkan: "Menunggu Persetujuan"  
Jika tahapan memerlukan QC atau approval, jangan langsung dianggap selesai.  
STATUS 6 — APPROVED  
Tampilkan: "TAHAPAN SELESAI"  
Buka kesempatan tahapan berikutnya untuk mendapatkan giliran sesuai aturan antreannya.  
STATUS 7 — REWORK  
Tampilkan: "PERLU PERBAIKAN"  
Kembalikan pekerjaan ke tahapan yang ditentukan supervisor/QC.  
Semua perubahan status harus divalidasi oleh backend, bukan hanya frontend.  
Jangan izinkan teknisi mengubah status melalui manipulasi browser atau request API langsung.  
**7. ATURAN ANTI MENDAHULUI ANTREAN**  
Ini merupakan aturan inti sistem.  
Buat mekanisme queue locking.  
Ketentuan:  
1. Order dengan urutan lebih awal memiliki prioritas lebih tinggi.  
2. Teknisi hanya dapat mengambil pekerjaan yang berstatus READY dan sudah mendapatkan giliran.  
3. Teknisi tidak dapat mengambil order berikutnya apabila terdapat order sebelumnya yang masih berhak mendapatkan giliran pada stage queue yang sama.  
4. Order yang belum menyelesaikan tahapan sebelumnya tidak boleh masuk ke tahap berikutnya.  
5. Sistem harus mencegah dua teknisi mengklaim satu pekerjaan secara bersamaan.  
6. Sistem harus mencegah double-click menyebabkan transaksi ganda.  
7. Sistem harus mencegah perubahan posisi antrean secara manual oleh teknisi.  
8. Supervisor dapat melakukan override dengan otorisasi khusus.  
9. Setiap override wajib mencatat alasan.  
10. Sistem harus menyimpan histori perubahan urutan antrean.  
PENTING:  
FIFO berlaku berdasarkan urutan eligible pada masing-masing stage queue.  
Order yang sedang aktif dikerjakan tidak boleh direbut teknisi lain.  
Order HOLD, CANCELLED, atau BLOCKED harus ditangani melalui aturan pengecualian yang jelas dan tidak boleh menyebabkan seluruh antrean terkunci.  
Apabila order sebelumnya tertahan karena material, kerusakan, atau masalah teknis, supervisor dapat melakukan keputusan untuk mempertahankan atau melewati sementara antrean dengan alasan yang tercatat.  
**8. NOTIFICATION SYSTEM**  
Buat sistem notifikasi otomatis menggunakan Supabase Realtime dan mekanisme notifikasi yang kompatibel dengan arsitektur aplikasi existing.  
Jenis notifikasi:  
A. ORDER BARU "Order baru masuk antrean produksi."  
B. GILIRAN TEKNISI "Order berikutnya sudah tersedia untuk Anda."  
C. TAHAPAN SELESAI "Order telah menyelesaikan tahapan sebelumnya."  
D. PENGINGAT "Anda masih memiliki pekerjaan yang belum dimulai."  
E. KETERLAMBATAN "Order melewati batas estimasi waktu pengerjaan."  
F. REWORK "Order membutuhkan pengerjaan ulang."  
G. HOLD "Order ditahan karena membutuhkan pemeriksaan."  
H. QC APPROVED "Order berhasil melewati pemeriksaan QC."  
Setiap notifikasi memiliki:  
* Notification ID.  
* User ID penerima.  
* Nomor WO.  
* Jenis notifikasi.  
* Judul.  
* Isi.  
* Waktu pengiriman.  
* Status read/unread.  
* Deep link menuju card order terkait.  
Buat notifikasi in-app sebagai fitur dasar.  
Push notification Android/Web dapat menggunakan layanan yang sesuai dengan arsitektur existing. Jangan mengklaim push notification berfungsi apabila integrasi perangkat belum tersedia.  
Hindari notifikasi duplikat dengan idempotency key.  
**9. DASHBOARD OWNER / SUPERVISOR**  
Buat halaman Production Control Center.  
Tampilkan ringkasan:  
* Total order masuk.  
* Total antrean aktif.  
* Total order waiting.  
* Total order in progress.  
* Total order completed.  
* Total order blocked.  
* Total order rework.  
* Total order overdue.  
Buat tampilan antrean berdasarkan tahapan:  
TAB BUFFING: Daftar sepatu yang sedang menunggu dan sedang dikerjakan di Buffing.  
TAB BONDING: Daftar sepatu yang sedang menunggu dan sedang dikerjakan di Bonding.  
TAB ASSEMBLING: Daftar sepatu yang sedang menunggu dan sedang dikerjakan di Assembling.  
TAB QC: Daftar sepatu yang menunggu pemeriksaan.  
TAB ALL ORDERS: Seluruh order dengan progress setiap tahapan.  
Setiap tab harus dapat difilter berdasarkan:  
* Tanggal.  
* Jenis layanan.  
* Teknisi.  
* Status.  
* Nomor WO.  
**10. FITUR MONITORING TEKNISI**  
Owner dapat melihat:  
1. Nama teknisi.  
2. Tahapan yang menjadi tanggung jawabnya.  
3. Jumlah pekerjaan selesai.  
4. Jumlah pekerjaan aktif.  
5. Jumlah pekerjaan tertunda.  
6. Waktu rata-rata pengerjaan.  
7. Jumlah rework.  
8. Histori aktivitas.  
Tetap pertahankan mekanisme upah per tahapan yang telah digunakan aplikasi.  
Sistem harus memastikan satu pekerjaan hanya menghasilkan satu pencatatan upah yang valid sesuai aturan payroll existing.  
**11. SUPERVISOR QUEUE MANAGEMENT**  
Supervisor memiliki hak khusus untuk:  
* Mengubah urutan antrean.  
* Menahan order.  
* Membuka kembali order.  
* Mengalihkan PIC.  
* Melakukan override FIFO.  
* Mengembalikan pekerjaan untuk rework.  
* Menyetujui pekerjaan.  
* Melihat histori seluruh aktivitas.  
Setiap tindakan harus menghasilkan audit log:  
* User ID.  
* Nama pengguna.  
* Nomor WO.  
* Tahapan.  
* Status sebelum perubahan.  
* Status sesudah perubahan.  
* Alasan perubahan.  
* Timestamp.  
Teknisi biasa tidak boleh memiliki akses supervisor.  
**12. DATABASE DAN BACKEND**  
Gunakan Supabase/PostgreSQL sebagai sumber data utama.  
Audit terlebih dahulu tabel existing.  
Jika belum tersedia, pertimbangkan struktur berikut dengan menyesuaikannya terhadap database yang sudah ada:  
A. production_queues  
* id  
* queue_date  
* service_type  
* stage_id  
* queue_number  
* work_order_id  
* queue_status  
* created_at  
* updated_at  
B. production_stage_tasks  
* id  
* work_order_id  
* stage_id  
* stage_sequence  
* assigned_technician_id  
* task_status  
* claimed_at  
* started_at  
* completed_at  
* approved_at  
* notes  
* created_at  
* updated_at  
C. production_stage_history  
* id  
* work_order_id  
* stage_id  
* technician_id  
* previous_status  
* new_status  
* notes  
* event_timestamp  
D. production_queue_overrides  
* id  
* work_order_id  
* stage_id  
* old_queue_number  
* new_queue_number  
* supervisor_id  
* reason  
* created_at  
E. notifications  
* id  
* user_id  
* work_order_id  
* notification_type  
* title  
* message  
* is_read  
* idempotency_key  
* created_at  
F. production_audit_logs  
* id  
* actor_id  
* action  
* entity_type  
* entity_id  
* old_value  
* new_value  
* reason  
* created_at  
Struktur di atas adalah usulan, bukan instruksi untuk membuat semua tabel tanpa audit.  
Gunakan foreign key, index, constraint, dan unique constraint yang sesuai.  
Implementasikan fungsi transaksi di sisi database untuk:  
* Claim antrean.  
* Mulai pekerjaan.  
* Menyelesaikan tahapan.  
* Approval.  
* Rework.  
* Override antrean.  
Gunakan PostgreSQL transaction dan row locking atau mekanisme concurrency control yang tepat.  
Jangan mengandalkan pengecekan FIFO di frontend.  
Gunakan RLS untuk membatasi akses data berdasarkan role dan identitas pengguna.  
**13. REALTIME DAN SINKRONISASI**  
Ketika satu teknisi menyelesaikan pekerjaan:  
1. Database diperbarui.  
2. Status antrean diperbarui.  
3. Teknisi tahap berikutnya menerima notifikasi.  
4. Card terkait diperbarui.  
5. Dashboard owner diperbarui.  
6. Android dan Web menerima perubahan yang sama.  
Pastikan tidak terjadi:  
* Duplicate subscription.  
* Duplicate notification.  
* Race condition.  
* Data stale.  
* Double claim.  
* Double completion.  
**14. UI/UX DESIGN**  
Gunakan desain modern, profesional, dan konsisten dengan identitas ReShoes Technician App.  
Gunakan:  
* Dark theme sebagai tema utama apabila sudah menjadi standar aplikasi.  
* Card-based production queue.  
* Typography yang mudah dibaca.  
* Status badge.  
* Progress tracker.  
* Micro-interaction.  
* Loading state.  
* Empty state.  
* Error state.  
* Confirmation dialog.  
* Toast notification.  
Prioritaskan tampilan mobile Android untuk teknisi karena digunakan dalam aktivitas produksi.  
Buat tampilan desktop/Web yang lebih luas untuk supervisor dan owner.  
Jangan membuat tampilan terlalu padat.  
Tombol aksi utama harus mudah dijangkau dan tidak mudah salah ditekan.  
**15. OFFLINE DAN INTERNET TERPUTUS**  
Pertahankan konsep hybrid offline-online.  
Jika internet terputus:  
* Tampilkan status koneksi.  
* Simpan perubahan lokal sebagai pending jika operasi tersebut aman untuk ditunda.  
* Jangan memberikan klaim bahwa antrean sudah berhasil diklaim secara global sebelum server mengonfirmasi.  
* Jangan izinkan transaksi claim offline yang dapat melanggar FIFO.  
* Ketika koneksi kembali, lakukan sinkronisasi dengan idempotency key.  
* Deteksi konflik data.  
* Prioritaskan hasil validasi server.  
Antrean yang ditampilkan secara offline harus diberi label bahwa datanya mungkin belum terbaru.  
**16. ACCEPTANCE CRITERIA / UAT**  
Fitur hanya dinyatakan selesai apabila seluruh skenario berikut berhasil:  
TEST 1: RS-001 masuk pukul 08.00 dan RS-002 pukul 08.15.  
RS-001 harus mendapatkan urutan pertama.  
TEST 2: Teknisi mencoba mengambil RS-002 ketika RS-001 masih eligible dan belum mendapatkan giliran.  
Sistem harus menolak tindakan tersebut.  
TEST 3: RS-001 menyelesaikan Buffing.  
RS-002 boleh mendapatkan giliran Buffing sesuai antrean.  
RS-001 dapat masuk antrean Bonding setelah memenuhi syarat.  
TEST 4: Dua teknisi mengklik tombol claim pada order yang sama secara bersamaan.  
Hanya satu teknisi yang berhasil mendapatkan claim.  
TEST 5: Teknisi mencoba memulai Bonding sebelum Buffing selesai.  
Sistem harus menolak.  
TEST 6: Teknisi menyelesaikan pekerjaan tanpa melengkapi data wajib.  
Sistem harus menolak submission.  
TEST 7: Supervisor melakukan override urutan.  
Sistem menyimpan alasan, identitas supervisor, dan histori perubahan.  
TEST 8: Teknisi menyelesaikan satu tahapan.  
Perubahan harus terlihat pada dashboard dan perangkat pengguna lain.  
TEST 9: Order mengalami REWORK.  
Sistem mengembalikan pekerjaan ke tahapan yang ditentukan dan mencatat riwayatnya.  
TEST 10: Internet terputus ketika teknisi melakukan claim.  
Sistem tidak boleh menampilkan status berhasil sebelum mendapatkan konfirmasi server.  
TEST 11: Pastikan pekerjaan tidak menghasilkan payroll ganda.  
TEST 12: Pastikan workflow Deep Clean, Repaint, Unyellowing, Swap Sole, dan Reglue tidak saling mengganggu.  
**17. IMPLEMENTATION PHASE**  
Kerjakan secara bertahap.  
PHASE 1 — REPOSITORY AUDIT  
* Analisis source code.  
* Analisis database.  
* Identifikasi fitur existing.  
* Buat dependency map.  
* Identifikasi potensi konflik.  
PHASE 2 — DATABASE & QUEUE ENGINE  
* Migration yang diperlukan.  
* FIFO queue engine.  
* Queue locking.  
* Atomic claim.  
* Workflow dependency.  
* Audit log.  
PHASE 3 — TECHNICIAN UI  
* Production Queue.  
* Queue Card.  
* Progress tracker.  
* Tombol claim/start/complete.  
* Catatan dan foto.  
PHASE 4 — NOTIFICATION & REALTIME  
* In-app notifications.  
* Realtime updates.  
* Notification read/unread.  
* Anti-duplicate notification.  
PHASE 5 — OWNER CONTROL CENTER  
* Dashboard monitoring.  
* Monitoring per stage.  
* Monitoring teknisi.  
* Supervisor override.  
PHASE 6 — TESTING & STABILIZATION  
* Unit test.  
* Integration test.  
* Concurrency test.  
* RLS security test.  
* UAT.  
* Regression test.  
* Android/Web synchronization test.  
**18. FINAL DELIVERABLE**  
Setelah implementasi, berikan laporan:  
1. Hasil audit repository.  
2. File yang diubah.  
3. File yang ditambahkan.  
4. Database migration.  
5. Fungsi backend/RPC yang dibuat.  
6. Penjelasan algoritma FIFO.  
7. Penjelasan queue locking.  
8. Penjelasan notifikasi.  
9. Penjelasan integrasi realtime.  
10. Hasil pengujian.  
11. Bug yang ditemukan dan diperbaiki.  
12. Potensi risiko yang masih tersisa.  
13. Cara deployment.  
14. Cara melakukan rollback jika terjadi masalah.  
**19. FINAL INSTRUCTION**  
Prioritaskan integritas data, konsistensi urutan antrean, keamanan transaksi, dan kemudahan penggunaan teknisi.  
Jangan hanya membuat UI yang terlihat berfungsi.  
Pastikan seluruh tombol, antrean, status, notifikasi, dan perubahan data benar-benar terhubung dengan backend.  
Jangan menyatakan implementasi selesai apabila masih menggunakan dummy state, mock data, atau simulasi lokal tanpa integrasi database.  
Lakukan perubahan sekecil mungkin terhadap arsitektur existing, tetapi pastikan fitur baru memiliki fondasi yang kuat, aman, dan siap digunakan dalam operasional ReShoes.  
