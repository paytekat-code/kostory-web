# KOSTORY ONLINE BOOKING — BUILD 01

Aplikasi booking Kostory mobile-first. Frontend menggunakan HTML, CSS, JavaScript ES Modules dan Firebase Web SDK.

## Isi folder

- `index.html` — formulir booking 4 langkah untuk calon penghuni.
- `admin.html` — login dan dashboard admin.
- `css/style.css` — seluruh styling responsive.
- `js/firebase.js` — konfigurasi Firebase, nomor WhatsApp admin, teks ketentuan.
- `js/booking.js` — validasi, simpan Firestore, buka WhatsApp.
- `js/admin.js` — daftar/detail booking, status, generate dan upload PDF.
- `firestore.rules` — aturan keamanan Firestore.
- `storage.rules` — aturan keamanan Firebase Storage.

## 1. Konfigurasi Firebase

1. Buka https://console.firebase.google.com/
2. Pilih proyek Firebase Kostory.
3. Buka Project settings > General > Your apps.
4. Buat/ambil konfigurasi aplikasi Web.
5. Salin konfigurasi ke `js/firebase.js`, ganti semua nilai `GANTI_...`.
6. Isi `ADMIN_WHATSAPP` dengan nomor admin format internasional tanpa tanda plus, contoh `62812xxxxxxxx`.
7. Ubah `BOOKING_TERMS`, `RESIDENCE_RULES`, dan `TERMS_VERSION` dengan dokumen resmi Kostory sebelum dipublikasikan.

Firebase Web API key bukan password. Keamanan data wajib ditegakkan melalui Firebase Security Rules, bukan dengan menyembunyikan API key.

## 2. Aktifkan layanan Firebase

Di Firebase Console:
- Authentication > Sign-in method > aktifkan Email/Password.
- Authentication > Users > Add user untuk setiap admin.
- Firestore Database > Create database.
- Storage > Get started.

Buat database Firestore dan bucket Storage di proyek yang sama.

## 3. Pasang Rules

- Salin isi `firestore.rules` ke Firestore Database > Rules.
- Ganti `GANTI_EMAIL_ADMIN_1` dan `GANTI_EMAIL_ADMIN_2` dengan email admin yang benar. Hapus baris email kedua jika tidak digunakan.
- Salin isi `storage.rules` ke Storage > Rules dan ganti email admin dengan email yang sama.
- Publish kedua rules.

Rules contoh ini mengizinkan publik membuat pengajuan baru dengan validasi dasar, tetapi hanya email admin yang tercantum yang dapat membaca/mengubah data. Untuk produksi, pertimbangkan App Check, pembatasan spam/rate-limit melalui backend, dan validasi server-side yang lebih ketat.

## 4. Upload ke GitHub

Upload seluruh isi folder ini ke root repository GitHub. Pastikan struktur tetap:

```text
/
├── index.html
├── admin.html
├── firestore.rules
├── storage.rules
├── README.md
├── css/
│   └── style.css
└── js/
    ├── firebase.js
    ├── booking.js
    └── admin.js
```

Untuk pengujian, jalankan melalui hosting HTTP/HTTPS (misalnya Firebase Hosting atau GitHub Pages). ES Modules tidak berjalan baik jika halaman dibuka langsung dengan `file://`.

## 5. Alur calon penghuni

1. Isi halaman Identitas.
2. Isi Informasi Kost.
3. Isi Kontak Keluarga.
4. Centang dua persetujuan.
5. Klik Kirim Booking via WhatsApp.
6. Aplikasi mencoba menyimpan dokumen ke Firestore terlebih dahulu.
7. Jika berhasil, WhatsApp terbuka dengan pesan yang sudah terisi. Calon penghuni tetap menekan Send di WhatsApp.
8. Jika Firestore gagal, WhatsApp tidak dibuka dan pengguna melihat pesan error.

ID dokumen Firestore dipakai sebagai nomor pengajuan unik. Data yang tersimpan mencakup identitas, kost, kontak keluarga, status, persetujuan, versi ketentuan, dan waktu persetujuan dari perangkat.

## 6. Dashboard admin

Buka `admin.html`, login dengan akun Firebase Authentication admin. Dashboard menampilkan daftar pengajuan, pencarian, filter cabang/status, detail, perubahan status, tombol WhatsApp, dan pembuatan PDF.

PDF dibuat dan diunduh di perangkat admin, lalu diunggah ke Firebase Storage. URL PDF disimpan ke dokumen booking. Untuk mengirim PDF lewat WhatsApp, admin perlu melampirkan file yang sudah diunduh secara manual. Browser tidak mengizinkan situs melampirkan file secara otomatis ke chat WhatsApp biasa.

## 7. Catatan sebelum go-live

- Isi nomor WhatsApp admin.
- Ganti teks contoh syarat booking dan peraturan tinggal dengan versi resmi yang disahkan Kostory.
- Ganti daftar email admin di kedua Rules.
- Uji booking percobaan dari HP dan pastikan dokumen masuk Firestore.
- Uji login admin, baca data, update status, generate PDF dan upload Storage.
- Pastikan domain hosting terdaftar di Firebase Authentication > Settings > Authorized domains.
- Pastikan nomor admin benar dan dapat menerima pesan WhatsApp.

## 8. Batasan BUILD 01

- Satu nomor WhatsApp admin pusat; routing nomor berbeda per cabang belum dibuat.
- Belum ada pemeriksaan ketersediaan kamar secara real-time.
- Belum ada pembayaran online.
- PDF merupakan ringkasan data dan teks ketentuan yang dikonfigurasi di `firebase.js`; sesuaikan isi ketentuan resmi sebelum dipakai.
- Persetujuan dicatat sebagai checkbox dan timestamp perangkat, bukan tanda tangan digital tersertifikasi.
- Email admin yang diizinkan di Rules harus diganti sebelum aplikasi dipublikasikan.
