# SATRIA Smart Sync Engine — patch 2026-12-02

## Dasar dan ruang lingkup
Patch dibuat dari ZIP hotfix Bank RUP/Sampah, ditambah Fix2 arsip RUP dan patch negosiasi terakhir. Hanya file baru/berubah disertakan. Tidak mengganti kredensial, konfigurasi Supabase, data bisnis, template pengadaan atau alur persetujuan. Pertahankan seluruh migrasi lama yang telah diterapkan.

1. Konflik versi: rebase tiga arah berbasis record. Perubahan pada record berbeda digabung jika aman. Perubahan pada record yang sama ditahan, bukan ditimpa. Versi organisasi/CAS server lama tetap menjadi pengaman transaksi. Retry konflik maksimum empat kali.
2. Autosave: debounce 1,6 detik, batas antrean 5 detik, satu proses kirim, tanpa kirim jika tidak berubah; retry sementara terbatas dengan backoff. Antrean lokal disimpan terpisah dari cache mode lokal.
3. Realtime: notifikasi versi digabung; pemeriksaan versi single-flight dan minimum jeda 15 detik, cadangan saat tab terlihat dan online (45 detik saat koneksi tidak sehat, 180 detik saat sehat). Koneksi tertutup dibangun kembali. Perubahan yang sedang diketik tidak dipotong oleh refresh.
4. Incremental: RPC `satria_get_incremental_records` menerima versi terakhir dan scope. Mengembalikan record berubah, inventaris ID untuk penghapusan/urutan, dan pengaturan. Scope diperiksa di server. Snapshot penuh dipakai untuk baseline awal, perubahan scope, fallback kompatibilitas, atau jika inventaris tidak lengkap.
5. Database modular tahap aman: tabel privat `satria_sync_records` adalah proyeksi record dengan revisi per record, diisi dan dirawat secara transaksional dari `satria_state`. `satria_state` tetap sumber kebenaran penulisan dan pengarsipan. Ini BELUM migrasi penuh ke tabel bisnis independen dan masih memiliki lock/versi organisasi. Proyeksi menambah kebutuhan disk dan pekerjaan trigger; penghematan egress/log dan latensi perlu diukur, tidak dijamin. RPC scoped lama dipakai untuk otorisasi dan membangun proyeksi yang diizinkan.
6. Offline: antrean perubahan IndexedDB dipisah per proyek, organisasi, akun dan tab. Pemulihan setelah reload tab yang sama ketika login online dan scope masih sama. Jika record berubah, antrean ditahan. Unduh antrean melalui panel Cloud; tidak ada penimpaan otomatis. Jika tab digandakan dengan ID sama, CAS mencegah antrean tertimpa; simpan/backup sebelum menutup tab yang gagal menyimpan antrean. Mode offline tidak memberi akses baru tanpa otentikasi. Logout sengaja membersihkan antrean akun/tab; selesaikan perubahan atau backup terlebih dahulu. Draft survei terpisah tetap memakai mekanisme yang sudah ada.

## Pemasangan
1. Selesaikan sinkronisasi dan cadangkan perubahan lokal semua pengguna; jangan reload atau logout ketika masih ada pekerjaan belum tersimpan. Cadangkan database dan salinan file frontend aktif.
2. Uji pada staging yang menggunakan skema dan migrasi SATRIA terbaru. Jalankan **hanya** `supabase/migrations/20261202000200_satria_incremental_records.sql` di SQL Editor. Migrasi bersifat transaksional; jika gagal, jangan lanjutkan deploy. Duplikat ID, ID kosong, atau struktur koleksi tidak valid dapat membatalkan migrasi. Tidak ada penghapusan data bisnis oleh migrasi ini. Selama backfill, penulisan organisasi dikunci sementara; gunakan waktu pemeliharaan singkat.
3. Jalankan `supabase/validation/smart_sync_records_readonly.sql`. Hasil yang diharapkan: `expected_records = indexed_records`, `mismatches = 0`, `rls_enabled = true`, semua `authenticated_direct_* = false`, `authenticated_rpc = true`, `anon_rpc = false`, trigger `satria_state_sync_records` aktif (`O`). Periksa ukuran proyeksi dan sisa kuota database.
4. Setelah staging lulus, lakukan langkah SQL yang sama pada produksi. Unggah file frontend baru/berubah sesuai folder asli. Jangan mengganti seluruh repository dengan isi ZIP; ini patch diferensial. `sw.js` memperbarui cache PWA, manifest build mencatat hash aset. File pengujian dan dokumentasi opsional untuk runtime tetapi sebaiknya disimpan di repo.
5. Muat ulang ketika online setelah deployment, login, dan pastikan baseline cloud dimuat. Jangan hapus data situs atau cache IndexedDB bila ada antrean belum terkirim.
6. Uji dua akun/two browser: edit dua paket berbeda dari versi sama; pastikan kedua hasil tersimpan. Uji edit paket yang sama (harus tertahan), arsip dan pemulihan RUP, serta putus internet → ubah data → tunggu penyimpanan lokal → sambungkan kembali. Uji scope OPD berbeda dan role viewer. Jika antrean belum tersimpan, jangan tutup tab. Periksa Network untuk RPC incremental setelah perubahan perangkat lain, dan periksa Supabase Usage per proyek setelah penggunaan nyata.

## Pengujian yang dilakukan
- 15 skrip regresi JavaScript lulus (fixture sintetis/simulasi, bukan database produksi).
- Sintaks tiga JS utama lulus `node --check`.
- Build 105 file frontend berhasil.
- SQL diuji melalui pemeriksaan kontrak sumber, belum dieksekusi di PostgreSQL/Supabase nyata. Pengujian staging dan validasi SQL wajib sebelum produksi. Tidak ada perubahan konfigurasi logging atau audit.

## Pemulihan jika bermasalah
- Jangan menjalankan rollback sambil pengguna menyimpan data; selesaikan/cadangkan antrean lebih dahulu.
- Untuk menonaktifkan lapisan record, jalankan `supabase/manual/smart_sync_rollback.sql` (opsional, HANYA bila perlu). Menghapus trigger, RPC, dan tabel proyeksi yang dibuat patch ini saja; `satria_state`, data bisnis dan Sampah tetap utuh. Frontend baru fallback ke snapshot bila RPC tidak tersedia. Jika perlu, pulihkan frontend dari backup file sebelum deploy, termasuk service worker dan manifest, lalu reload online.
- Bila ada konflik pada record yang sama: jangan klik tarik ulang sebelum menyimpan/mengekspor perubahan yang ingin dipertahankan. Panel Cloud memiliki tombol Unduh antrean lokal, dengan pemeriksaan scope online sebelum ekspor. Tinjau dan terapkan kembali perubahan yang memang diperlukan; bukan persetujuan berjenjang.
