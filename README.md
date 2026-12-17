# Gambut Kita – Edukasi & Kuis Risiko Kebakaran Gambut

**Konsep terpilih:** digit NIM 8 → *Kuis dan Edukasi Gambut* (UAS Sistem Informasi Kehutanan, Politeknik Pertanian Negeri Samarinda).
Aplikasi statis (HTML + CSS + JavaScript murni), semua perhitungan di peramban, tanpa backend/database/login.

## Cara menjalankan
Buka `index.html` langsung di peramban (data dimuat dari `data/data.js`, jadi tidak perlu server), atau:
`python3 -m http.server` lalu buka http://localhost:8000.
Deploy: impor repositori ke Vercel (Hobby), Framework Preset **Other**, tanpa build command, output directory root.

## Struktur
- `index.html`, `style.css`, `app.js` – aplikasi
- `data/sabangau_sample.csv` – dataset asli dari dosen; `data/data.js` – salinan yang sama dalam bentuk JS (angka koma desimal sudah dikonversi, nilai kosong = `null`)

## Fitur UAS
W1 tabel + grafik dengan data hilang ditandai · W2 interpolasi linier + rata-rata bergerak · W3 uji sembunyikan 10% (RMSE, MAPE, rata-rata 200 percobaan) · W4 regresi linier N hari terakhir, h = 4 · W5 empat kelas risiko dengan aturan transparan dan tindakan · W6 halaman Metodologi · Bonus: ekspor CSV hasil imputasi.

## Ringkasan satu halaman
- **Imputasi terbaik (muka air tanah):** interpolasi linier, RMSE rata-rata ≈ 0,026 m vs rata-rata bergerak ≈ 0,038 m (200 percobaan acak).
- **Aturan risiko:** kelas dasar dari WT (≥ −0,4 Rendah; −0,6 Sedang; −0,8 Tinggi; lebih dalam Ekstrem); +1 kelas bila WT < −0,4 dan kelembapan < 45%; −1 kelas bila hujan 7 hari > 0,05.
- **Keterbatasan:** seluruh WT dalam data < −0,4 m; batas kelas tambahan belum divalidasi lapangan; proyeksi tidak memakai prakiraan cuaca; bukan alat peringatan resmi.

## Tangkapan layar
![halaman mulai](screenshoot/mulai.png)
![halaman data](screenshoot/data.png)
![halaman imputasi](screenshoot/imputasi.png)
![halaman risiko](screenshoot/risiko.png)
![halaman kuis](screenshoot/kuis.png)
![halaman metodologi](screenshoot/metodologi.png)

## Sumber & pustaka
Mahdiyasa et al. (2025) *Ecological Informatics* doi:10.1016/j.ecoinf.2025.103532 · Taufik et al. (2022) *Agricultural and Forest Meteorology* · peatfr (github.com/mellygsln/peatfr), hanya rujukan konsep, tanpa menyalin kode · Syam'ani (2025) *Pemrosesan Citra Penginderaan Jauh Berbasis Python dan Google Earth Engine Vol. 1*, ULM Press · PP No. 57 Tahun 2016. Tidak ada pustaka eksternal; grafik SVG buatan sendiri. Dibantu alat AI.
