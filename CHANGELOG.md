# Perubahan

## 1.4.1 — Audit setelah empat rilis

- Reset warna memproses material objek terkait tanpa mengulang seluruh model, sehingga reset semua warna tidak lagi melakukan pemindaian kuadratik.
- Pergeseran bidang section tidak memicu invalidasi shader bila konfigurasi shader tetap sama.
- Tes integrasi loader asynchronous memverifikasi pembacaan file, penghentian worker saat batal, pencegahan hasil lama, dan pemuatan ulang setelah pembatalan.

Validasi: TypeScript, 31 tes offline, dan build produksi. Verifikasi visual WebGL/browser masih menunggu izin origin lokal.

## 1.4.0 — Rilis 4

- Mode perbandingan Model A/B, slot aktif, dan satu panel inspeksi untuk slot terpilih.
- Kamera tersinkronisasi secara default, navigasi independen opsional, dan fit gabungan yang mempertahankan skala fisik kedua model.
- Dimensi, objek, dan segitiga kedua model ditampilkan berdampingan; tidak menghitung deviasi permukaan otomatis.
- Warna, seleksi, pengukuran, section, exploded view, riwayat, error, dan pembatalan tetap terpisah per slot.
- PNG gabungan kedua viewport dengan label nama model; layout bertumpuk pada perangkat kecil.

Validasi: TypeScript, 26 tes offline parser/state/kamera/komposisi PNG, dan build produksi. Uji visual desktop/mobile, interaksi WebGL, dan hasil capture GPU masih tertunda karena izin browser localhost.

## 1.3.0 — Rilis 3

- STL ASCII/binary dan OBJ dengan satuan sumber yang dapat dikoreksi; seluruh format memakai fitur inspeksi yang sama.
- Parsing 3MF/STL/OBJ di worker, adapter XML namespace, transfer tekstur tertanam, tahapan pemuatan, dan pembatalan.
- Riwayat file asli di IndexedDB, opt-in, deduplikasi, buka ulang, hapus satu/semua, dan penanganan kegagalan penyimpanan.
- Exploded view reversibel dan non-kumulatif; pengukuran menggunakan dimensi asli dan hanya dibuat pada posisi normal.
- Tes worker sungguhan mencakup model pengguna serta material tekstur dengan namespace.

Validasi: TypeScript, tes lintas format/worker/IndexedDB/exploded view, dan build produksi. Verifikasi visual tetap menunggu izin browser localhost.

## 1.2.0 — Rilis 2

- Ukur dua titik permukaan, marker dan garis jarak 3D, hapus pengukuran, dan konversi mm/cm/inci.
- Dimensi objek terpilih dan potongan melintang sumbu model X/Y/Z, posisi, balik arah, dan reset tanpa mengubah geometri.
- Picking mengabaikan bagian terpotong; material dan wireframe tetap dapat dikombinasikan dengan clipping.
- Ekspor PNG viewport dengan warna, grid, section, dan penanda pengukuran; render dilakukan tepat sebelum capture.

Validasi: TypeScript, tes offline pengukuran/clipping/material, dan build produksi. Pengujian interaksi WebGL/capture aktual masih menunggu izin browser localhost.

## 1.1.0 — Rilis 1

- Pilih mesh dari viewport atau daftar objek; klik berbeda dari drag kamera.
- Highlight seleksi terpisah dari material, fokus objek, isolasi, dan tampilkan semua.
- Color picker, input HEX, palet, reset per objek, dan reset seluruh warna.
- Override material per mesh menjaga objek yang berbagi material tetap independen; material dan tekstur asli dapat dipulihkan.
- ID mesh deterministik dan pengujian state/material.

Validasi: TypeScript, 10 tes offline, dan build produksi lulus. Pengujian visual browser tertunda karena kebijakan izin origin localhost di browser Codex.
