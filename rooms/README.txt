KOSTORY PMS — MASTER NOMOR KAMAR

File:
- index.html
- room-numbers.js

Penempatan:
Buat folder /rooms/ pada root repository kostory-web, lalu unggah kedua file ke folder tersebut.
URL setelah deploy: https://kostory.id/rooms/

CSS:
index.html menggunakan stylesheet yang sudah ada di:
../room-types/room-types.css

Firestore:
- Membaca: branches, roomTypes, rooms
- Menulis Owner: rooms
- Usulan non-Owner: roomProposals

PENTING:
Firestore Rules untuk rooms dan roomProposals harus ditambahkan sebelum fitur dapat menyimpan data.
Jangan membuka akses dengan allow read, write: if true.
Aturan keamanan harus membatasi cabang sesuai assignedBranches, dan hanya Owner yang boleh menulis langsung ke rooms.
