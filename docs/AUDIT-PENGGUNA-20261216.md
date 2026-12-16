# Audit Pengguna dan Hak Akses — perbaikan dialog
Basis: ZIP isolasi OPD + patch penyempurnaan pengguna + patch stabilitas form, diterapkan berurutan.

- Form tambah pengguna memakai dialog native (top layer), tidak ikut render halaman; Escape dan klik backdrop tidak menutup. Hanya Batal/Tutup atau reset sesi yang sah menutup dialog. Tidak ada penyimpanan draft ke localStorage/IndexedDB.
- Pilihan OPD bertahan saat katalog dimuat ulang; TA tidak terpilih ulang setelah pengguna menghapus pilihan. Input terkunci saat permintaan berlangsung. Gagal simpan mempertahankan draft dalam memori; berhasil menghapus password, mengunci submit, dan menyediakan Tambah pengguna lagi.
- Roster tidak lagi mereset form tambah pengguna; refresh yang diminta saat request berjalan menunggu dan memuat ulang; kegagalan refresh mempertahankan data terakhir dengan pesan error. Reset sesi membersihkan modal penugasan dan mengabaikan respons lama.
- Editor akun tidak bisa ditutup melalui Escape atau Batal saat menyimpan. Tombol tambah memeriksa flag Super Admin eksplisit.
- Tidak ada perubahan SQL, Edge Functions, atau role akun. Statistik role masih per halaman bila lebih dari 50 akun. Backend edit akun dapat meninggalkan akun nonaktif jika Auth gagal (fail closed); tidak diubah karena memerlukan pengujian integrasi database.

## Pemasangan
Timpa file patch pada root repo, commit/push, tunggu Cloudflare deploy, reload. Tidak perlu SQL/deploy fungsi baru jika patch sebelumnya sudah lengkap. Cache SW diperbarui.

## Pengujian
`python tools/test_user_dialog_audit.py` (Playwright + Chromium, transport Supabase tiruan), `node tools/test_strict_opd_isolation.cjs`, `python tools/security_static_check.py`, `python tools/build_frontend.py --output /tmp/satria-dist`.
Uji produksi: login Super Admin, tambah pengguna masing-masing role dengan OPD/TA, tunggu sinkronisasi saat mengetik, uji error email duplikat, uji edit role/status/password, penugasan OPD/TA, pagination, logout saat permintaan berlangsung, login akun OPD dan pastikan data OPD lain ditolak. Uji Safari/iPad dan jaringan lambat. Jangan gunakan akun produksi penting untuk uji reset password.
