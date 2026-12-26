# Kostory PMS — BUILD 01 Foundation

## Isi
- `firebase/`: inisialisasi Firebase, Google Authentication, helper role, inactivity guard sisi browser.
- `login/`: halaman login Google.
- `dashboard/`: landing dashboard dasar setelah login.
- `firestore.rules`: rules tertutup secara default dengan bootstrap Owner terbatas.

## Prasyarat Firebase Console
1. Project ID `kostory-pms`.
2. Authentication > Sign-in method: Google aktif.
3. Authorized domains: `localhost`, `kostory.id`, serta domain Firebase bawaan.
4. Firestore `(default)` sudah dibuat di `asia-southeast2`.
5. Publish `firestore.rules` melalui Firestore > Rules.

## Catatan keamanan
- Login pertama harus menggunakan Google account terverifikasi `paytekat@gmail.com`.
- Profil Owner dibuat pada `users/{Firebase Auth UID}`. Firestore Rules membatasi pembuatan pertama hanya untuk email Owner yang sudah ditetapkan.
- Pengguna lain tidak dapat mendaftarkan dirinya sendiri melalui build ini.
- Semua collection selain `users` sengaja ditolak sampai rules masing-masing dirancang dan diuji.
- Pengaman idle 7 hari pada build ini berjalan di browser untuk pengalaman pengguna, bukan batas sesi yang dipaksakan server. Rules tetap memeriksa status akun.
- Firebase Web API key adalah identifier aplikasi, bukan pengganti aturan keamanan. Perlindungan data bergantung pada Authentication dan Firestore Rules.
- Jalankan dari HTTPS/deployment web, bukan membuka file HTML dengan `file://`.
