# Kostory Finance — BUILD 01

Fondasi aplikasi pembukuan KEUANGAN PUSAT Kostory: Google login, verifikasi profil pengguna, role Admin/Staff, dashboard awal, PWA shell, dan Firestore Security Rules.

## 1. Prinsip sistem

- Ini pembukuan pusat, bukan pembukuan per cabang.
- BUILD 01 tidak menggunakan `branchId` atau pilihan cabang.
- Semua transaksi bisnis dicatat dalam satu sistem keuangan pusat.
- Jika kelak dibutuhkan, transaksi dapat diberi atribut opsional `sourceBranch` untuk menandai asal cabang tanpa memecah pembukuan pusat.
- Kas Besar dikelola Admin.
- Kas Kecil merupakan satu kas operasional bersama untuk Staff kantor.

## 2. Buat Firebase project baru

Nama yang disarankan: `kostory-finance` (Project ID harus unik; Firebase mungkin meminta variasi).

Project ini harus terpisah dari project Booking/Refund Deposit.

Di Firebase Console:
1. Create project.
2. Add Web App bernama `Kostory Finance`.
3. Copy Firebase config ke `assets/js/firebase.js`.
4. Authentication → Sign-in method → aktifkan Google.
5. Authentication → Settings → Authorized domains: tambahkan `kostory.id` dan domain hosting sementara yang digunakan.
6. Firestore Database → Create database.
7. Firestore → Rules → paste isi `firestore.rules` lalu Publish.

## 3. Buat dokumen pengguna di Firestore

Login masing-masing akun sekali melalui Google agar Firebase Authentication membuat UID. Ambil UID dari Authentication → Users, lalu buat dokumen pada collection `users` dengan document ID persis UID tersebut.

Admin document:
```json
{
  "displayName": "Admin Kostory",
  "email": "paytekat@gmail.com",
  "role": "admin",
  "active": true
}
```

Staff document:
```json
{
  "displayName": "Bibit Wasilah",
  "email": "bibitwasilah@gmail.com",
  "role": "staff",
  "active": true
}
```

PENTING: Buat/ubah dokumen role melalui Firebase Console sebagai bootstrap. Aplikasi tidak menyediakan pendaftaran mandiri atau pengubahan role. Pastikan akun Google yang digunakan benar-benar milik pengguna yang dimaksud.

## 4. Jalankan / deploy

File ini menggunakan Firebase Web SDK melalui CDN dan tidak memerlukan npm atau CLI untuk pengembangan dasar.

Upload seluruh isi folder ke repository GitHub `kostory-finance`. Untuk URL `kostory.id/finance`, hosting harus mengarahkan path `/finance` ke folder aplikasi ini. Jika domain utama saat ini di-host oleh aplikasi lain, gunakan rewrite/proxy yang sesuai agar route lama tidak berubah.

## 5. Batasan BUILD 01

- Belum ada input transaksi.
- Belum ada saldo kas besar/kecil.
- Belum ada laporan laba rugi.
- Belum ada master supplier, konsumen, item, dan kategori.
- Rules menolak akses ke koleksi finance yang belum dibuat; jangan melonggarkan aturan catch-all.
- Dashboard menampilkan status akun dan akses, bukan angka keuangan palsu.

## 6. Verifikasi sebelum dipakai

- Login admin hanya menampilkan role ADMIN.
- Login staff hanya menampilkan role STAFF.
- Akun tanpa dokumen `users/{uid}` ditolak.
- User tidak dapat mengubah role sendiri dari client.
- Staff tidak bisa membaca profil pengguna lain.
- Firestore Rules sudah dipublish sebelum aplikasi dipakai.
