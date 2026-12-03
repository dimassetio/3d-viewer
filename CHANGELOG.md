# Perubahan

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
