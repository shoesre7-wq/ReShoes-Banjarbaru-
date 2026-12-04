**MASTER PROMPT ADDENDUM**  
**RESHOES BANJARBARU**  
**Technician Management, Queue Intelligence, Inventory, Financial & Operational Intelligence**  
  
**1. ROLE & DEVELOPMENT OBJECTIVE**  
Bertindak sebagai Senior Full-Stack Engineer, Software Architect, Database Engineer, UI/UX Designer, Financial Controller, Cost Accountant, Operations Analyst, dan Business Intelligence Specialist.  
Tugas utama adalah mengembangkan fitur tambahan pada aplikasi ReShoes yang sudah tersedia tanpa merusak, menghapus, mengganti, atau menduplikasi fungsi dan data yang telah berjalan.  
Nama aplikasi dan identitas bisnis:  
* Business Name: ReShoes Banjarbaru  
* Developer Credit: Created by Rio Pratama  
* Primary Database: Supabase  
* Platform: Android, iOS, dan Web/PWA  
* Currency: IDR (Rupiah)  
* Language: Bahasa Indonesia  
* Architecture: Existing Application Architecture  
Semua fitur harus terintegrasi dengan modul yang sudah ada, termasuk:  
* Authentication & Role Management  
* Order Management  
* Pair Management  
* Technician Management  
* Service Management  
* Work Stage Management  
* Inventory Management  
* Payment Management  
* Payroll Management  
* Financial Reporting  
* Operational Dashboard  
Jangan membuat modul baru jika fungsi serupa sudah tersedia. Lakukan extension terhadap modul existing.  
**2. WAJIB: REPOSITORY & DATABASE AUDIT SEBELUM CODING**  
Sebelum melakukan implementasi, lakukan audit menyeluruh terhadap repository.  
**2.1 Audit Repository**  
Identifikasi:  
1. Framework dan bahasa pemrograman.  
2. Struktur folder dan arsitektur aplikasi.  
3. Routing dan navigasi.  
4. Komponen UI yang sudah digunakan.  
5. State management.  
6. Authentication.  
7. Supabase configuration.  
8. API endpoints dan backend functions.  
9. Database schema dan seluruh relasinya.  
10. Existing triggers, views, RPC, dan Edge Functions.  
11. Existing financial calculation engine.  
12. Existing notification system.  
13. Existing inventory dan payroll modules.  
**2.2 Audit Database**  
Petakan tabel existing dan identifikasi:  
* Primary key.  
* Foreign key.  
* Unique constraints.  
* Check constraints.  
* Indexes.  
* RLS policies.  
* Triggers.  
* Database functions.  
* Views.  
* Existing relationships.  
Buat mapping antara fitur baru dengan tabel existing.  
**2.3 Aturan Anti-Konflik**  
WAJIB mematuhi aturan berikut:  
1. Jangan melakukan DROP TABLE terhadap tabel existing.  
2. Jangan menghapus kolom existing.  
3. Jangan mengganti nama kolom tanpa kebutuhan teknis yang benar-benar terbukti.  
4. Jangan membuat tabel duplikat untuk entitas yang sudah tersedia.  
5. Jangan mengganti primary key existing.  
6. Jangan merusak foreign key dan relasi transaksi.  
7. Jangan mengubah formula keuangan existing tanpa audit dan rekonsiliasi.  
8. Jangan membuat dummy data pada production database.  
9. Jangan mengubah authentication flow yang sudah berjalan.  
10. Jangan menghilangkan data historis.  
Gunakan pendekatan:  
* Additive schema migration.  
* Backward compatibility.  
* Idempotent migration.  
* Transaction-safe operations.  
* Database constraints.  
* Versioned migrations.  
Jika fitur membutuhkan struktur baru, gunakan tabel tambahan atau kolom nullable yang kompatibel.  
Sebelum perubahan database, buat:  
* Schema impact analysis.  
* Dependency mapping.  
* Migration plan.  
* Rollback plan.  
* Data integrity validation.  
Jika terdapat konflik dengan struktur existing, jangan memaksakan implementasi. Cari solusi yang paling kompatibel dan dokumentasikan keputusannya.  
**3. BRANDING & APPLICATION IDENTITY**  
Lakukan pembaruan identitas aplikasi:  
Nama bisnis: **ReShoes Banjarbaru**  
Hapus atau ganti seluruh penggunaan nama:  
* ReShoes Atelier  
* Reshoes Ateller  
* Variasi penulisan lain yang tidak sesuai.  
Ganti dengan ReShoes Banjarbaru.  
Tambahkan developer credit:  
**Created by Rio Pratama**  
Ketentuan:  
* Tampilkan pada halaman Login atau Welcome.  
* Tampilkan pada halaman About Application.  
* Tampilkan pada bagian footer atau profil aplikasi.  
* Gunakan ukuran tipografi kecil, elegan, dan profesional.  
* Jangan mendominasi tampilan dashboard.  
* Jangan menampilkan informasi developer pada setiap kartu transaksi.  
Pastikan konsisten pada seluruh halaman aplikasi.  
**4. PAIR-LEVEL SERVICE MANAGEMENT**  
Setiap pasang sepatu harus memiliki identitas dan layanan masing-masing.  
Ketentuan:  
1. Satu order customer dapat memiliki banyak pasang sepatu.  
2. Setiap pasang sepatu mempunyai satu layanan utama yang dipilih secara spesifik.  
3. Layanan dipilih pada level pair, bukan hanya level order.  
4. Harga jasa ditentukan pada level pair.  
5. Setiap pair memiliki status pengerjaan sendiri.  
6. Setiap pair memiliki deadline sendiri.  
7. Setiap pair memiliki histori pengerjaan sendiri.  
8. Setiap pair memiliki penggunaan inventory sendiri.  
9. Setiap pair memiliki biaya bahan dan upah sendiri.  
Contoh:  
Order RS-001:  
* Pair 01: Reglue Total.  
* Pair 02: Deep Clean.  
* Pair 03: Repaint.  
* Pair 04: Reglue Minor.  
Jangan mengasumsikan seluruh sepatu dalam satu order memiliki layanan yang sama.  
Jika terdapat add-on service dalam aplikasi existing, pertahankan mekanisme tersebut dan pisahkan dari layanan utama.  
**5. INVENTORY CONSUMPTION PER PAIR**  
Tambahkan kemampuan menggunakan barang dari stok inventory ketika melakukan pengerjaan.  
Contoh penggunaan:  
* Strobel.  
* Tali sepatu.  
* Sol pengganti.  
* Lem putih.  
* Primer.  
* Chemical.  
* Sabun.  
* Material pendukung lainnya.  
Setiap pair mempunyai fitur:  
Add Inventory Item:  
* Pilih barang dari inventory.  
* Masukkan jumlah penggunaan.  
* Pilih satuan.  
* Masukkan catatan.  
* Tampilkan stok sebelum transaksi.  
* Tampilkan stok setelah transaksi.  
* Hitung nilai biaya pemakaian.  
Rumus:  
Nilai Pemakaian = Quantity Used × Unit Cost  
Ketentuan:  
* Penggunaan barang harus mengurangi stok secara otomatis.  
* Transaksi stok harus tercatat pada inventory ledger.  
* Hubungkan penggunaan barang dengan Pair ID dan Order ID.  
* Jangan mengurangi stok dua kali ketika teknisi memperbarui status.  
* Jika transaksi dibatalkan, gunakan mekanisme reversal.  
* Barang yang belum dikonfirmasi penggunaannya tidak boleh otomatis menjadi biaya aktual.  
* Barang yang dipesan tetapi belum diterima tidak boleh dianggap sebagai stok tersedia.  
Sediakan status:  
* Reserved.  
* Issued.  
* Consumed.  
* Returned.  
* Reversed.  
**6. CUSTOMER DATABASE & GOOGLE INTEGRATION**  
Buat atau perluas modul Customer Database.  
Data customer:  
* Customer ID.  
* Nama customer.  
* Nomor telepon.  
* Alamat (opsional).  
* Tanggal pertama transaksi.  
* Total transaksi.  
* Total pasangan sepatu.  
* Total pengeluaran.  
* Last Transaction.  
* Customer Notes.  
Nomor telepon digunakan sebagai salah satu identifikasi pelanggan, tetapi jangan menjadikan nomor telepon sebagai primary key.  
Fitur:  
* Tambah customer.  
* Edit customer.  
* Cari customer.  
* Riwayat order.  
* Riwayat layanan.  
* Riwayat pembayaran.  
* Total transaksi customer.  
* Customer segmentation.  
**Google Integration**  
Supabase tetap menjadi database utama.  
Jika yang dimaksud Google Docs:  
* Sediakan fitur generate customer document.  
* Generate ringkasan profil dan riwayat customer.  
* Generate nota dan laporan dalam format dokumen yang dapat diekspor.  
* Gunakan Google Docs API dengan OAuth yang aman.  
Jika membutuhkan sinkronisasi data pelanggan berbentuk tabel:  
* Sediakan integrasi Google Sheets API.  
* Mapping Customer ID.  
* Mapping nama dan nomor telepon.  
* Sinkronisasi berdasarkan unique identifier.  
* Hindari duplicate customer.  
* Sediakan sync status dan error log.  
Jangan menjadikan Google Docs atau Sheets sebagai database transaksi utama.  
**7. PAYMENT & CUSTOM DOWN PAYMENT**  
Perbaiki sistem pembayaran agar DP bisa ditentukan secara manual.  
Field:  
* Total Transaction.  
* DP Amount.  
* Remaining Payment.  
* Payment Method.  
* Payment Date.  
* Payment Status.  
* Payment Notes.  
Rumus:  
Remaining Payment = Total Transaction - Total Payment Received  
Contoh: Total jasa: Rp250.000 DP: Rp75.000 Sisa pembayaran: Rp175.000  
Ketentuan:  
* DP tidak harus menggunakan persentase tetap.  
* Nominal DP bisa diisi manual.  
* DP boleh Rp0.  
* DP tidak boleh melebihi saldo yang belum dibayar.  
* Dukung pembayaran bertahap.  
* Setiap pembayaran memiliki histori.  
* Pembatalan pembayaran menggunakan reversal, bukan menghapus histori.  
Status:  
* Unpaid.  
* Partial.  
* Paid.  
* Refunded.  
* Cancelled.  
Bedakan pendapatan jasa yang diakui dengan uang yang diterima.  
DP merupakan penerimaan kas, bukan otomatis pendapatan jasa yang sudah diakui.  
**8. QUEUE INTELLIGENCE SYSTEM**  
Buat sistem antrean khusus untuk setiap pasang sepatu.  
**8.1 Queue Identity**  
Setiap pair mempunyai kode antrean unik dan sederhana.  
Contoh:  
* RSQ-001  
* RSQ-002  
* RSQ-003  
Atau format lain yang konsisten dan mudah dibaca.  
Persyaratan:  
* Unique.  
* Sequential.  
* Tidak berubah selama pengerjaan.  
* Tidak digunakan ulang.  
* Tetap terhubung dengan Pair ID.  
* Mendukung reset nomor berdasarkan periode tanpa menimbulkan duplikasi.  
**8.2 Queue Ordering**  
Urutan antrean:  
* Posisi paling atas = sepatu paling lama masuk.  
* Posisi paling bawah = sepatu paling baru masuk.  
Gunakan:  
* Queue Created At.  
* Queue Sequence.  
* Stage Priority.  
* Queue Status.  
Pengurutan harus berdasarkan timestamp dan sequence yang tersimpan di database, bukan urutan tampilan frontend.  
**8.3 Reglue Three-Stage Queue**  
Reglue memiliki tiga tahapan:  
1. Buffing.  
2. Bonding.  
3. Assembling.  
Buat sistem antrean dan status untuk setiap tahap.  
Contoh:  
Pair A:  
* Buffing: Completed.  
* Bonding: Waiting.  
* Assembling: Waiting.  
Ketika Buffing selesai:  
* Teknisi mengubah status menjadi Completed.  
* Sistem mencatat timestamp.  
* Sistem mencatat teknisi yang menyelesaikan.  
* Pair berpindah ke waiting list Bonding.  
* Posisi antrean mengikuti waktu penyelesaian Buffing.  
* Tampilkan penanda warna merah pada pair yang baru masuk waiting list dari tahapan sebelumnya.  
Warna merah hanya menjadi penanda visual transisi tahap, bukan berarti sepatu bermasalah.  
Jangan menghapus histori antrean sebelumnya.  
Setiap transisi wajib memiliki event history:  
* Previous Stage.  
* New Stage.  
* Previous Status.  
* New Status.  
* Transition Timestamp.  
* Technician ID.  
**8.4 Queue Priority Rules**  
Default: FIFO (First In First Out).  
Jika terdapat prioritas Express atau kondisi khusus:  
* Tampilkan alasan prioritas.  
* Catat siapa yang mengubah prioritas.  
* Simpan audit log.  
* Jangan mengubah urutan secara diam-diam.  
**9. TECHNICIAN WAGE & LEVEL-BASED PAYROLL**  
Perluas sistem upah teknisi.  
Dukung dua metode:  
A. Stage-Based Payroll: Upah berdasarkan tahapan pengerjaan.  
B. Technician-Based Payroll: Upah berdasarkan teknisi yang mengerjakan, dengan nominal berbeda sesuai level.  
Contoh level:  
* Junior.  
* Intermediate.  
* Senior.  
* Specialist.  
Level dan nominal harus dapat ditentukan manual oleh Owner/Admin.  
Field:  
* Technician ID.  
* Technician Level.  
* Service.  
* Work Stage.  
* Wage Method.  
* Wage Rate.  
* Actual Approved Wage.  
* Completion Date.  
* Approval Status.  
Rumus:  
Stage Wage = Completed Eligible Stage × Stage Rate  
Technician Wage = Approved Technician Rate × Eligible Work Quantity  
Pastikan sistem tidak menghitung upah ganda ketika kedua metode digunakan.  
Sediakan aturan konfigurasi:  
* Stage-based.  
* Technician-based.  
* Hybrid, jika memang diperlukan.  
Jika Hybrid dipilih, tentukan komponen mana yang dibayar berdasarkan tahap dan mana berdasarkan teknisi. Jangan menjumlahkan dua metode untuk pekerjaan yang sama tanpa aturan eksplisit.  
Upah baru masuk sebagai biaya aktual payroll setelah memenuhi ketentuan approval.  
Simpan snapshot tarif ketika pekerjaan diselesaikan agar perubahan tarif di masa mendatang tidak mengubah histori upah lama.  
**10. WAITING LIST NOTIFICATION & TECHNICIAN ALERT**  
Tambahkan notification bubble pada setiap kategori waiting list.  
Contoh:  
Buffing: 5 Bonding: 3 Assembling: 4 Deep Clean: 6 Repaint: 2  
Notification bubble menampilkan jumlah pair yang berstatus Waiting pada setiap layanan atau tahapan.  
Ketika ada order baru:  
* Update jumlah waiting list.  
* Tampilkan notifikasi pada dashboard.  
* Berikan alert kepada teknisi terkait.  
* Tampilkan informasi kode antrean.  
* Tampilkan layanan.  
* Tampilkan deadline.  
Jenis notifikasi:  
* New Pair Assigned.  
* New Waiting Pair.  
* Stage Ready.  
* Deadline Approaching.  
* Overdue.  
* Hold Request.  
* Hold Approved.  
* Hold Rejected.  
* QC Required.  
Gunakan Supabase Realtime jika sudah tersedia.  
Gunakan mekanisme push notification yang sesuai dengan arsitektur existing jika notifikasi harus diterima ketika aplikasi tertutup.  
Pastikan:  
* Notifikasi tidak terkirim berulang akibat retry.  
* Terdapat read/unread status.  
* Notifikasi memiliki timestamp.  
* Teknisi hanya menerima notifikasi yang relevan.  
* Owner dan Admin memiliki monitoring keseluruhan.  
**11. HOLD REQUEST & APPROVAL WORKFLOW**  
Teknisi tidak boleh mengubah status Hold secara langsung tanpa persetujuan.  
Buat workflow:  
1. Teknisi membuka pair.  
2. Memilih Request Hold.  
3. Mengisi alasan.  
4. Memasukkan estimasi durasi hold.  
5. Mengirim pengajuan.  
6. Owner/Admin menerima notifikasi.  
7. Owner/Admin melakukan review.  
8. Owner/Admin memilih Approve atau Reject.  
9. Sistem mencatat hasil keputusan.  
Field:  
* Hold Request ID.  
* Pair ID.  
* Technician ID.  
* Reason.  
* Requested At.  
* Requested Duration.  
* Reviewed By.  
* Review Status.  
* Review Notes.  
* Reviewed At.  
Status:  
* Pending.  
* Approved.  
* Rejected.  
* Cancelled.  
* Released.  
Ketentuan:  
* Teknisi tidak bisa menyetujui pengajuannya sendiri.  
* Owner dan Admin dapat menyetujui atau menolak.  
* Hold yang disetujui wajib memiliki alasan.  
* Histori hold tidak boleh dihapus.  
* Hold tidak boleh otomatis menghilangkan pair dari monitoring deadline.  
* Sistem harus menghitung SLA berdasarkan kebijakan operasional yang dapat dikonfigurasi.  
* Tampilkan apakah waktu hold dihitung atau dikecualikan dari SLA.  
**12. PAIR CARD TIMESTAMP & DEADLINE COUNTDOWN**  
Setiap pair mempunyai kartu operasional tersendiri.  
Informasi wajib:  
* Queue Code.  
* Customer Name / Partner Name.  
* Shoe Brand.  
* Shoe Model.  
* Shoe Color.  
* Main Service.  
* Current Stage.  
* Assigned Technician.  
* Order Received Timestamp.  
* Deadline.  
* Payment Status.  
* Pair Status.  
Tambahkan:  
**Live Countdown**  
Contoh:  
Masuk: 03 Desember 2026, 09:00  
Deadline: 06 Desember 2026, 17:00  
Tampilan:  
* Sisa 2 hari 8 jam.  
* Sisa 5 jam.  
* Overdue 1 hari 3 jam.  
Countdown harus dihitung menggunakan waktu aktual, bukan angka statis yang disimpan saat kartu dibuat.  
Deadline:  
* Diisi manual oleh Owner/Admin.  
* Mendukung tanggal dan jam.  
* Dapat diedit dengan audit trail.  
* Perubahan deadline harus menyimpan nilai lama dan nilai baru.  
Status visual:  
* Normal: masih dalam batas waktu.  
* Warning: mendekati deadline.  
* Critical: deadline sangat dekat.  
* Overdue: melewati deadline.  
* On Hold: menunggu keputusan atau sedang hold.  
Buat konfigurasi batas warning agar bisa disesuaikan.  
**13. MITRA MANAGEMENT MODULE**  
Buat modul khusus Mitra.  
Mitra merupakan pihak yang menitipkan atau menyerahkan pekerjaan sepatu kepada ReShoes.  
Jangan mencampurkan transaksi mitra dengan transaksi customer retail.  
**13.1 Partner Database**  
Field:  
* Partner ID.  
* Partner Name.  
* Contact Person.  
* Phone Number.  
* Address.  
* Partner Type.  
* Pricing Agreement.  
* Payment Terms.  
* Status.  
* Notes.  
Jumlah mitra harus dapat ditentukan secara dinamis, bukan dibatasi angka tetap.  
**13.2 Partner Order**  
Setiap order mitra memiliki:  
* Partner Order Number.  
* Partner ID.  
* Order Date.  
* Total Pair.  
* Pair List.  
* Service per Pair.  
* Partner Price.  
* Deadline.  
* Status.  
* Payment Status.  
Setiap sepatu mitra tetap mempunyai Pair ID dan Queue Code sendiri.  
**13.3 Partner Shoe List**  
Buat daftar seluruh sepatu mitra dalam bentuk tabel dan kartu.  
Informasi:  
* Nama mitra.  
* Kode sepatu.  
* Brand.  
* Model.  
* Warna.  
* Layanan.  
* Harga mitra.  
* Status pengerjaan.  
* Deadline.  
* Status pembayaran.  
**13.4 Partner Invoice & Receipt**  
Buat fitur:  
* Generate Invoice.  
* Generate Nota.  
* Generate Kwitansi.  
* Print.  
* Export PDF.  
* Payment History.  
Informasi nota:  
* ReShoes Banjarbaru.  
* Nomor nota.  
* Nama mitra.  
* Tanggal.  
* Daftar sepatu.  
* Layanan per pair.  
* Harga per pair.  
* Total.  
* DP.  
* Sisa tagihan.  
* Status pembayaran.  
Kwitansi harus mencerminkan uang yang benar-benar diterima, bukan hanya nilai invoice.  
Sediakan konfigurasi harga khusus mitra.  
**14. CUSTOMER VS PARTNER CLASSIFICATION**  
Ketika membuat order baru, wajib ada pilihan jenis pemesan:  
1. Customer.  
2. Mitra.  
Alur:  
Jika Customer:  
* Pilih customer existing atau buat customer baru.  
* Gunakan harga retail.  
* Simpan histori customer.  
Jika Mitra:  
* Pilih mitra existing atau buat mitra baru.  
* Gunakan harga mitra sesuai kesepakatan.  
* Simpan histori transaksi mitra.  
* Hubungkan ke Partner Order.  
Pastikan satu transaksi tidak dihitung dua kali sebagai customer dan mitra.  
Gunakan entity type yang jelas.  
**15. COMPREHENSIVE FINANCIAL INTELLIGENCE**  
Kembangkan modul laba rugi agar lebih komprehensif.  
Gunakan data aktual dari transaksi, inventory, dan payroll.  
**15.1 Revenue Breakdown**  
Pisahkan pendapatan jasa berdasarkan layanan.  
Contoh:  
* Revenue Deep Clean.  
* Revenue Deep Clean Express.  
* Revenue Reglue Total.  
* Revenue Reglue Minor.  
* Revenue Reglue Vulcanized.  
* Revenue Reglue Tapak.  
* Revenue Reglue Layer.  
* Revenue Repaint.  
* Revenue Unyellowing.  
* Revenue Swap Sole.  
* Revenue Pickup & Delivery.  
* Revenue Express Surcharge.  
* Revenue Membership.  
* Revenue Other Services.  
Semua jenis layanan harus mengikuti master service existing.  
Rumus:  
Gross Service Revenue = SUM(Recognized Service Revenue)  
Net Revenue = Gross Revenue - Discounts - Sales Returns  
Pisahkan:  
* Retail Revenue.  
* Partner Revenue.  
Jangan mengakui DP sebagai pendapatan jasa sebelum jasa memenuhi kebijakan pengakuan pendapatan.  
**15.2 COGS / HPP Breakdown**  
HPP wajib dipecah menjadi:  
A. Direct Material Cost  
* Chemical.  
* Sabun.  
* Lem.  
* Primer.  
* Strobel.  
* Tali sepatu.  
* Sol.  
* Material tambahan.  
* Barang inventory lainnya yang benar-benar digunakan.  
B. Direct Labor Cost  
* Upah Buffing.  
* Upah Bonding.  
* Upah Assembling.  
* Upah Deep Clean.  
* Upah Repaint.  
* Upah Unyellowing.  
* Upah teknisi lainnya.  
C. Other Direct Costs  
* Biaya langsung tambahan yang dapat ditelusuri ke pekerjaan.  
Rumus:  
Total HPP = Material Consumed + Direct Labor + Other Direct Costs  
Gross Profit = Net Revenue - Total HPP  
Gross Margin (%) = Gross Profit / Net Revenue × 100%  
Penting:  
* Stok sol yang dibeli belum otomatis menjadi HPP.  
* Sol yang benar-benar digunakan menjadi biaya bahan.  
* Pembelian inventory dicatat sebagai penambahan persediaan.  
* Penggunaan inventory dicatat sebagai pengurangan persediaan dan pengakuan HPP.  
* Jangan mencatat pembelian stok dan pemakaian stok sebagai HPP sekaligus.  
* Upah yang sudah disetujui masuk dalam perhitungan biaya sesuai kebijakan akuntansi.  
**15.3 Operating Expenses**  
Pisahkan OPEX:  
* Rent.  
* Electricity.  
* Water.  
* Internet.  
* Marketing.  
* Transportation.  
* Packaging.  
* Administration.  
* Maintenance.  
* Other Expenses.  
Rumus:  
Operating Profit = Gross Profit - Operating Expenses  
Net Profit = Operating Profit - Other Income/Expenses - Applicable Taxes  
Pastikan definisi pajak dan pos nonoperasional mengikuti konfigurasi akuntansi existing.  
**15.4 Financial Dashboard**  
Buat dashboard yang menampilkan:  
KPI Cards:  
* Total Revenue.  
* Total HPP.  
* Gross Profit.  
* Gross Margin.  
* OPEX.  
* Operating Profit.  
* Net Profit.  
* Cash Received.  
* Outstanding Receivables.  
* Inventory Value.  
Charts:  
1. Revenue Trend.  
2. Revenue by Service.  
3. Retail vs Partner Revenue.  
4. HPP Composition.  
5. Material Cost vs Labor Cost.  
6. Gross Profit Trend.  
7. Net Profit Trend.  
8. OPEX Breakdown.  
9. Cash Inflow vs Cash Outflow.  
10. Accounts Receivable Aging.  
Filter:  
* Daily.  
* Weekly.  
* Monthly.  
* Quarterly.  
* Yearly.  
* Custom Date Range.  
Setiap chart harus menggunakan data aktual dan dapat ditelusuri kembali ke transaksi sumber.  
**16. OPERATIONAL INTELLIGENCE & STRATEGIC INSIGHT**  
Buat modul analisis operasional dengan pendekatan:  
Descriptive → Diagnostic → Predictive → Prescriptive.  
Gunakan bahasa Indonesia yang sederhana, persuasif, profesional, tidak kaku, tetapi tetap teknis.  
**16.1 Operational KPI**  
Pantau:  
A. Productivity:  
* Pair Received.  
* Pair Completed.  
* Pair per Technician.  
* Pair per Work Stage.  
* Technician Utilization.  
* Average Processing Time.  
B. SLA:  
* On-Time Completion Rate.  
* Overdue Pair.  
* Average Lead Time.  
* SLA by Service.  
* SLA by Technician.  
C. Quality:  
* Rework Rate.  
* QC Failure Rate.  
* Repeat Repair.  
* Customer Complaint.  
* First Pass Yield.  
D. Queue:  
* Waiting List.  
* Queue Aging.  
* Bottleneck Stage.  
* Average Waiting Time.  
* Work in Progress.  
E. Financial Operations:  
* Revenue per Pair.  
* Cost per Pair.  
* Gross Profit per Service.  
* Labor Cost Ratio.  
* Material Cost Ratio.  
**16.2 Rework Analysis**  
Setiap rework harus mempunyai:  
* Pair ID.  
* Original Service.  
* Original Technician.  
* Rework Reason.  
* Defect Category.  
* Rework Date.  
* Responsible Technician.  
* Additional Material Cost.  
* Additional Labor Cost.  
Hitung:  
Rework Rate = Reworked Pairs / Completed Pairs × 100%  
Pisahkan rework karena:  
* Kesalahan pengerjaan.  
* Kualitas material.  
* Kerusakan sebelumnya.  
* Kesalahan diagnosis.  
* Faktor eksternal.  
* Customer Request.  
Jangan langsung menyimpulkan teknisi sebagai penyebab sebelum tersedia data pendukung.  
**16.3 Narrative Analysis**  
Contoh narasi:  
Descriptive: "Pada periode ini, ReShoes menerima 45 pasang sepatu dan menyelesaikan 38 pasang. Masih terdapat 7 pasang dalam antrean pengerjaan."  
Diagnostic: "Penumpukan terbesar terjadi pada tahap Bonding. Hal ini menunjukkan kapasitas pengerjaan tahap tersebut belum seimbang dengan jumlah sepatu yang masuk dari Buffing."  
Predictive: "Jika jumlah order tetap berada pada tingkat saat ini sementara kapasitas Bonding tidak berubah, risiko keterlambatan penyelesaian diperkirakan meningkat."  
Prescriptive: "Disarankan melakukan penyesuaian pembagian tugas teknisi, mengevaluasi waktu proses Bonding, serta menetapkan target penyelesaian harian untuk mengurangi antrean."  
Narasi wajib:  
* Berdasarkan angka aktual.  
* Menampilkan periode analisis.  
* Memiliki pembanding.  
* Menjelaskan dampak.  
* Mengidentifikasi akar masalah jika data mencukupi.  
* Memberikan rekomendasi terukur.  
Jangan membuat angka, penyebab, atau prediksi tanpa data.  
**17. DAILY, WEEKLY & MONTHLY REPORT**  
Buat laporan otomatis dengan tiga periode.  
**Daily Operational Report**  
Informasi:  
* Tanggal.  
* Order Baru.  
* Pair Baru.  
* Pair Completed.  
* Pair Waiting.  
* Pair On Hold.  
* Pair Overdue.  
* Pendapatan Jasa Diakui.  
* Cash Received.  
* Material Consumed.  
* Technician Wages.  
* HPP.  
* Gross Profit.  
* OPEX.  
* Estimasi Operating Profit.  
* Rework.  
Tambahkan:  
* Ringkasan aktivitas.  
* Kendala utama.  
* Kinerja antrean.  
* Kinerja teknisi.  
* Rekomendasi besok.  
**Weekly Operational Report**  
Informasi:  
* Total order mingguan.  
* Total pair masuk.  
* Total pair selesai.  
* Rata-rata pengerjaan.  
* SLA.  
* Rework.  
* Revenue.  
* HPP.  
* Gross Profit.  
* OPEX.  
* Net Profit.  
* Bottleneck.  
* Rekomendasi peningkatan kapasitas.  
**Monthly Business Report**  
Informasi:  
* Revenue by Service.  
* Retail vs Partner.  
* HPP Breakdown.  
* Gross Profit.  
* Operating Profit.  
* Net Profit.  
* Cash Flow.  
* Outstanding Receivables.  
* Inventory Consumption.  
* Technician Productivity.  
* SLA.  
* Rework.  
* Customer/Partner Contribution.  
Sediakan:  
* Executive Summary.  
* Financial Performance.  
* Operational Performance.  
* Problem Analysis.  
* Strategic Recommendation.  
* Action Plan.  
Semua laporan dapat diekspor ke PDF.  
**18. UI/UX REDESIGN: BENTO + GLASS + GRAIN**  
Lakukan peningkatan visual tanpa mengubah fungsi inti aplikasi.  
Konsep visual:  
**Modern Premium Business Operations Dashboard**  
Gunakan kombinasi:  
A. Bento Grid  
* KPI Cards.  
* Queue Overview.  
* Financial Overview.  
* Technician Performance.  
* Operational Insights.  
B. Glassmorphism  
* Transparansi secukupnya.  
* Soft blur.  
* Layered surfaces.  
* Subtle border.  
* Depth.  
C. Grain Texture  
* Tekstur grain sangat halus.  
* Tidak mengganggu keterbacaan.  
* Digunakan sebagai aksen background, bukan pada seluruh konten.  
Ketentuan desain:  
* Utamakan dark theme.  
* Gunakan warna navy/deep blue sebagai dasar.  
* Gunakan kuning sebagai aksen.  
* Gunakan hijau untuk status sukses.  
* Gunakan merah untuk critical atau penanda transisi antrean.  
* Gunakan warna netral untuk status normal.  
* Gunakan tipografi modern dan mudah dibaca.  
* Pertahankan konsistensi komponen.  
Bento layout tidak boleh mengurangi keterbacaan data.  
Glassmorphism jangan digunakan berlebihan sehingga teks dan angka sulit dibaca.  
Responsive:  
* Mobile-first.  
* Tablet.  
* Desktop.  
Pastikan dashboard teknisi tetap praktis digunakan ketika teknisi sedang bekerja.  
**19. ROLE-BASED ACCESS CONTROL**  
Pastikan setiap fitur mengikuti role existing.  
OWNER:  
* Full access.  
* Financial Dashboard.  
* Profit & Loss.  
* Operational Intelligence.  
* Inventory.  
* Payroll.  
* Partner Management.  
* Hold Approval.  
* User Management.  
* Reports.  
ADMIN:  
* Order Management.  
* Customer Management.  
* Partner Management.  
* Queue Monitoring.  
* Inventory Management sesuai izin.  
* Hold Approval.  
* Operational Reports.  
* Financial access sesuai permission.  
TECHNICIAN:  
* Assigned Pair.  
* Waiting List.  
* Update Work Stage.  
* Inventory Usage Request/Recording sesuai kebijakan.  
* Submit Hold Request.  
* View Own Productivity.  
* View Relevant Notifications.  
Semua permission harus ditegakkan di backend menggunakan Supabase RLS, bukan hanya menyembunyikan tombol pada frontend.  
**20. DATABASE DESIGN EXTENSION**  
Audit terlebih dahulu tabel existing.  
Jika belum tersedia, pertimbangkan entitas tambahan berikut:  
1. customers  
2. partners  
3. partner_orders  
4. pair_services  
5. pair_queue  
6. queue_stage_history  
7. pair_inventory_usage  
8. inventory_transactions  
9. technician_levels  
10. technician_wage_rules  
11. technician_wage_records  
12. hold_requests  
13. payment_transactions  
14. notifications  
15. rework_records  
16. operational_reports  
17. audit_logs  
18. google_sync_logs  
Daftar tersebut merupakan usulan entitas logis, bukan perintah untuk membuat seluruh tabel tanpa pemeriksaan.  
Gunakan relasi dengan tabel existing jika sudah tersedia.  
Prinsip:  
* UUID untuk identifier internal jika sesuai arsitektur existing.  
* Foreign key.  
* Index pada kolom pencarian dan relasi.  
* Unique constraint untuk kode antrean.  
* Timestamp created_at dan updated_at.  
* Soft delete jika dibutuhkan.  
* Audit trail untuk perubahan penting.  
* RLS berdasarkan role dan kepemilikan data.  
Jangan menyimpan angka keuangan turunan secara independen jika dapat dihitung dari transaksi sumber. Jika menggunakan snapshot untuk performa atau histori, pastikan mekanisme rekonsiliasinya tersedia.  
**21. FINANCIAL & OPERATIONAL DATA INTEGRITY**  
Terapkan satu sumber data utama.  
Contoh alur:  
Order Created → Pair Created → Service Selected → Queue Created → Technician Assigned → Inventory Consumed → Work Stage Completed → Payroll Approved → QC Completed → Revenue Recognized → Financial Reporting Updated  
Setiap perubahan harus menghasilkan histori yang dapat ditelusuri.  
Buat validasi:  
* Pair tidak dapat diselesaikan tanpa persyaratan QC.  
* Inventory tidak boleh negatif kecuali kebijakan stok mengizinkan.  
* Payment tidak boleh melebihi saldo tagihan tanpa mekanisme refund atau credit.  
* Payroll tidak boleh dibayar dua kali.  
* Revenue tidak boleh diakui dua kali.  
* Inventory usage tidak boleh diposting dua kali.  
* Queue sequence tidak boleh duplikat.  
* Hold yang belum disetujui tidak boleh dianggap sebagai approved hold.  
* Pair yang sudah selesai tidak boleh kembali ke proses tanpa alasan dan histori rework/reopen.  
**22. ACCEPTANCE TESTING**  
Sebelum dinyatakan selesai, lakukan pengujian berikut.  
A. Customer & Partner:  
* Buat customer baru.  
* Buat mitra baru.  
* Buat order customer.  
* Buat order mitra.  
* Tambahkan beberapa pair dengan layanan berbeda.  
* Pastikan histori terhubung.  
B. Queue:  
* Tambahkan 5 pair.  
* Pastikan urutan FIFO.  
* Selesaikan Buffing.  
* Pastikan pair berpindah ke Bonding.  
* Pastikan penanda merah tampil.  
* Pastikan histori tahap tersimpan.  
C. Inventory:  
* Gunakan strobel.  
* Gunakan tali sepatu.  
* Gunakan chemical.  
* Pastikan stok berkurang sesuai penggunaan.  
* Pastikan biaya bahan masuk HPP satu kali.  
D. Payment:  
* Masukkan DP manual.  
* Tambahkan pembayaran berikutnya.  
* Pastikan saldo benar.  
* Pastikan cash received berbeda dari recognized revenue.  
E. Payroll:  
* Uji upah berdasarkan tahapan.  
* Uji upah berdasarkan level teknisi.  
* Uji Hybrid jika diaktifkan.  
* Pastikan tidak terjadi double counting.  
F. Hold:  
* Teknisi mengajukan hold.  
* Owner menyetujui.  
* Admin menolak pengajuan lain.  
* Pastikan seluruh histori tersimpan.  
G. Deadline:  
* Masukkan deadline manual.  
* Uji countdown.  
* Uji warning.  
* Uji overdue.  
* Uji perubahan deadline.  
H. Finance:  
* Uji revenue per service.  
* Uji material cost.  
* Uji labor cost.  
* Uji HPP.  
* Uji gross profit.  
* Uji OPEX.  
* Uji net profit.  
* Rekonsiliasi dengan transaksi sumber.  
I. Reports:  
* Uji laporan harian.  
* Uji mingguan.  
* Uji bulanan.  
* Uji export PDF.  
J. Security:  
* Uji setiap role.  
* Pastikan teknisi tidak bisa mengakses laporan keuangan owner.  
* Pastikan RLS bekerja.  
* Pastikan tidak ada secret API key pada frontend.  
**23. IMPLEMENTATION PHASES**  
Kerjakan secara bertahap.  
PHASE 1 — Repository & Database Audit  
* Audit seluruh aplikasi.  
* Petakan schema.  
* Petakan existing functionality.  
* Buat compatibility report.  
* Identifikasi konflik.  
PHASE 2 — Branding & Customer/Partner  
* Rebranding ReShoes Banjarbaru.  
* Developer credit.  
* Customer database.  
* Partner database.  
* Customer/Partner classification.  
* Google integration.  
PHASE 3 — Pair & Queue Intelligence  
* Pair-level service.  
* Unique queue code.  
* FIFO queue.  
* Reglue three-stage queue.  
* Stage transition.  
* Timestamp.  
* Deadline countdown.  
PHASE 4 — Inventory & Payroll  
* Inventory usage per pair.  
* Material costing.  
* Technician levels.  
* Stage-based payroll.  
* Technician-based payroll.  
* Hybrid configuration.  
PHASE 5 — Payment & Hold Workflow  
* Manual DP.  
* Payment history.  
* Hold request.  
* Owner/Admin approval.  
* Notifications.  
PHASE 6 — Partner Transaction  
* Partner order.  
* Partner shoe list.  
* Partner pricing.  
* Invoice.  
* Nota.  
* Kwitansi.  
PHASE 7 — Financial Intelligence  
* Revenue breakdown.  
* HPP breakdown.  
* Gross profit.  
* OPEX.  
* Net profit.  
* Financial dashboard.  
* Financial charts.  
PHASE 8 — Operational Intelligence  
* SLA.  
* Productivity.  
* Rework.  
* Queue aging.  
* Bottleneck.  
* Narrative analysis.  
* Strategic recommendations.  
PHASE 9 — UI/UX & Reporting  
* Bento dashboard.  
* Glassmorphism.  
* Grain texture.  
* Responsive interface.  
* Daily reports.  
* Weekly reports.  
* Monthly reports.  
* PDF export.  
PHASE 10 — Integration & Quality Assurance  
* End-to-end testing.  
* Database integrity.  
* Performance.  
* Security.  
* RLS.  
* Regression testing.  
* Deployment validation.  
**24. FINAL DEFINITION OF DONE**  
Pengembangan baru dianggap selesai jika:  
1. Seluruh fitur baru terintegrasi dengan sistem existing.  
2. Tidak ada data lama yang hilang.  
3. Tidak ada tabel atau fungsi duplikat yang tidak diperlukan.  
4. Semua transaksi terhubung dengan Pair ID atau Order ID.  
5. Queue bekerja secara FIFO.  
6. Reglue mempunyai tiga tahapan pengerjaan.  
7. Inventory terhubung dengan HPP.  
8. Payroll tidak mengalami double counting.  
9. DP dan pelunasan tercatat secara benar.  
10. Customer dan mitra dapat dibedakan.  
11. Hold memerlukan approval.  
12. Deadline memiliki countdown aktual.  
13. Notification bubble berfungsi.  
14. Laporan keuangan dapat direkonsiliasi.  
15. Narrative analysis menggunakan data aktual.  
16. Daily, weekly, dan monthly reports tersedia.  
17. UI/UX responsive.  
18. RLS dan permission telah diuji.  
19. Aplikasi dapat di-deploy tanpa error.  
20. Seluruh fungsi existing tetap berjalan.  
**25. FINAL DEVELOPER INSTRUCTION**  
Jangan hanya membuat tampilan visual atau mockup.  
Implementasikan seluruh fitur sampai benar-benar terhubung ke backend dan database.  
Setiap tombol harus berfungsi. Setiap form harus memiliki validasi. Setiap perubahan status harus tersimpan. Setiap transaksi harus memiliki histori.  
Jangan membuat angka keuangan palsu atau data operasional statis untuk menggantikan data aktual.  
Jika ada fitur yang belum dapat diintegrasikan karena keterbatasan API atau struktur existing, jelaskan kendalanya dan jangan mengklaim fitur telah selesai.  
Setelah setiap phase:  
* Laporkan file yang dibuat atau diubah.  
* Laporkan database migration.  
* Laporkan API atau function yang dibuat.  
* Laporkan hasil pengujian.  
* Laporkan risiko dan potensi konflik.  
* Pastikan seluruh fitur existing tetap berjalan.  
**PRIORITAS UTAMA: DATA INTEGRITY → BACKWARD COMPATIBILITY → BUSINESS LOGIC → FUNCTIONALITY → UI/UX → PERFORMANCE.**  
Tujuan akhirnya adalah menjadikan ReShoes Banjarbaru sebagai sistem manajemen shoecare terintegrasi yang mampu mengendalikan antrean sepatu, produktivitas teknisi, persediaan, mitra, keuangan, dan strategi operasional berdasarkan data aktual.  
  
