# Kostory PMS — BUILD 01.1 (root-route layout)

## Penempatan
Upload isi folder ZIP ke root repository `kostory-web`, bukan ke dalam folder `kostory-pms/`.
Jangan menghapus folder lama `booking-online/`, `finance/`, `refund/`, `CNAME`, atau `index.html`.

## URL
- Login: https://kostory.id/login/
- Dashboard: https://kostory.id/dashboard/
- Booking placeholder: https://kostory.id/booking/
- Deposit placeholder: https://kostory.id/deposit/

## Firebase
- Project ID: `kostory-pms`
- Firestore `(default)`, region `asia-southeast2`
- Google provider enabled
- Authorized domain `kostory.id`
- Publish `firestore.rules` in Firebase Console > Firestore > Rules before testing login.

## Catatan
- Booking dan Deposit di paket ini hanya placeholder, bukan form produksi.
- Semua koleksi selain `users` tetap tertutup.
- Bootstrap profil Owner hanya untuk akun Google terverifikasi `paytekat@gmail.com`; rules membatasi create awal.
- Idle guard 7 hari masih client-side, bukan pemaksaan server.
- Jangan mengaktifkan akses staf atau menambahkan data penghuni sebelum rules modul dibuat dan diuji.
