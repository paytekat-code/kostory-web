// Isi konfigurasi Firebase milik proyek Kostory di bawah ini.
// Ambil dari Firebase Console > Project settings > Your apps > Web app.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

export const firebaseConfig = {
  apiKey: "AIzaSyD8mQp3YZmf-0C7do8e5B6lKOL6pHo40l0",
  authDomain: "kostory-booking.firebaseapp.com",
  projectId: "kostory-booking",
  storageBucket: "kostory-booking.firebasestorage.app",
  messagingSenderId: "963147125735",
  appId: "1:963147125735:web:033e2da4e366b38c076342"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Nomor admin pusat dalam format internasional tanpa + atau spasi.
// Contoh Indonesia: 62812xxxxxxx
export const ADMIN_WHATSAPP = "GANTI_NOMOR_WA_ADMIN";

// Isi teks ketentuan resmi Kostory sebelum aplikasi dipublikasikan.
// Teks ini tampil pada formulir dan dicantumkan di PDF admin.
export const BOOKING_TERMS = `Dengan mengajukan booking, calon penghuni menyatakan bahwa seluruh data yang diberikan adalah benar. Pengajuan booking akan diproses oleh admin Kostory dan belum merupakan konfirmasi kamar tersedia atau persetujuan akhir. Booking dinyatakan diterima setelah memperoleh konfirmasi resmi dari admin Kostory.`;
export const RESIDENCE_RULES = `Saya bersedia membaca, memahami, dan mematuhi seluruh peraturan tinggal yang berlaku di Kostory, termasuk ketentuan keamanan, ketertiban, penggunaan fasilitas, tamu, dan kewajiban penghuni. Peraturan lengkap akan disampaikan oleh admin Kostory.`;

// Naikkan versi setiap kali isi ketentuan resmi diubah.
export const TERMS_VERSION = "2026-12-17-v1";
