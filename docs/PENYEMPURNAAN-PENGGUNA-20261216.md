# Penyempurnaan Pengguna dan Hak Akses
Basis: SATRIA-Isolasi-OPD-Super-Admin-20261216.zip.
- Statistik cloud menggunakan roster Supabase: total organisasi dan jumlah aktif per role. Bila lebih dari 50 pengguna, jumlah per role diberi label halaman ini; fallback tanpa identitas terverifikasi tidak menampilkan angka role.
- Tambah Pengguna mendukung Admin OPD, PPKom, Operator, Viewer; penugasan OPD dan TA wajib. Ubah OPD/TA kini dapat dibuka untuk Admin OPD.
- Edit akun non-Super Admin: nama, role, status, kata sandi opsional. Email tetap. Akun lintas organisasi tidak dapat diedit melalui panel ini karena Auth bersifat global. Super Admin tidak dapat diedit melalui jalur ini. Perubahan Auth yang gagal setelah membership dinonaktifkan meninggalkan akun nonaktif; ulangi edit untuk memulihkan. Kata sandi tidak dicatat dalam audit. Reset kata sandi tidak menjamin pencabutan semua token yang sudah diterbitkan.
- Tidak mengubah role akun yang sudah ada otomatis. Tidak ada migrasi SQL baru; migrasi isolasi sebelumnya wajib terpasang.

## Pemasangan
Deploy ulang Edge Functions admin-create-user dan admin-update-user, lalu push file patch ke repository. Muat ulang aplikasi. Pastikan admin-list-users versi patch isolasi sebelumnya sudah aktif.

## Uji staging wajib
1. Login Super Admin; pastikan statistik sesuai roster dan akun Super Admin tidak memiliki tombol Edit akun.
2. Buat Admin OPD dan Viewer dengan OPD/TA; login masing-masing, uji akses OPD lain dan penolakan tulis Viewer.
3. Edit nama, role, status, kata sandi akun uji. Pastikan akun nonaktif ditolak oleh server dan dapat diaktifkan kembali. Uji PPKom dengan dua OPD ditolak.
4. Panggil Edge Function edit sebagai non-Super Admin dan terhadap target Super Admin; harus ditolak.
5. Uji logout saat editor terbuka dan pergantian organisasi. Uji lebih dari 50 akun.

Pemeriksaan lokal: build 108 aset, sintaks JS/TS, 20 tes statis isolasi dan 27 pemeriksaan keamanan statis. Belum diuji pada Supabase aktif atau browser produksi.
