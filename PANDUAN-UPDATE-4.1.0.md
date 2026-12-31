# SATRIA NEXT 4.1.0 — Intelligent Document Processing
Tanggal kandidat rilis: 31 Desember 2026  
Basis: paket lengkap 4.0.1 yang telah dilaporkan berhasil di-deploy. Pembaruan aditif; tidak menghapus file, mengubah SQL/Edge Function, autentikasi, RLS, perhitungan atau template dokumen resmi.

## Instalasi (GitHub / Cloudflare Pages)
1. Cadangkan data aplikasi melalui mekanisme resmi SATRIA; pastikan sinkronisasi selesai dan tidak ada konflik/pending offline. Cadangkan media privat sesuai prosedur lama. Simpan commit/deployment 4.0.1.
2. Jika repo benar-benar sama dengan 4.0.1, ekstrak paket PATCH dan salin semua file/folder ke akar repo. Jangan unggah ZIP mentah sebagai pengganti source; khususnya folder `frontend/vendor/pdfjs` wajib utuh. Jika ada hotfix lokal, bandingkan/merge pada branch baru atau gunakan paket lengkap dengan meninjau perbedaan terlebih dahulu.
3. Push ke branch preview/staging; Cloudflare Pages tetap memakai konfigurasi build lama (aplikasi statis). Pastikan file .mjs dan worker diakses sebagai JavaScript (status HTTP 200, bukan HTML fallback). Jangan masukkan service_role key di frontend.
4. Tidak diperlukan SQL baru atau deploy Edge Function baru jika backend 4.0.1 sudah terpasang. Jangan jalankan ulang migrasi historis tanpa kebutuhan.
5. Muat ulang, periksa NEXT · 4.1.0, pastikan PWA menyelesaikan cache aset baru. Jangan hapus data situs/IndexedDB jika ada antrean offline. Jika perlu, tutup/buka kembali tab setelah status sinkronisasi aman.
6. Jalankan daftar uji di bawah di branch preview dan gunakan akun uji/sandbox. Setelah lulus, promosi sesuai persetujuan pemilik sistem. Rollback deployment ke commit 4.0.1 bila ada kegagalan; isian paket yang memang disimpan pengguna tidak dibatalkan otomatis oleh rollback kode.

## Fitur dan cara kerja
Buka **Pusat Dokumen → pilih paket → Ekstraksi & pemeriksaan dokumen → Mulai pemeriksaan**.

1. Pilih hingga 5 dokumen, 10 MB/file, PDF teks maksimal 80 halaman, Word DOCX (word/document.xml) atau teks UTF-8 (.txt). Alternatif: salin/tempel bagian label dan nilai dari dokumen. Ubah jenis setiap sumber (KAK/spesifikasi, identifikasi kebutuhan, DPP, HPS/RAB, RUP/perencanaan, lainnya).
2. Mesin lokal, berbasis pola label dan nilai terstruktur, membaca hingga 14 jenis isian: kode RUP, nama paket, tahun anggaran, pagu, HPS PPK berlabel eksplisit, HPS umum, jenis, metode, program, kegiatan, subkegiatan, lokasi, masa pelaksanaan **hari kerja**, output.
3. Lihat hasil per kolom: Cocok, Berbeda dari SATRIA, Berbeda antardokumen, Belum tercatat, atau label tidak ditemukan. Buka **Bukti teks** (nama dokumen dan nomor baris teks hasil ekstraksi; PDF memiliki penanda halaman) dan file asli. Kecocokan bukan pengesahan/penilaian regulasi. HPS umum dibandingkan sebagai sinyal dengan HPS rincian; HPS PPK hanya dibandingkan dengan HPS PPK yang dicatat oleh modul yang mendukungnya.
4. Centang **Sudah saya periksa** setelah membaca file asli. Perubahan data sumber/jenis, baseline paket, atau akun menghapus verifikasi sebelumnya. Tidak ditemukan bukan otomatis dokumen tidak lengkap. Label tidak baku atau numerik ambigu sengaja tidak ditebak.
5. Hanya lokasi penyerahan dan masa pelaksanaan hari kerja yang **benar-benar kosong** dapat diisi melalui tombol **Isi kolom kosong**, jika paket E-Purchasing belum memiliki penetapan (termasuk ID pemenang tersimpan/tanggal), belum diteruskan ke PPK atau dibayar, akun penulis berwenang, sumber KAK/IDKB/DPP memiliki kode RUP dan nama paket yang cocok, dan tidak ada konflik identitas antar sumber. Konfirmasi eksplisit; nilai dan cakupan diperiksa ulang tepat sebelum penyimpanan. Isian dikirim melalui `sync('paket',...)` dan mekanisme persist/Smart Sync yang sudah ada. Pastikan status sinkronisasi benar-benar dikonfirmasi server dan buka editor asli. Tidak mengubah data yang sudah ada, identitas, metode, anggaran, HPS, tanggal atau status.
6. Unduh **catatan JSON** (termasuk SHA-256 jika Web Crypto tersedia, cuplikan sumber, status diperiksa serta catatan pengajuan lokal) atau **matriks CSV** (kolom/evidence, UTF-8 BOM, pemisah titik koma; buka Excel melalui impor CSV bila perlu). CSV mengawali nilai berpotensi formula dengan apostrof untuk keamanan. JSON pemeriksaan bukan backup dan **jangan diimpor ke fitur pemulihan**. Lindungi salinan dokumen/laporan yang diunduh.
7. Draf hanya di memori sesi dan hilang ketika pindah paket, akun, OPD, TA, refresh, logout, atau ditutup/dihapus. File sumber tidak diunggah, tidak disimpan pada IndexedDB/localStorage, tidak diproses AI eksternal. Hanya dua isian yang pengguna konfirmasi bisa menjadi data paket baru. Penyimpanan register bukti resmi lintas sesi berada pada fase berikutnya.

### Batas dukungan
- PDF harus memiliki lapisan teks; scan/gambar memerlukan hasil OCR yang diperiksa di luar aplikasi. Tidak ada OCR, LLM/chat/model AI berbayar, atau koneksi API AI baru. PDF terenkripsi, DOC lama, DOCM, XLSX, tabel kompleks, label tidak baku, gambar embedded, header/footer DOCX, PDF dengan pemetaan font/urutan yang tidak standar bisa tidak terbaca sempurna. Gunakan salin/tempel teks yang telah diverifikasi. Pembaca PDF lokal PDF.js 5.6.205 legacy build (Apache 2.0); worker lokal, eksekusi eval/wasm/XFA dimatikan, pencahayaan/render PDF tidak dilakukan. Browser tanpa DecompressionStream deflate-raw perlu PDF/TXT.
- Hasil kandidat dan perbandingan terstruktur merupakan bantuan, tidak memberi skor probabilitas, tidak menetapkan validitas hukum atau kelulusan administrasi. Tidak mengubah mekanisme generator asli, aturan penetapan, negosiasi, HPS, alokasi RUP, nilai kontrak, atau pembayaran.
- Batas teks 180.000 karakter; 10.000 baris; dokumen terlalu panjang harus dipisah.
- Tidak ada tabel cloud baru atau arsip/bukti persist otomatis; jangan menganggap laporan JSON bukti pengesahan atau audit server.
- Mode Super Admin/Operator/PPKom/Viewer mengikuti hak akses SATRIA. Viewer dan jalur JKK/SPSE/unknown hanya membandingkan. PPKom memperoleh pengisian hanya bila role efektif dan scope penulis memenuhi guard; tidak ada perluasan kewenangan.

## Penyempurnaan UI dari screenshot 4.0.1
- Tombol Supabase tetap dalam toolbar header (manajemen koneksi sama), indikator sinkron inline tidak mengambang di atas konten, header lebih kompak.
- Pencarian sidebar ringkas; penamaan Executive Briefing tanpa versi lama.
- Kartu KPI dan legenda status dapat membuka daftar ruang kerja terfilter sesuai cakupan; filter HPS tercatat tersedia. Nilai/statistik sama dengan proyeksi 4.0.1.
- Instal PWA dipindahkan ke footer, muncul jika browser menawarkan prompt. Tidak menutupi pekerjaan.
- Font Inter lokal, tema navy/teal, dark mode, layout responsif dan cetak dokumen lama dipertahankan.

## UAT — lakukan sebelum produksi
| Uji | Hasil diterima |
|---|---|
| Admin/Operator/PPKom/Viewer login, tahun dan OPD | Lingkup sama seperti 4.0.1, tidak ada paket akun lain, viewer tidak dapat menulis. |
| Dashboard, KPI dan legend drill-down, reset filter | Angka sama, daftar sesuai status/HPS, semua paket terkait tersedia. |
| Pusat Dokumen, pilih paket yang sah | Panel ekstraksi muncul dan generator asli tetap bisa dibuka/cetak. |
| PDF teks, DOCX, TXT, tempel teks | Cuplikan dan label terbaca, tidak ada file yang diunggah otomatis, PDF scan diberi pesan tepat. |
| Dua dokumen dengan RUP/nama/tahun atau nilai berbeda | Konflik terdeteksi, tidak ada pengisian otomatis. |
| Kolom lokasi/durasi kosong, sumber KAK cocok, role dapat menulis | Centang verifikasi, konfirmasi, cek tepat satu field berubah, sinkronisasi server dikonfirmasi. |
| Kolom sudah terisi, HPS/pagu, penetapan tersimpan, PPK/payment/paid, JKK/SPSE, viewer | Tidak ada tombol/tindakan pengisian; catatan pemeriksaan masih dapat diekspor. |
| Logout/pindah TA, OPD, paket saat membaca | Draf lama terhapus, hasil async lama tidak tampil di akun/paket baru. |
| JSON/CSV | Nama paket, sumber dan cuplikan benar, formula netral, data pribadi disimpan privat. |
| HPS, rincian, DPP, penawaran, negosiasi, Bank RUP, KK JKK, cetak | Tidak berubah dari versi terakhir. |
| 100% zoom 1440/1280/1024, HP 390/320, tema gelap | Header tidak menutupi, menu/kolom bisa diakses, PWA prompt di footer, IDP tidak tercetak di dokumen resmi. |
| Dua perangkat, perubahan simultan, offline/reconnect | Smart Sync lama berfungsi; perubahan lokal/konflik ditangani, tidak klaim berhasil sebelum konfirmasi. |

## Uji pengembang
`node tools/test_idp_410.cjs` dan `node tools/test_idp_410_ui.cjs`, `python tools/security_static_check.py`, `python tools/test_refactor_integrity.py`. Uji browser: `python tools/test_idp_410_browser.py`, `python tools/test_enterprise_401_browser.py` (butuh Python Playwright, Chromium; pengujian sintetis, bukan live cloud). Lihat laporan QA. Browser nyata tidak tersedia pada lingkungan build saat ini, sehingga UAT visual dan staging belum lulus.  
