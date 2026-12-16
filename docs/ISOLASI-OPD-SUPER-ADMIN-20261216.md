# SATRIA — Isolasi OPD ketat, hanya Super Admin lintas OPD

**Tanggal perubahan:** 16 Desember 2026  
**Basis:** arsip proyek `satria-framework-main (4).zip` yang diserahkan pengguna.  
**Status:** implementasi kode disiapkan; **belum dipasang atau diuji pada database Supabase aktif**. Tidak ada alur persetujuan berjenjang.

## Model akses

| Peran | Lihat/ubah paket dan Bank RUP | Master unit/pejabat | Kelola master global, katalog OPD, backup penuh | Kelola pengguna/penugasan |
|---|---|---|---|---|
| **Super Admin** (`satria_platform_admins` + membership admin aktif, dibuat otomatis saat masuk) | Semua OPD/tahun dalam workspace | Semua | Ya | Ya |
| **Admin OPD** (membership `admin`, **bukan** Super Admin) | Hanya OPD dan tahun yang ditugaskan | Hanya OPD yang ditugaskan | Tidak | Tidak |
| **Operator/PPKom** | Hanya OPD dan tahun yang ditugaskan | Hanya OPD yang ditugaskan | Tidak | Tidak |
| **Viewer** | Baca sesuai OPD dan tahun yang ditugaskan | Baca sesuai OPD yang ditugaskan | Tidak | Tidak |

**Identitas Super Admin tidak ditentukan oleh label `admin`, email, atau metadata browser.** Hanya akun dengan ID Auth tercatat dalam `public.satria_platform_admins` yang mendapat hak lintas OPD. Akun Super Admin langsung dapat masuk ke setiap workspace organisasi melalui RPC `satria_platform_open_workspace` tanpa persetujuan pihak lain, lalu membership aktif dicatat pada audit. Pembatasan OPD juga mensyaratkan tahun anggaran untuk paket dan Bank RUP.

**Katalog bersama** `akun`, `kode`, dan `pemda` masih berisi referensi organisasi, bukan partisi OPD. `penyedia` yang dikirim pada snapshot terfilter hanya penyedia dalam penawaran paket yang diizinkan; perubahan katalog penyedia/akun global hanya boleh dilakukan Super Admin. Akun Admin OPD tidak dapat membaca atau menulis master global melalui endpoint penuh. Jika dibutuhkan penambahan penyedia mandiri per OPD, model pemasok perlu diberi ownership OPD secara eksplisit di fase berikutnya; jangan menjadikan katalog bersama sebagai pintu belakang.

## Perubahan teknis

1. **Migrasi utama:** `supabase/migrations/20261216000200_satria_strict_opd_isolation.sql`. Memperketat `satria_is_admin`, hak OPD/TA, snapshot scoped, delta, incremental sync, operasi Sampah, RLS Sampah, daftar audit, akses media privat, penugasan pengguna dan menutup endpoint lama penyimpanan penuh `satria_save_scoped_state` serta approval akses workspace lama.
2. **Frontend:** `frontend/refactor/js/05-cloud-sync.js` memverifikasi Super Admin kepada server. Admin OPD diproyeksikan sebagai editor scoped, bukan full snapshot. Layar pengelolaan akun membedakan Admin OPD dan Super Admin. PWA `sw.js` ditingkatkan nama cache agar skrip lawas tidak menetap.
3. **Edge Functions:** `supabase/functions/admin-create-user`, `admin-list-users`, `admin-update-user` memverifikasi actor terdaftar di `satria_platform_admins` menggunakan service-role client. Membuat Admin OPD mewajibkan OPD dan tahun anggaran, persis seperti Operator.
4. **Tes:** `tools/test_strict_opd_isolation.cjs` (pemeriksaan regresi statis) dan `supabase/tests/unified_super_admin_assertions.sql` (integrasi staging dengan akun dan OPD sintetis, transaksi `ROLLBACK`). Tes lama yang masih mengharapkan organisasi Admin mengundang Super Admin sudah diganti, karena model itu sengaja dihentikan.

## Cara menerapkan

1. Backup database **dan** file aplikasi; salin seluruh struktur repositori ke lingkungan staging. Pastikan migrasi SQL terdahulu sudah dijalankan sampai `20261216000100_satria_simple_login.sql` sesuai urutan proyek.
2. Pastikan setidaknya ada satu akun Auth Super Admin terdaftar di `public.satria_platform_admins` menggunakan mekanisme provisioning server tepercaya yang sudah ada. **Jangan** mengubah role semua `admin` menjadi Super Admin secara otomatis.
3. Terapkan SQL `20261216000200_satria_strict_opd_isolation.sql` di **Supabase SQL Editor** staging (sekali dalam satu transaksi; jika gagal, rollback secara otomatis).
4. Deploy ulang **ketiga Edge Functions** (`admin-create-user`, `admin-list-users`, `admin-update-user`) dengan konfigurasi environment dan origin yang sudah digunakan sebelumnya. Tidak menaruh `service_role` / secret pada browser.
5. Deploy frontend dari arsip yang sama, termasuk `sw.js` dan file `.js` yang berubah, lalu muat ulang PWA agar cache lama diganti.
6. Login Super Admin. Melalui daftar pengguna, **tetapkan OPD dan tahun anggaran pada semua Admin OPD lama** yang sebelumnya belum punya penugasan. Akun tanpa penugasan sengaja akan ditolak sampai ditetapkan (fail-closed). Ini penugasan langsung, **bukan** verifikasi atau persetujuan berjenjang.
7. Uji staging melalui `node tools/test_strict_opd_isolation.cjs` dan, di SQL Editor staging sebagai `postgres`, jalankan `supabase/tests/unified_super_admin_assertions.sql`. Tes SQL membuat data sintetis dalam transaksi yang di-`ROLLBACK`.
8. Periksa dari browser dengan setidaknya dua akun non-Super Admin berbeda: akun OPD A tidak melihat OPD B pada paket, Bank RUP, media, laporan dan Sampah; pemanggilan RPC langsung untuk OPD B ditolak; Viewer tidak dapat menulis; Super Admin tetap bisa menangani semua. **Baru** setelah berhasil, terapkan urutan yang sama ke produksi.

## Batas pengujian dan penggunaan

- Tes statis tidak membuktikan RLS benar pada Supabase nyata. Database aktif, konfigurasi Auth/RLS, Storage, Edge deployment, dan sinkronisasi beberapa browser **tidak tersedia** saat penyiapan paket ini.
- Migrasi ini tidak memindahkan, menghapus, atau mengubah rekaman bisnis historis. Risiko utama adalah akun Admin OPD lama tanpa assignment kehilangan akses sampai Super Admin mengatur cakupannya. Ambil backup sebelum deploy.
- Tahun dalam `satria_membership_years` dan ID OPD dalam `satria_membership_opds` harus cocok dengan master cloud. OPD nonaktif ditolak.
- Tidak ada bypass melalui UI jika SQL baru belum diterapkan: perubahan frontend **harus** dipasang bersama SQL dan ketiga Edge Function. Gunakan staging, lalu produksi.
