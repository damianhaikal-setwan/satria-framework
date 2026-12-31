# SATRIA NEXT 4.2.0 — Intelligent Compliance Engine
Kandidat rilis 31 Desember 2026. Basis ZIP lengkap SATRIA NEXT 4.1.0 yang dilaporkan berhasil di-push (SHA-256 b8f54f523d2ae88ec9e2ec1e5e5e9b83195e029d6d62060a76cce950e9e21b3d).

## Pasang pada GitHub dan Cloudflare Pages
1. Cadangkan database/data aplikasi dan media privat dengan prosedur lama. Pastikan data tersinkron dan tidak ada transaksi pending. Simpan commit/deployment 4.1.0 sebagai rollback.
2. Jika repo sama persis dengan basis 4.1.0, gunakan PATCH: ekstrak lalu salin semua file/folder ke root repo dan izinkan overwrite file yang sama. Jangan commit ZIP mentah. Jika ada perubahan lokal setelah 4.1.0, buat branch baru dan merge dengan hati-hati; bandingkan paket lengkap jika perlu.
3. Push branch staging/preview, tunggu build Cloudflare Pages seperti sebelumnya. Tidak perlu SQL atau Edge Function baru, tidak perlu penggantian Supabase key. Jangan menjalankan ulang migrasi historis.
4. Muat ulang hingga badge NEXT · 4.2.0 muncul. Pastikan file JS/CSS baru berstatus HTTP 200, cache PWA terbarui, dan semua data paket lama tampil pada cakupan yang benar. Jalankan UAT di bawah. Setelah lulus baru deploy produksi.
5. Jika ada anomali, rollback deployment/commit 4.1.0; kecuali bila masalah data historis teridentifikasi, jangan restore database tanpa penilaian dampak.

## Alur penggunaan
- Pilih TA/OPD, Ruang Kerja Paket → pilih paket → **Pemeriksaan & dokumen** atau menu **Pusat Dokumen**.
- Panel IDP 4.1 tetap tersedia. Bila ada dokumen, pilih PDF teks, DOCX, TXT atau tempel teks. Tentukan jenis sumber, lihat nilai dan bukti teks, verifikasi file asli. Buka **Matriks reviu & evaluasi → Buka matriks**.
- Profil menyesuaikan data metode/jenis yang tercatat. Empat sinyal: **Perlu tindak lanjut** (perbedaan/ketidakkonsistenan atau bukti status negatif), **Belum tercatat** (isian data), **Periksa sumber** (memerlukan pemeriksaan manusia), **Tercatat** (ada data atau status dari modul sumber). Tidak ada persentase kepatuhan, lulus/gugur atau pengesahan otomatis.
- Pilih kartu sinyal atau filter kelompok; cari kontrol melalui kata kunci lalu Enter atau keluar dari kolom. Temuan prioritas tinggi lebih dulu. Buka tautan ke modul asli untuk memperbaiki data sesuai izin. Tautan tersedia hanya bila menu berwenang; IDP dapat dibuka dari matriks.
- Admin/Operator (termasuk bila PPKom berperan efektif sebagai Operator dengan cakupan sah) boleh menambahkan catatan tinjauan sesi: status ditinjau/tindak lanjut/tidak relevan, referensi bukti, catatan. Tidak relevan wajib alasan. Klik **Simpan catatan sesi** sebelum berganti filter. Catatan tidak mengubah status mesin, data paket atau status resmi.
- Viewer dapat melihat dan mengunduh sesuai cakupan; tidak ada tindakan tulis baru. Status, catatan, bukti resmi JKK/PP tetap di modul asli dan mengikuti akses/sinkronisasi yang ada. Matriks baru membaca register bukti yang sudah dicatat, tidak membuat register baru.
- Unduh seluruh matriks (bukan hanya hasil filter): **Unduh HTML cetak A4**, buka HTML lokal dan cetak/simpan PDF dari browser (A4 lanskap); **CSV** untuk spreadsheet (pemisah koma, UTF-8 BOM, antisipasi formula); **JSON** untuk catatan terstruktur. JSON ini bukan backup, jangan gunakan untuk restore. Simpan hasil di lokasi privat.
- Catatan sesi hanya di memori: pindah paket, OPD/TA/akun, logout, perubahan sumber/baseline, tutup matriks atau refresh dapat menghapus catatan. IDP yang sedang membaca file tidak ditampilkan sebagai hasil terverifikasi. Unduh versi terbaru sebelum meninggalkan sesi. Sumber dan temuan panjang diringkas dalam matriks; dokumen asli dan modul sumber tetap rujukan utama.

## Cakupan kontrol
| Profil | Bahan kontrol |
|---|---|
| Seluruh paket | Identitas, Bank RUP, metode, alokasi pagu, HPS rincian, bukti PP, data monitoring SPSE bila ada. |
| PL Pekerjaan Konstruksi | Pemeriksaan manual kesiapan, gambar/spesifikasi, lingkup/volume, HPS dan dasar harga, rancangan kontrak, kualifikasi/penawaran, evaluasi, pembuktian, klarifikasi/negosiasi bila relevan, BA/laporan PPK. Bukan MDP resmi atau generator baru. |
| PL JKK | 42 kriteria reviu yang sudah ada pada KK JKK; 8 kualifikasi dan 12 penawaran ketika bentuk Perorangan dikonfirmasi. Untuk Badan Usaha menggunakan kerangka awal yang sudah ada (belum verifikasi kelengkapan hukum). Bila bentuk belum dipilih, kriteria evaluasi spesifik tidak ditampilkan. |
| JKK biaya | HPS PPK, HPS rincian, pagu, konflik sumber lama dan KK JKK, penawaran/negosiasi dengan dasar pajak yang bisa dibandingkan. |
| E-Purchasing | Pemeriksaan data, dokumen, produk/penyedia, bukti transaksi dan tindak lanjut; tidak diberi kriteria PL. |
| PL lain / metode belum dikenali | Kontrol umum dan rujukan manual; tidak memaksakan MDP atau klasifikasi hukum. |
| Integrasi IDP | Perbedaan antardokumen / terhadap SATRIA, identitas, nilai dan label yang terbaca; sumber berupa nama/baris/nilai dan SHA-256 bila tersedia. Status verifikasi IDP ditampilkan terpisah dari kesimpulan hukum. |

Jika tidak ada penawaran di SPSE, gunakan sumber dan bukti jadwal resmi; kolom SATRIA kosong tidak berarti penyedia tidak menyampaikan penawaran. Mesin tidak membuat status gagal, BA final, penetapan penyedia, transaksi, HPS resmi atau tanda tangan baru. Paket dibatalkan tercatat tidak menampilkan kontrol pemilihan baru.

## Rujukan regulasi dan batas verifikasi
- Perpres 16/2018 sebagaimana terakhir diubah dengan Perpres 46/2025, terutama Pasal 25–26 (persiapan pengadaan dan HPS). Gunakan naskah konsolidasi melalui JDIH LKPP.
- Perlem LKPP 3/2026: https://jdih.lkpp.go.id/regulation/peraturan-lkpp/peraturan-lkpp-nomor-3-tahun-2026
- SE Kepala LKPP 3/2026: https://jdih.lkpp.go.id/regulation/surat-edaran-kepala-lkpp/surat-edaran-kepala-lkpp-nomor-3-tahun-2026
- Perlem LKPP 2/2026 (katalog): https://jdih.lkpp.go.id/regulation/peraturan-lkpp/peraturan-lkpp-nomor-2-tahun-2026
Metadata resmi dan konteks regulasi diperiksa; lampiran lengkap Perlem 3/2026 tidak dapat dibaca pada lingkungan penelitian ini. Kriteria rinci JKK adalah proyeksi formulir yang telah ada, bukan validasi pasal atau MDP mutakhir. Tidak ditambahkan ambang nilai hukum baru, formula baru, atau keputusan legal otomatis. Verifikasi seluruh kriteria terhadap naskah resmi, ketentuan transisi, MDP spesifik dan kewenangan PP/PPK sebelum pakai. Bila belum terverifikasi, gunakan hanya sebagai bahan pemeriksaan data.
 
## UAT sebelum produksi
| Uji | Hasil yang diharapkan |
|---|---|
| Semua peran, OPD, TA dan pergantian akun | Paket sesuai izin; Viewer tidak bisa menambahkan catatan; logout tidak menyisakan hasil akun lama. |
| Pusat Dokumen paket E-Purchasing (termasuk negosiasi harga), PL konstruksi, PL JKK | Profil betul, katalog/generator lama dan HPS lama tetap berjalan. |
| PL JKK Perorangan/Badan Usaha/bentuk kosong | Matriks sesuai formulir atau hanya menampilkan konfirmasi bila kosong; tidak ada status lulus otomatis. |
| HPS rincian lebih dari pagu, HPS PPK berbeda, penawaran tanpa basis pajak | Sinyal yang benar, tidak ada perubahan nilai atau keputusan. |
| IDP 2 sumber berbeda, centang verifikasi, hapus/ubah sumber | Matriks ikut berubah, sumber lama terhapus, catatan sesi direset; tidak ada perubahan HPS. |
| Filter, catatan, alasan tidak relevan, tiga ekspor | Catatan tidak mengubah status mesin; file berisi seluruh kontrol dan RUP yang benar. |
| Buka HTML cetak pada browser, 100% zoom desktop/HP/tema gelap | Kolom terbaca, tidak overflow; laporan A4 lanskap tanpa clipping, dokumen resmi lama tidak memasukkan panel. |
| Refresh, Smart Sync dua perangkat, offline/reconnect | Alur lama tetap, data SATRIA tidak berubah akibat matriks. |
| Bukti real dan MDP resmi PL konstruksi/JKK | Standar/kriteria diverifikasi PP/PPK; koreksi referensi sebelum dipakai sebagai pedoman resmi. |
 
## Uji teknis
Lihat docs/LAPORAN-UJI-4.2.0.txt. Node regression, synthetic UI, security static checks, integrity dan build dilakukan. Browser nyata dan pengujian Supabase/Cloudflare produksi belum dilakukan. 
