# SATRIA — Adaptive UI/UX Paket Pengadaan

## Dasar dan penerapan
Patch inkremental untuk SATRIA Adaptive Multi-Operator P0–P2 yang telah diterapkan. Timpa hanya file dalam ZIP sesuai folder repository. Tidak perlu menjalankan ulang migrasi Audit Trail atau menambahkan migrasi SQL. Pastikan antrean sinkronisasi kosong dan backup tersedia sebelum deploy. Setelah build berhasil, gunakan reload saat tidak ada perubahan tertunda.

## Perubahan
- Admin tidak melihat Ambil/Lepas Tugas atau Paket Saya. Admin dapat memilih operator aktif yang mempunyai assignment OPD dan TA paket, mengganti penanggung jawab atau mengosongkannya melalui Atur penanggung jawab.
- Operator dapat mengambil paket yang belum ditugaskan dan melepas tugas sendiri. Filter Paket Saya hanya untuk Operator. Viewer hanya membaca.
- Tanggung jawab paket tetap metadata informatif, tidak menentukan hak akses terhadap pekerjaan atau menambahkan persetujuan/verifikasi. Pembatasan peran fitur ini berada pada UI dan handler aplikasi; otorisasi data server tetap memakai kebijakan yang sudah ada.
- Pemilihan Admin memanfaatkan Edge Function admin-list-users yang sudah tersedia, dengan daftar lengkap melalui paginasi, pemeriksaan sesi aktif, serta pengecekan ulang daftar sebelum memilih operator. Tidak menyimpan daftar akun ke data paket. ID pemilik cloud tetap berformat auth-UUID sesuai versi P0–P2. Jika Edge Function belum tersedia atau tidak mendukung assignment OPD/TA, penugasan melalui Admin tidak dapat digunakan hingga fungsi tersebut diperbarui. Mengosongkan juga memerlukan daftar berhasil dimuat.
- Checkbox berada di awal baris; pilih semua berlaku pada tabel/kelompok yang tampil, bukan semua hasil pencarian lintas halaman. Pada kartu HP tersedia pilihan semua di atas kelompok. Panel massal hanya tampil saat ada paket terpilih. Pilihan direset saat daftar digambar ulang. Status editable memakai satu dropdown berwarna dan tanggal tetap tampil jika ada; Viewer memakai badge. Filter rentang nominal berada dalam Filter lanjutan. Semua kolom lama dipertahankan, tanpa memotong teks Sub Kegiatan.
- Menggunakan jalur sync paket yang sama dengan P0–P2. Tidak ada perubahan algoritma Smart Sync, RLS atau perhitungan kontrak.

## Pengujian lokal
- Browser: admin assign/clear, operator self assign/release dan Paket Saya, bulk select/reset, inline status, mobile, Viewer.
- Browser: kontrak V2, status tindak lanjut, Sub Kegiatan, pengelompokan, paginasi, admin/session/audit dengan mock cloud.
- Node: roster lintas halaman, OPD/TA, akun nonaktif, penolakan non-admin, organisasi dan perubahan sesi; Smart Sync 10 sesi simulasi; konflik tindak lanjut; race sesi; PWA.
- Build: 105 aset. Pengujian tidak menggunakan data Supabase produksi. Uji nyata Admin dengan beberapa akun operator OPD/TA yang sama masih diperlukan, termasuk pengecekan Audit Trail dan penyimpanan cloud.
