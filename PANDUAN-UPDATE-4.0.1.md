# SATRIA NEXT 4.0.1 — Modern Enterprise UI & Design System

**Kandidat rilis:** 31 Desember 2026  
**Basis yang diverifikasi:** SATRIA NEXT 4.0.0, SHA-256 arsip `82934cc93123e22198bacb3ec79ab9e1ef69661ccab317580fe8be4f2557baaa`.

## Tujuan rilis

Pembaruan pertama sebelum pengembangan 4.1–4.5. Fokus pada pengalaman pengguna dan stabilitas, bukan memperkenalkan skema transaksi, aturan pengadaan atau dokumen baru. Rancangan dibuat khusus untuk SATRIA, terinspirasi prinsip dashboard enterprise tanpa menyalin tampilan aplikasi lain.

| Area | Perubahan |
|---|---|
| Navigasi | Sidebar tetap dan dapat diringkas di desktop, drawer pada tablet/ponsel, enam kelompok menu yang hanya mengatur ulang tautan yang sudah dihasilkan oleh guard aplikasi. |
| Pencarian | Tombol Cari menu & paket memakai Quick Navigator asli (Ctrl+K / Cmd+K). Daftar paket pada mode cloud menunggu sesi dan baseline siap; cakupan lama tetap berlaku. Daftar pencarian dibersihkan saat reset sesi. |
| Header | Akun, tahun, OPD, penyimpanan, status sync, backup, tema, Control Center dan keluar tetap menggunakan ID/event asli. Pada lebar 1199 px ke bawah, buka **Konteks & akun** agar layar tidak dipenuhi filter. |
| Dashboard | KPI dengan ikon, pembeda warna, angka terukur, kartu dan grafik lebih rapi. Rumus, angka, sumber dan modul Ringkasan lama tetap dipertahankan. |
| Ruang kerja & dokumen | Layout adaptif berdasarkan lebar area konten, bukan sekadar lebar viewport; katalog, tahapan, generator dan fungsi editing lama tetap. |
| Tabel & formulir | Teks operasional lebih terbaca, area scroll horizontal untuk tabel lebar/virtual, prioritas keterbacaan; pagination dan pengolahan data lama tetap. |
| Desain | Navy, teal, biru aksen, latar netral; tema terang/gelap, fokus keyboard, pengurangan animasi. Inter lokal regular dan bold (SIL OFL) dimasukkan ke cache PWA; dipilih karena tersedia lokal dan tidak membutuhkan unduhan font saat membuka UI. Plus Jakarta Sans tidak dipaketkan sebagai asset baru. |
| Cetak | Layer desain baru dibatasi untuk layar; CSS cetak, template resmi dan kalkulator tidak diubah. |
| Panduan | Petunjuk navigasi/akun baru ditambahkan ke Panduan Penggunaan. |

## Cara menggunakan

1. Buka aplikasi dan masuk seperti biasa. Header menampilkan versi NEXT · 4.0.1.
2. Desktop: klik ikon sidebar untuk meringkas/melebarkan menu. Preferensi ini disimpan lokal pada perangkat, bukan database pengadaan.
3. Pada layar kecil, klik ikon yang sama untuk membuka drawer. Klik menu yang tersedia untuk membukanya; tombol X, area luar drawer dan Esc menutup menu.
4. Pada lebar layar sampai 1199 px, klik **Konteks & akun** untuk memilih TA/OPD dan menemukan kontrol Supabase/backup/tema/keluar. Saat tertutup, data yang dipilih tetap berlaku.
5. Gunakan **Cari menu & paket** atau Ctrl+K / Cmd+K. Untuk paket cloud, hasil muncul sesudah data dalam cakupan akun siap.
6. Masuk ke Ruang Kerja Paket atau Pusat Dokumen sebagaimana versi 4.0.0. Tidak perlu mengulang input data.

## Petunjuk pembaruan GitHub / Cloudflare Pages

### Jika repository Anda sudah memakai 4.0.0 yang menjadi basis
Gunakan ZIP PATCH 4.0.1. Ekstrak file dan salin ke akar repository dengan struktur folder apa adanya. **Jangan unggah arsip ZIP mentah ke repository sebagai pengganti source.**

### Jika belum menerapkan 4.0.0
Gunakan paket ZIP lengkap 4.0.1 pada branch baru. Paket lengkap memuat seluruh kode 4.0.0 plus pembaruan ini. Bandingkan dahulu dengan commit yang sedang digunakan, terutama jika ada patch/kode tambahan setelah arsip sumber diberikan. Jangan menimpa perubahan terbaru secara buta.

### Langkah aman
1. Cadangkan commit/source, data cloud, media, backup resmi SATRIA, dan antrean offline. Pastikan penyimpanan/sinkronisasi selesai.
2. Salin file dari salah satu paket di atas dengan posisi folder tetap. Commit di branch uji.
3. Deploy preview Cloudflare Pages; pertahankan konfigurasi Supabase yang telah ada.
4. Tidak ada migrasi SQL baru, perubahan Edge Function, atau perubahan konfigurasi DB pada 4.0.1. Ini berlaku apabila backend terdahulu sudah berhasil dipasang. Jangan menjalankan ulang SQL historis tanpa kebutuhan.
5. Uji checklist di bawah. Jika lulus, merge/push ke branch produksi dan pastikan Pages menampilkan 4.0.1.
6. Bila masih tampil versi lama, tutup semua tab/PWA SATRIA, buka ulang dan tunggu service worker memuat aset. Jangan hapus data browser bila ada perubahan offline/pending.
7. Jika ditemukan anomali, rollback deployment ke commit sebelumnya; jangan lanjut input data produksi. Tidak ada rollback SQL baru yang diperlukan untuk 4.0.1.

## Checklist UAT wajib sebelum penggunaan penuh

- [ ] Desktop 1440/1280/1024 px pada zoom 100%, mode sidebar lebar/ringkas; seluruh menu dan tabel dapat digunakan, angka panjang tidak terpotong.
- [ ] iPhone/tablet 390/768 px: drawer, pengaturan konteks/akun, pencarian, tombol kembali, mode gelap dan scroll horizontal tabel.
- [ ] Super Admin, Admin OPD, Operator/PPKom, Viewer; menu terlarang tidak muncul, akses tautan langsung di luar OPD/TA tetap ditolak oleh guard/server lama.
- [ ] Pencarian ketika login belum selesai dan setelah keluar/pindah akun: tidak menampilkan paket sesi sebelumnya; setelah baseline siap hasil sesuai filter.
- [ ] Pilih TA/OPD, input RUP, paket, rincian HPS, pemilihan penyedia, monitoring SPSE, kertas kerja JKK, Pusat Dokumen; lakukan pada data uji.
- [ ] Periksa keutuhan data, backup, sinkronisasi antarperangkat, konflik dua operator, dan angka KPI terhadap data sumber.
- [ ] Cetak contoh dokumen A4/landscape dan hasil HPS, bandingkan dengan 4.0.0; sidebar dan header tidak tercetak.
- [ ] PWA offline membuka shell/font yang tercache; data/pending tidak hilang saat update dan reload.

## Status pengujian
Lihat `docs/LAPORAN-UJI-4.0.1.txt`. Uji regresi Node dan pemeriksaan statis lulus, build deterministik tervalidasi. Browser Playwright belum dapat dijalankan karena binary Chromium tidak tersedia. Tampilan akhir, zoom, cascade CSS, dan UAT Supabase/Cloudflare nyata belum terverifikasi. Kandidat rilis ini perlu diuji pada preview/staging sebelum produksi.

Arah pengembangan berikutnya ditetapkan dalam `docs/ROADMAP-4.1-4.5.md`.
