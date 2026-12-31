# SATRIA NEXT — Roadmap 4.1 sampai 4.5

**Disusun 31 Desember 2026**  
**Prinsip:** satu rancangan arsitektur, implementasi vertikal bertahap, satu kali input banyak output.

Status: 4.0.1 adalah kandidat rilis visual. Fitur 4.1–4.5 pada dokumen ini **belum diimplementasikan**. Lanjutkan fase berikutnya setelah checklist UAT fase berjalan lulus, bukan seluruh rilis langsung ke produksi.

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
| 4.1.0 Planning & Preparation Automation | Identifikasi kebutuhan, KAK/spesifikasi, survei, HPS, DPP; pengisian identitas sekali dari Bank RUP/paket, register dokumen persiapan. | Data sumber konsisten pada formulir dan draf; HPS PPK terbedakan dari HPS rincian; tidak ada duplikasi identitas; uji data lama dan dokumen per jenis/metode. |
| 4.2.0 Procurement Workpapers Automation | Reviu DPP, evaluasi, pembuktian, klarifikasi/negosiasi apabila berlaku, BA dan laporan PP; dahulukan PL pekerjaan konstruksi usaha kecil serta JKK perseorangan. | Format dan kriteria sesuai jenis/metode, regulasi dan kewenangan terverifikasi; status gagal/tidak ada penawaran tercatat; uji penawaran, HPS dan hasil evaluasi. |
| 4.3.0 Contract & Handover Management | Kontrak/SPK, progres, addendum, pemeriksaan, BAST, penutupan serta register dokumen kontrak. | Kontrak beridentitas/berversi jelas, relasi paket dan bukti, nilai/tanggal terverifikasi; pengujian siklus kontrak tanpa keputusan legal otomatis. |
| 4.4.0 Compliance & Digital Evidence | Pemeriksaan lintas dokumen, status N/A, rule version, register bukti dan arsip privat digital/fisik, penanda dokumen terdampak perubahan. | Check hasil oleh pejabat, versi aturan dan bukti dapat ditelusuri; Storage privat, validasi tipe/ukuran dan RLS; uji lintas OPD serta cadangan. |
| 4.5.0 Intelligent Audit & Reporting | Audit trail dokumen, versi kontrak/bukti, ringkasan pimpinan, risiko, pemulihan dan ekspor scoped. | Audit aktor dan waktu server, laporan bisa direkonsiliasi, backup database+media dan pemulihan, uji konflik/scope. |

## Strategi kualitas
1. Setelah satu fase selesai, jalankan regression suite, browser smoke desktop/mobile, uji data sintetis dan UAT dua perangkat/akun.
2. Uji staging dengan backend/migrasi yang tepat serta hak akses server; tidak mengandalkan uji HTML atau guard klien saja.
3. Perbarui panduan per akun serta release notes; buat ZIP lengkap dan patch berbasis hash sebelumnya.
4. Promosikan ke produksi setelah pemilik sistem menyetujui hasil UAT. Segera rollback jika ada data/sinkronisasi/perizinan yang anomali.
5. Lanjutkan fase berikutnya dari baseline yang sudah diterima atau commit yang diverifikasi, bukan dari arsip lama.

**Prioritas selanjutnya:** 4.1.0 dan 4.2.0 disiapkan secara arsitektural bersama karena berbagi data induk, tetapi dirilis dan diuji terpisah. Fokus bukan jumlah fitur/template, melainkan data yang benar, output yang sesuai kebutuhan dan alur yang mengurangi beban PP/PPK.
