# Hotfix Bank RUP / Sampah (basis 3.0.59.63)

- Snapshot admin lama tanpa `rupBank` tidak lagi mempertahankan Bank RUP browser sebelumnya. Array yang tidak valid ditolak.
- Arsip RUP baru dilaporkan sukses setelah snapshot server mencapai versi transaksi dan ID yang diarsipkan tidak lagi aktif.
- Migrasi baru mencegah ID RUP aktif sekaligus berada dalam Sampah yang belum dipulihkan. Pemeriksaan ditunda hingga akhir transaksi agar RPC pemulihan resmi tetap dapat berjalan. Tidak ada perubahan hak akses, persetujuan berjenjang, atau hapus permanen.
- Cache PWA diganti dan manifest build diperbarui.

## Pemasangan
1. Backup database. Pada staging, pastikan migrasi sebelumnya telah terpasang hingga `20261112030000_satria_recovery_order_integrity.sql`.
2. Jalankan `supabase/validation/rup_trash_overlap_readonly.sql`. Jika ada hasil, hentikan pemasangan produksi sampai konflik diperiksa; jangan hapus data otomatis. Konflik lama dapat memblokir perubahan Bank RUP sampai direkonsiliasi.
3. Terapkan `supabase/migrations/20261113000100_satria_rup_trash_exclusivity.sql` di staging. Uji arsip RUP tanpa relasi paket, refresh, sinkronisasi ulang ID yang diarsipkan (harus ditolak), pemulihan (harus berhasil), serta akses lintas OPD. Uji juga bahwa RUP yang masih terhubung paket tetap terlindungi.
4. Setelah staging lulus, terapkan migrasi produksi dan deploy aset frontend dari ZIP. Muat ulang aplikasi saat online.

## Batas
Tidak mengubah pemisahan Paket Pengadaan dan Bank RUP. Tidak menghapus otomatis data lama yang konflik atau RUP baru dengan ID berbeda. Pengujian Node lokal dan build dilakukan; PostgreSQL/Supabase live tidak diuji dalam lingkungan ini.
