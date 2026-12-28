# SATRIA NEXT 4.0.0 — Integrated Package Workspace
**Tanggal rilis kandidat:** 28 Desember 2026  
**Basis:** ZIP SATRIA terbaru yang diberikan pengguna (3.0.59.63); SHA-256 arsip sumber `c416c35494e8edbb516ffa205bb65fa0b871f34d6482bb67cc74838e5e0959bc`.

## Perubahan dan cara pakai

### 1. Ringkasan Utama — Command Center Pengadaan
- Pilih tahun anggaran dan OPD pada header sebagaimana biasa. Ringkasan baru membaca paket aktif yang berada dalam filter dan cakupan akun. Pada mode cloud, data baru tidak ditampilkan sebelum autentikasi dan baseline selesai dimuat.
- Empat KPI utama: paket aktif, alokasi pagu paket (bukan total pagu RUP unik), HPS rincian yang tercatat, paket dengan saran tindak lanjut. Diagram donat merangkum status; bar tahapan menghitung indikator yang tercatat saja.
- Penetapan E-Purchasing yang lolos pemeriksaan aplikasi dan nilai kontrak SPSE bernomor kontrak dipisahkan agar tidak dianggap nilai identik.
- Prioritas kerja menautkan ke isian sumber. Peringatan menggunakan catatan jadwal, kontrak dan kendala SPSE yang sudah ada, bukan pengambilan data langsung dari SPSE.
- Dashboard lama tetap tersedia di bawah Command Center. Gunakan Bank RUP, Keuangan & Kontrak, Executive Briefing, SATRIA 360°, Laporan dan Analisis seperti sebelumnya. Tombol Cari menu membuka pencarian menu yang telah ada.

### 2. Ruang Kerja Paket 360°
Menu **Ruang Kerja Paket** → cari nama, RUP atau OPD → pilih jalur/status → buka paket.
- Identitas paket, pagu, HPS, indikator data dan referensi bukti tampil dalam satu konteks.
- Perencanaan, persiapan, pemilihan, kontrak dan serah terima menampilkan keberadaan catatan berdasarkan jalur. **Belum tercakup** berarti indikator tidak dihitung; bukan data salah atau proses gagal.
- Jika ada isian yang belum tercatat, SATRIA menunjukkan saran pekerjaan berikutnya. Tombol Lanjutkan / Buka modul mengarahkan ke modul asli. Pada JKK, biaya tetap menggunakan kertas kerja JKK yang sudah ada, bukan salinan.
- Gunakan **Pusat Dokumen** langsung dari paket. Catatan/bukti, data asli paket, dan analitik lama tetap dapat diakses.
- Angka kelengkapan = jumlah indikator tercatat dibagi indikator yang berlaku, bukan persentase penyelesaian resmi. Status pembayaran atau serah terima yang tercatat tidak mengesahkan seluruh proses.

### 3. Pusat Dokumen
Menu **Pusat Dokumen** → pilih paket → pilih kelompok dokumen → buka generator.
- E-Purchasing: 15 jenis dokumen yang sebelumnya sudah didukung, memakai pemeriksaan isian yang tersedia.
- Pengadaan Langsung Jasa Konsultansi Konstruksi yang terkonfirmasi: 10 keluaran dari kertas kerja JKK; buka tahap Dokumen di modul tersebut untuk cetak.
- Jalur SPSE lain: daftar model sesuai kebijakan aplikasi lama; buka generator yang tersedia atau tinjau dokumen resmi. Jangan gunakan model E-Purchasing pada tender atau metode yang belum dikenali.
- Pusat Dokumen bukan repositori berkas baru dan tidak menerbitkan, menyimpan, menandatangani atau menetapkan dokumen. Semua pencetakan/pemeriksaan final berlangsung di modul lama. Isian dasar terisi bukan pengesahan atau verifikasi kepatuhan.

### 4. Prinsip SIMO dan batas rilis
- Tidak ada formulir duplikat, perubahan struktur tabel Supabase, perubahan Edge Function, impor data, akun baru, atau migrasi SQL baru dalam 4.0.0. Layanan dan kebijakan RLS versi dasar tetap berlaku.
- Modul baru membaca model paket, RUP, rincian harga, JKK, hasil pemilihan, monitoring dan bukti yang sudah tersedia. Perubahan bisnis dilakukan pada modul sumber dengan hak akses lama.
- Dokumen lama, perhitungan, alur persetujuan dan audit trail lama tidak diganti. Tidak menambah persetujuan berjenjang dan tidak mengubah aturan pengadaan.
- Lifecycle tahap kontrak/serah terima belum mencakup seluruh administrasi E-Purchasing; profil monitoring PL lama juga tidak mencakup tahap serah terima. Model baru tidak mengarang BAST/kontrak, atau status resmi SPSE.
- Tampilan responsif dan tema terang/gelap dirancang di CSS. Belum tervalidasi di browser nyata (lihat QA). Ini kandidat rilis, bukan sertifikasi kepatuhan atau produk yang sudah di-deploy.

## Panduan pembaruan
**Gunakan patch apabila repository GitHub Anda berasal dari ZIP sumber yang tepat.** Jika ada commit baru sejak ZIP tersebut, jangan menimpa perubahan: bandingkan dan gabungkan dahulu. Arsip lengkap untuk backup, pengujian lokal, atau repository baru. Jangan gunakan keduanya berurutan pada aplikasi yang sama.

1. Cadangkan source GitHub/branch yang berjalan sekarang; catat commit sebelumnya. Cadangkan database/arsip cloud dan media di Supabase dengan fasilitas yang sesuai dan aman. Simpan juga backup resmi SATRIA dari akun berwenang dan pastikan perubahan lokal tersinkron tanpa konflik.
2. Ekstrak arsip patch. Salin semua file dari akar ZIP ke akar repository, pertahankan struktur folder (`frontend/`, `tools/`, `docs/`), jangan upload ZIP mentah. Periksa diff; pastikan file CSS/JS baru, `index.html`, `sw.js`, `manifest.json` dan build manifest ikut.
3. Commit pada branch uji, lakukan push ke GitHub, dan gunakan preview/staging Cloudflare Pages. Pertahankan konfigurasi Supabase yang telah digunakan; jangan mengganti URL, anon key atau scope. Jangan taruh service-role key pada frontend.
4. Tidak ada migrasi SQL atau deploy Edge Function baru untuk versi ini. **Syaratnya backend versi sebelumnya sudah benar-benar terpasang dan berjalan.** Jangan jalankan kembali migrasi historis dari ZIP lengkap secara sembarang.
5. Uji checklist di bawah dengan akun dan paket uji. Setelah semua lolos, gabungkan perubahan ke branch produksi dan tunggu Cloudflare berhasil membangun. Pastikan versi header/footer 4.0.0 dan kedua menu baru muncul. Bila PWA masih memuat versi lama, tutup seluruh tab/instans PWA, buka kembali dan muat ulang setelah memastikan tidak ada data lokal yang belum tersinkron. Jangan hapus penyimpanan browser saat terdapat perubahan pending.
6. Bila ditemukan masalah, jangan melanjutkan penggunaan transaksi produksi. Kembalikan deployment/commit sebelumnya; verifikasi kembali login, scope, sinkronisasi dan data. Tidak perlu rollback SQL khusus untuk rilis ini karena tidak menambah SQL.

## Checklist UAT (staging; gunakan data uji)
- [ ] Super Admin, Admin OPD, Operator/PPKom serta Viewer yang tersedia dapat masuk dan menemukan ringkasan, Ruang Kerja Paket dan Pusat Dokumen.
- [ ] Operator OPD A tidak melihat paket OPD B/TA di luar assignment; uji tautan langsung paket yang tidak diizinkan, keluar akun lalu masuk akun lain, sesi belum siap, dan reload.
- [ ] KPI dibandingkan dengan sumber paket dan filter; paket diarsipkan tidak ikut, paket dibatalkan terpisah. Jumlah pagu paket tidak disamakan dengan pagu RUP unik.
- [ ] Klik saran pekerjaan pada paket E-P, PL barang/jasa lainnya, JKK dan tender; pastikan paket dimuat benar, bukan paket pertama/yang terakhir dibuka.
- [ ] Pusat Dokumen menampilkan jenis sesuai konteks; uji rancangan DPP, BA, HPS/negosiasi dan satu dokumen JKK menggunakan generator asli. Cetak A4 dan periksa isi.
- [ ] Lakukan alur input paket, rincian/HPS, survei dan penawaran pada paket uji; pastikan perubahan terlihat di dashboard setelah tersimpan/disinkron; cek daftar Bank RUP, monitoring SPSE, laporan, backup dan pemulihan sesuai izin.
- [ ] Uji dua operator dengan data uji, perubahan terpisah dan konflik pada paket sama; periksa data akhir dan status sync.
- [ ] Uji layar desktop, iPhone/mobile, zoom 100%, mode terang/gelap, sidebar, navigasi kembali, reload, PWA cache dan pencetakan; khusus tampilan baru, pastikan tidak ada teks terpotong/overflow.

## Bukti QA lokal
Lihat `docs/LAPORAN-UJI-4.0.0.txt`. Uji Node terpilih **30/30 lulus** (termasuk scope, session race, sync, dokumen, HPS/penawaran, perhitungan JKK, cache dan pengujian baru ruang kerja). Build 112 aset frontend lulus; syntax check skrip frontend/SW lulus. Browser smoke baru disediakan tetapi tidak bisa berjalan di lingkungan ini karena binary Chromium sebenarnya tidak terpasang. Belum menguji Supabase, Cloudflare Pages atau RLS staging/produksi nyata.
