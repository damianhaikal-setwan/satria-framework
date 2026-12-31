# SATRIA NEXT — Roadmap 4.1 sampai 4.5

**Disusun 31 Desember 2026**  
**Prinsip:** satu rancangan arsitektur, implementasi vertikal bertahap, satu kali input banyak output.

Revisi 31 Desember 2026: 4.0.1 dilaporkan telah di-deploy. 4.1.0 adalah kandidat rilis IDP lokal tahap awal (PDF teks/DOCX/TXT, pembandingan dan verifikasi). OCR/LLM dan arsip persist lintas sesi belum termasuk. 4.1.0 dilaporkan berhasil di-push; 4.2.0 merupakan kandidat mesin pemeriksaan data, reviu dan evaluasi (profil PL konstruksi/JKK serta E-P). Verifikasi hukum, MDP dan UAT masih wajib. 4.3–4.5 masih rencana. Lanjutkan fase berikutnya setelah checklist UAT fase berjalan lulus, bukan seluruh rilis langsung ke produksi.

## Fondasi bersama (dibakukan sebelum 4.1)
- Gunakan ID internal paket, referensi RUP, organisasi, OPD, tahun anggaran, dan source data yang telah ada. Jangan membuat identitas paket baru atau input data yang sama di beberapa modul.
- Tetap bedakan data yang direncanakan, nilai HPS/rincian, hasil penawaran, hasil penetapan, kontrak dan pembayaran; jangan menyamakan status tercatat dengan bukti penetapan yang sah.
- Setiap dokumen atau bukti baru memiliki relasi package_id, versi sumber, jenis/template, status draf/verifikasi, referensi bukti, waktu, dan versi aturan yang relevan. Desain logis sekarang; perubahan tabel/Storage diimplementasikan hanya pada fase yang membutuhkan, secara aditif dan dengan migrasi teruji.
- Gunakan scope server, role/assignment lama, transaksi/Smart Sync, audit dan back-up. Otorisasi UI bukan otorisasi server. Semua akses ekspor/file tunduk pada scope organisasi/OPD/TA.
- Verifikasi regulasi dan contoh dokumen resmi bersama pengguna sebelum menambah aturan/klaim kepatuhan. Dokumen dari SATRIA tetap draf sampai mendapat pemeriksaan/penetapan pejabat yang berwenang.
- Dashboard memproyeksikan data dari modul asli. Checklist yang belum berlaku tidak dianggap kekurangan; tidak membangun workflow persetujuan tambahan tanpa kebutuhan.
- Gunakan design system 4.0.1: tipografi, kontras, hierarki, grid adaptif, status dan tombol kontekstual; cetak A4/landscape tetap independen.

## Urutan pengembangan dan acceptance gate

| Versi | Fitur prioritas | Kriteria penerimaan minimal |
|---|---|---|
| 4.1.0 Intelligent Document Processing | Ekstraksi 14 label dari PDF teks/DOCX/TXT, pembandingan paket, verifikasi, ekspor JSON/CSV; pengisian dua kolom persiapan kosong secara eksplisit sesuai guard. Identitas paket induk dan generator asli tetap. | Data sumber konsisten; HPS PPK terbedakan dari HPS rincian; tidak ada duplikasi identitas; UAT upload, scope akun, data lama, sinkronisasi dan browser. |
| 4.2.0 Intelligent Compliance Engine | Pemeriksaan kelengkapan, reviu DPP, evaluasi, pembuktian, klarifikasi/negosiasi apabila berlaku, BA/laporan PP; dahulukan PL konstruksi usaha kecil dan JKK perseorangan. | Format dan kriteria sesuai jenis/metode, regulasi dan kewenangan terverifikasi; uji penawaran, HPS dan hasil evaluasi. |
| 4.3.0 Intelligent Workflow Automation | Status, penugasan, tenggat, notifikasi, persiapan/pemilihan/kontrak, progres, pemeriksaan/serah terima. | Transisi status, relasi paket, kewenangan, histori dan konflik sinkronisasi tervalidasi; tidak ada keputusan legal otomatis. |
| 4.4.0 Digital Evidence & Audit Intelligence | Register bukti, arsip privat digital/fisik, versi bukti dan dokumen, catatan audit; rencana peningkatan OCR/penyimpanan sumber jika diterima dan uji aman. | Bukti dan versi aturan dapat ditelusuri; Storage privat, validasi tipe/ukuran dan RLS; uji lintas OPD serta cadangan. |
| 4.5.0 Executive Intelligence & Decision Support | Ringkasan pimpinan, laporan, risiko, audit siklus, pemulihan dan ekspor scoped. | Laporan bisa direkonsiliasi, backup database+media dan pemulihan, uji konflik/scope dan transparansi indikator. |

## Strategi kualitas
1. Setelah satu fase selesai, jalankan regression suite, browser smoke desktop/mobile, uji data sintetis dan UAT dua perangkat/akun.
2. Uji staging dengan backend/migrasi yang tepat serta hak akses server; tidak mengandalkan uji HTML atau guard klien saja.
3. Perbarui panduan per akun serta release notes; buat ZIP lengkap dan patch berbasis hash sebelumnya.
4. Promosikan ke produksi setelah pemilik sistem menyetujui hasil UAT. Segera rollback jika ada data/sinkronisasi/perizinan yang anomali.
5. Lanjutkan fase berikutnya dari baseline yang sudah diterima atau commit yang diverifikasi, bukan dari arsip lama.

**Prioritas selanjutnya:** UAT 4.1.0, lalu 4.2.0. Keduanya disiapkan secara arsitektural bersama karena berbagi data induk, tetapi dirilis dan diuji terpisah. Fokus bukan jumlah fitur/template, melainkan data yang benar, output yang sesuai kebutuhan dan alur yang mengurangi beban PP/PPK.
