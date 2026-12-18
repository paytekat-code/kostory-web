# Kostory Finance — BUILD 02

Khusus pembukuan Kostory Pusat. Tidak ada kas atau pembukuan per cabang di project ini.

## Hak akses
- Admin: melihat Kas Besar dan Kas Kecil, menetapkan saldo awal satu kali, melakukan transfer antarkas, melihat seluruh riwayat transfer.
- Staff: melihat saldo Kas Kecil bersama dan transfer yang masuk ke Kas Kecil. Staff tidak dapat membaca Kas Besar atau membuat transfer.

## Upload
Ganti file berikut di folder `finance/` pada GitHub:
- `index.html`
- `assets/css/styles.css`
- `assets/js/app.js`
- `assets/js/firebase.js`
- `firestore.rules`
- `service-worker.js`
- `manifest.webmanifest`

Jangan menghapus folder `booking-online` atau `refund`.

## Publish Rules
Firebase Console → Firestore Database → Rules. Ganti rules dengan isi file `firestore.rules` ini, lalu klik Publish.

## Tes
1. Upload file dan publish Firestore Rules.
2. Buka `https://kostory.id/finance/`, lakukan hard refresh (Ctrl+Shift+R).
3. Login Admin, masukkan saldo awal aktual Kas Besar dan Kas Kecil.
4. Tes transfer dengan nominal kecil.
5. Login Staff. Staff hanya boleh melihat saldo Kas Kecil dan transfer masuk ke Kas Kecil.

BUILD 02 belum mencakup pemasukan/pengeluaran harian, kategori, supplier, atau laporan. Itu masuk tahap berikutnya. Uji dahulu sebelum dipakai untuk pembukuan operasional.
