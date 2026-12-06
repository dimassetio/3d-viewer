# Perubahan

## 1.5.4 — Mode tabrakan dinonaktifkan

- Mode tabrakan dimatikan dan dihapus dari panel karena berat di perangkat yang lebih lemah. Model kini bisa saling menembus saat digeser.
- Struktur BVH tidak lagi dibangun saat model dimuat. Kode lengkap diarsipkan pada tag git `archive/collision-mode`.

## 1.5.3 — Model bawaan V1 dan V2

- Spiral Book Stand V1 dan V2 tersedia sebagai model contoh (viewer tunggal dan ruang rakit: V1+V1, V2+V2, V1+V2).
- "Cari sambungan otomatis" kini memilih pasangan bidang berlawanan terbesar, sehingga alas kaki V2 tidak salah dipilih.
- Tes rakit mencakup V1 dan V2: cari otomatis, tempel tanpa tabrakan, lepas 60 mm.

## 1.5.2 — Pemilihan bidang sambung lebih aman

- Bidang kecil pada permukaan melengkung ditolak sebagai bidang sambung, sehingga "Tempelkan" tidak lagi menyatukan dua titik di tengah tabung.
- Bidang yang akan dipilih disorot saat kursor bergerak; abu-abu berarti terlalu kecil.
- "Cari sambungan otomatis" menandai ujung datar unit sambung (pangkal pin di A, mulut soket di B).
- "Tempelkan" menyisakan celah 0,05 mm agar bidang yang berimpit tidak dianggap tabrakan oleh mode tabrakan.
- Tes engine: pin duduk di soket tanpa tabrakan, lalu "Lepaskan" menjauhkan tepat 60 mm.

## 1.5.1 — Fitur perbandingan dihapus

- Mode "Bandingkan dua model" (slot A/B terpisah, kamera tersinkronisasi, PNG gabungan) dihapus; kebutuhan dua model dalam satu ruang kini dilayani mode "Rakit dua model".
- Kode pendukung (sinkronisasi kamera, komposisi PNG gabungan, gaya CSS) dan tes terkait ikut dihapus; `comparison.ts` diganti nama menjadi `view-utils.ts`.

Validasi: TypeScript dan 34 tes offline.

## 1.5.0 — Ruang rakit

- Mode "Rakit dua model": dua model dalam satu scene dengan kamera bersama; model A dan B diberi warna dasar berbeda.
- Geser dan putar model terpilih dengan gizmo, dengan langkah gerak opsional (1/5/10 mm dan 15°).
- Pilih bidang sambung pada tiap model (bidang datar dideteksi otomatis, titik tengahnya dipakai sebagai jangkar). "Tempelkan" menyatukan kedua bidang dengan rotasi terkecil; "Lepaskan" menggeser model menjauh sepanjang normal bidang.
- Status Menempel/Terpisah dengan jarak jangkar; tidak ada deteksi tabrakan antar-geometri, simulasi ini visual.
- Tombol "Muat 2 unit sambung contoh" membuka `spiral_book_stand_A1_3arch_link.3mf` pada A dan B.
- Tes membuktikan bahwa dua unit sambung bertemu pada jarak rantai rancangan (0,5 mm) dengan pin berhenti 0,6 mm sebelum dasar soket.
- Tes membaca model dari `public/models/` sehingga repositori mandiri.

Validasi: TypeScript, tes offline, dan uji manual di browser (muat contoh, pilih bidang, tempel, lepas).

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
