# Status tindak lanjut Paket Pengadaan

Patch untuk basis SATRIA 3.0.59.63. Tidak mengubah versi inti atau skema database.

- Daftar paket e-Purchasing menampilkan status tahapan otomatis dan status tindak lanjut manual secara terpisah, baik tabel maupun kartu. Filter tindak lanjut dapat digabung dengan filter lain.
- Buka detail paket, pilih status, koreksi tanggal bila perlu, isi catatan opsional, lalu tekan Simpan tindak lanjut. Tidak ada persetujuan berjenjang. Tanggal lokal diisi saat pilihan status berubah dan dapat dikosongkan atau dikoreksi.
- Status: `unknown` (Belum dicatat), `pending` (Belum diteruskan), `ppk`, `payment`, `paid`. Paket lama tanpa properti ditampilkan sebagai Belum dicatat tanpa perubahan massal. Data disimpan pada `paket.tindakLanjut` dengan `status`, `tanggal`, `catatan`; catatan maksimum 1000 karakter. Penyimpanan memakai `sync()` dan mekanisme delta yang sudah ada. Status adalah catatan operator, bukan bukti pembayaran atau nilai realisasi. Catatan merupakan kondisi terkini, bukan riwayat audit permanen.
- Viewer dapat memfilter, tetapi tidak dapat mengubah. Paket arsip tidak dapat diubah melalui panel ini. Cakupan OPD/TA mengikuti mekanisme akses yang ada. Salinan ke tahun berikutnya tidak membawa status lama. Monitoring SPSE tidak diubah.
- Cache PWA diperbarui. Manifest build dibuat ulang dengan alat bawaan.

## Pengujian lokal

`node --check frontend/refactor/js/01-app-core.js`

`node --check frontend/refactor/js/11-access-guard.js`

`python tools/test_paket_subkegiatan_browser.py`

`python tools/test_paket_tindak_lanjut_browser.py`

Pengujian browser memakai data sintetis dan tidak tersambung ke Supabase produksi. Sebelum penerapan produksi, cadangkan data dan uji simpan, muat ulang, serta sinkronisasi lintas perangkat pada staging menggunakan akun Operator dan Viewer.
