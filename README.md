# Forma — 3D Viewer

Viewer `.3mf`, `.stl`, dan `.obj` lokal menggunakan Next.js App Router, TypeScript, Tailwind CSS, dan Three.js. Upload diproses di memori browser; tidak ada backend upload atau akun. Riwayat file di browser bersifat opsional.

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

- Klik **Upload model**, **Pilih file model**, atau tarik satu file ke viewport. Maksimum 50 MB per file dan 200 MB isi arsip setelah dekompresi.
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

File upload dibaca melalui `File.arrayBuffer()`, bukan dikirim lewat HTTP. Hanya tombol model contoh yang mengambil aset bawaan dari server lokal. Referensi resource eksternal pada model diblokir. Tidak ada analytics, font eksternal, atau localStorage. IndexedDB digunakan hanya untuk file yang Anda pilih untuk disimpan secara lokal. Tautan dokumentasi hanya terbuka saat diklik.

WebGL2 dan akselerasi hardware diperlukan. File kompleks dapat membutuhkan waktu meskipun dekompresi dan parsing loader dilakukan di worker; pembuatan resource GPU dan decoding tekstur tetap memerlukan pekerjaan di browser. Batas ukuran bukan jaminan performa untuk semua geometri. Bila koneksi grafis hilang, muat ulang halaman dan buka kembali file.

## Struktur

- `src/components/viewer.tsx`: antarmuka, status file, dan kontrol pengguna.
- `src/lib/viewer-engine.ts`: scene, kamera, interaksi, inspeksi, capture, dan cleanup resource.
- `src/lib/model.ts`, `src/workers/model.worker.ts`: validasi, parsing lintas format, dan transfer model.
- `src/lib/history.ts`: riwayat file asli dalam IndexedDB.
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


### Format, pemuatan, exploded view, dan riwayat (Rilis 3)

3MF menggunakan satuan dari file. STL ASCII/binary dan OBJ menggunakan asumsi awal mm; koreksi ke cm atau inci melalui panel satuan file. Koreksi ini memuat ulang file asli dan mereset perubahan preview. Sumbu Z dianggap arah atas untuk ketiga format. OBJ mendukung mesh dan vertex color; paket MTL/tekstur eksternal tidak dimuat. Gunakan pewarnaan per objek bila dibutuhkan.

Parsing dan dekompresi berjalan dalam Web Worker dengan adapter XML, termasuk material dan tekstur tertanam 3MF. Status pemuatan menampilkan tahapan aktual, bukan persentase perkiraan. **Batalkan pemuatan** menghentikan worker dan menjaga model lama. Batas file tetap 50 MB dan dekompresi arsip 200 MB.

**Exploded view** memisahkan mesh secara visual tanpa mengubah file atau dimensi aslinya. Slider membutuhkan minimal dua objek. Reset mengembalikan posisi awal secara tepat. Pengukuran baru dinonaktifkan dan marker disembunyikan selama exploded view aktif; kembali ke posisi awal untuk mengukur.

**Simpan di perangkat ini** default nonaktif dan menyimpan file asli setelah pemuatan berhasil. Gunakan riwayat lokal untuk membuka kembali setelah refresh, hapus satu file, atau hapus semua. Konten sama dideduplikasi. Warna, ukuran satuan STL/OBJ, pengukuran, dan pengaturan preview tidak ikut disimpan. Penyimpanan penuh atau diblokir tidak menghalangi preview.


### Perbandingan dua model (Rilis 4)

Klik **Bandingkan dua model** untuk membuka slot A dan B. Klik viewport atau tombol **Model A/B** untuk memilih slot aktif; panel bersama mengendalikan slot tersebut. File dapat berbeda format. Error atau pembatalan satu slot tidak mengganti model pada slot lainnya.

**Sinkronkan kamera** aktif secara default. Orbit, pan, zoom, dan tampak kamera berlaku ke kedua viewport, dengan ukuran fisik tetap dalam mm. **Fit kedua model** membingkai bounding box gabungan tanpa menormalkan ukuran model secara terpisah. Nonaktifkan sinkronisasi untuk navigasi independen. Ringkasan menampilkan dimensi, jumlah objek, dan segitiga kedua file; belum menghitung selisih/deformasi permukaan otomatis.

**Simpan perbandingan PNG** menghasilkan satu gambar dua viewport dengan nama model A/B. Tombol PNG pada panel aktif juga mengekspor kedua viewport selama mode perbandingan. Pengaturan warna, clipping, visibilitas, exploded view, dan pengukuran tetap independen. Pada layar kecil viewport ditumpuk; panel aktif dapat dibuka melalui tombol panel pada masing-masing slot.

Kembali ke satu model mempertahankan slot A dan menutup slot B. File asli dalam riwayat lokal tidak ikut dihapus.

## Status verifikasi rilis

Setiap rilis memiliki commit terpisah dan telah diperiksa dengan TypeScript, tes offline terkait, serta build produksi. Tes mencakup parser worker sebenarnya, tekstur tertanam 3MF, format STL/OBJ, material bersama, clipping, picking dan kontrol kamera dengan renderer uji, IndexedDB, exploded view, rasio skala perbandingan, serta komposisi/encoding PNG. Renderer uji tidak menggunakan GPU. Pengujian visual WebGL desktop/mobile dan capture GPU aktual masih memerlukan akses browser ke origin lokal; izin browser Codex untuk origin tersebut saat implementasi diblokir.
