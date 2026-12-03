# Forma — 3D Viewer

Viewer `.3mf` lokal menggunakan Next.js App Router, TypeScript, Tailwind CSS, dan Three.js. Upload diproses di memori browser; tidak ada backend upload, akun, database, atau riwayat file.

## Menjalankan

Gunakan Node.js 20.9 atau lebih baru (proyek dibuat dengan Node.js 24) dan npm.

```powershell
npm ci
npm run dev
```

Buka alamat lokal yang tercetak di terminal, biasanya http://127.0.0.1:3000. Jika port tersebut terpakai:

```powershell
npm run dev -- --port 3006
```

Build dan jalankan versi produksi:

```powershell
npm run typecheck
npm test
npm run build
npm start
```

`npm test` memerlukan Node.js 24 untuk menjalankan modul TypeScript secara langsung. Tes offline memeriksa parsing kedua model, konversi satuan, transform komponen, file rusak/kosong, pembacaan berulang, serta disposal resource; tes ini tidak menggantikan pengujian WebGL dan interaksi visual di browser.

## Menggunakan viewer

- Klik **Upload model**, **Pilih file 3MF**, atau tarik satu file ke viewport. Maksimum 50 MB per file dan 200 MB isi arsip setelah dekompresi.
- Klik **Coba model contoh** untuk membuka salinan `spiral_book_stand_A1.3mf` yang disertakan. Berkas asli di root tidak diubah.
- Putar kamera dengan klik kiri + geser; geser dengan klik kanan + geser; zoom dengan scroll atau tombol tengah mouse.
- Pada layar sentuh: satu jari untuk putar, dua jari untuk geser, dan pinch untuk zoom.
- **Fit** membingkai ulang seluruh model dari arah kamera saat ini; **Reset kamera** mengembalikan perspektif awal.
- Pilihan **3D / D / A / S** membuka perspektif, depan, atas, dan samping.
- Tombol grid dan wireframe mengganti tampilan tanpa mengubah geometri.
- Ikon mata di daftar objek menyembunyikan atau menampilkan mesh. Panel tetap dapat digunakan ketika semua objek disembunyikan.
- Di layar kecil, tombol panel di sudut kanan atas membuka informasi dan daftar objek.

Model baru menggantikan model aktif setelah berhasil dibaca. Jika pembacaan gagal, model sebelumnya tetap tersedia. Refresh halaman menghapus model aktif dari memori; pilih kembali file untuk membukanya.

## Dukungan format dan privasi

### Seleksi dan warna (Rilis 1)

Klik model atau tombol objek pada panel untuk memilih mesh. Highlight hijau tidak mengubah material. Gunakan **Fokus objek**, **Isolasi objek**, atau **Tampilkan semua** untuk memeriksa bagian model. Ubah warna melalui color picker, kode HEX enam digit, atau palet. Warna solid menggantikan tampilan tekstur/vertex color pada objek terpilih; **Reset warna objek** mengembalikan material asli termasuk teksturnya. **Reset semua warna** memulihkan seluruh model. Perubahan warna tidak ditulis ke file 3MF dan hilang ketika file diganti atau halaman di-refresh.

### Inspeksi dan PNG (Rilis 2)

**Ukur dua titik** mengganti klik seleksi menjadi pemilihan titik permukaan. Pilih dua titik untuk membuat jarak lurus 3D; orbit dan zoom tetap dapat digunakan. Ubah satuan melalui mm/cm/in dan hapus seluruh pengukuran melalui panel. Pergantian model menghapus pengukuran sebelumnya. Dimensi objek terpilih mengikuti satuan tampilan.

**Potongan melintang** menyediakan sumbu X/Y/Z model asli, slider posisi, balik arah, dan reset. Permukaan potongan belum diberi penutup. Picking melewati permukaan yang terpotong. **Simpan gambar PNG** mengunduh viewport pada resolusi canvas, termasuk warna, grid, potongan, dan marker/label ukur. Panel aplikasi tidak ikut tersimpan.

Geometri, komponen, dan material dibaca oleh `ThreeMFLoader` resmi Three.js. Dukungan ekstensi material/tekstur mengikuti versi loader yang dikunci di `package-lock.json`; tidak semua ekstensi 3MF didukung. Metadata slicing, pengaturan printer, supports, dan G-code Bambu Studio tidak disimulasikan. Aplikasi tidak mengedit atau mengekspor model.

Sumbu Z model dikonversi ke arah atas viewer. Dimensi ditampilkan dalam mm dengan urutan sumbu model X × Y × Z, berdasarkan bounding box hasil transform komponen. Daftar objek menunjukkan mesh hasil loader, termasuk instance komponen. Jumlah segitiga adalah total mesh, termasuk objek tersembunyi.

File upload dibaca melalui `File.arrayBuffer()`, bukan dikirim lewat HTTP. Hanya tombol model contoh yang mengambil aset bawaan dari server lokal. Referensi resource eksternal pada model diblokir. Tidak ada analytics, font eksternal, localStorage, atau IndexedDB. Tautan dokumentasi hanya terbuka saat diklik.

WebGL2 dan akselerasi hardware diperlukan. File kompleks dapat membutuhkan waktu karena dekompresi dan parsing loader dilakukan di thread browser. Batas ukuran bukan jaminan performa untuk semua geometri. Bila koneksi grafis hilang, muat ulang halaman dan buka kembali file.

## Struktur

- `src/components/viewer.tsx`: antarmuka, status file, dan kontrol pengguna.
- `src/lib/viewer-engine.ts`: validasi, parsing 3MF, scene, kamera, dan cleanup resource.
- `src/app/globals.css`: tata letak responsif dan tema gelap.
- `public/models` dan `public/images`: salinan aset contoh.

## Pemeriksaan manual

1. Buka contoh; pastikan model tegak dan tidak terpotong kamera.
2. Coba orbit, pan, zoom, Fit, reset, semua sudut pandang, grid, dan wireframe.
3. Sembunyikan semua objek lalu tampilkan lagi dari panel.
4. Upload file valid yang sama beberapa kali, lalu model lain.
5. Coba ekstensi salah, arsip rusak, file kosong, dan 3MF tanpa mesh. Model lama harus tetap tersedia.
6. Resize halaman dan uji panel di layar mobile. Refresh harus kembali ke kondisi belum ada model.
7. Periksa Network browser: upload file tidak menghasilkan request pengiriman file.
