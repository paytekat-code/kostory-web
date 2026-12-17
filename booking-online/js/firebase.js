// Isi konfigurasi Firebase milik proyek Kostory di bawah ini.
// Ambil dari Firebase Console > Project settings > Your apps > Web app.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";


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


// Nomor admin pusat dalam format internasional tanpa + atau spasi.
// Contoh Indonesia: 62812xxxxxxx
export const ADMIN_WHATSAPP = "628131566168";

// Isi teks ketentuan resmi Kostory sebelum aplikasi dipublikasikan.
// Teks ini tampil pada formulir dan dicantumkan di PDF admin.
export const BOOKING_TERMS = `SYARAT DAN KETENTUAN BOOKING & PELUNASAN KAMAR – KOSTORY

1. KETENTUAN BOOKING FEE
• Untuk mengamankan/mengunci kamar (lock unit), calon penghuni wajib membayar Booking Fee sebesar Rp300.000,-.
• Pembayaran hanya dianggap sah jika ditransfer ke rekening resmi atas nama [Nama Pemilik / Manajemen Kostory].
• Calon penghuni wajib mengirimkan bukti transfer serta foto KTP/identitas diri yang masih berlaku untuk proses verifikasi dan pencatatan reservasi.

2. PELUNASAN & CHECK-IN
• Pelunasan biaya sewa kamar dilakukan penuh pada saat check-in (sebelum serah terima kunci/akses kamar).
• Jam check-in dimulai pukul 14.00 WIB, dan jam check-out maksimal pukul 12.00 WIB.
• Keterlambatan check-in tanpa konfirmasi lebih dari 2 x 24 jam dari tanggal yang telah disepakati dapat mengakibatkan booking dianggap batal dan kamar kembali dibuka untuk umum.

3. PERUBAHAN STATUS MENJADI DEPOSIT & PENGEMBALIAN
• Setelah calon penghuni melakukan pelunasan dan resmi check-in, Booking Fee sebesar Rp300.000,- otomatis berubah status menjadi Deposit (Uang Jaminan).
• Deposit akan dikembalikan penuh maksimal 7 x 24 jam setelah tanggal check-out, dengan syarat kondisi kamar baik, bersih, tidak ada kerusakan fasilitas akibat kelalaian penghuni, dan seluruh kunci/kartu akses telah dikembalikan lengkap.
• Apabila terdapat kerusakan fasilitas atau kehilangan kunci/akses, biaya perbaikan/penggantian akan dipotong langsung dari uang deposit.

4. PEMBATALAN, PERUBAHAN JADWAL (RESCHEDULE), & EARLY CHECK-OUT
• Pembatalan oleh calon penghuni: Apabila calon penghuni membatalkan pemesanan sebelum check-in, Booking Fee yang telah dibayarkan tidak dapat dikembalikan (non-refundable).
• Early Check-out: Apabila penghuni melakukan check-out lebih awal sebelum masa sewa berakhir, biaya sewa yang telah dibayarkan tidak dapat dikembalikan (non-refundable) dengan alasan apa pun. Pengembalian Deposit tetap mengikuti ketentuan pada poin 3.
• Reschedule (perubahan tanggal masuk): Diperbolehkan maksimal 1 (satu) kali dengan konfirmasi paling lambat H-3 sebelum tanggal check-in selama kamar masih tersedia, dengan batas pergeseran tanggal maksimal 14 hari dari jadwal awal.
• Pembatalan oleh pihak Kostory: Jika terjadi force majeure atau kendala teknis pada kamar yang telah dibooking, pihak Kostory akan menawarkan kamar pengganti yang setara atau mengembalikan Booking Fee sebesar 100%.`;
export const RESIDENCE_RULES = `ATURAN PENGHUNI & PENGGUNAAN FASILITAS – KOSTORY

1. KETENTUAN HUNIAN & TAMU
• Satu kamar hanya diperuntukkan bagi 1 orang / maksimal 2 orang sesuai tipe kamar. Penambahan penghuni di luar kesepakatan awal wajib dilaporkan dan akan dikenakan biaya tambahan.
• Tamu diperbolehkan berkunjung hingga pukul 21.00 WIB di area bersama (lobi/ruang tamu).
• Tamu tidak diperkenankan memasuki kamar dan/atau menginap, kecuali merupakan saudara kandung atau pasangan resmi (suami/istri, orang tua, anak, adik/kakak kandung), dengan menunjukkan Surat Nikah resmi, KTP, dan Kartu Keluarga.

2. KETERTIBAN, KEBERSIHAN, & KEAMANAN
• Penghuni wajib menjaga ketenangan, terutama pada jam istirahat (pukul 21.00–06.00 WIB), serta menghindari suara bising yang mengganggu penghuni lain.
• Menjaga kebersihan kamar dan area bersama. Sampah wajib dibuang pada tempat yang telah disediakan sesuai kategorinya (tidak meninggalkan sampah di lorong atau depan kamar).
• Setiap penghuni wajib menutup pintu kost dan gerbang/pintu akses utama saat masuk atau keluar demi keamanan bersama.
• Dilarang keras membawa, menyimpan, atau menggunakan narkotika, minuman keras, senjata tajam/api, serta melakukan segala bentuk aktivitas yang melanggar hukum di lingkungan Kostory.
• Dilarang merokok, menggunakan vape, atau membakar sesuatu (lilin/dupa) di dalam kamar demi keamanan dan menghindari alarm kebakaran/bau menyengat. Pelanggaran berupa aktivitas merokok/vape di dalam kamar akan dikenakan denda sebesar Rp500.000,- per kejadian dan/atau per puntung rokok yang ditemukan. Merokok hanya diperbolehkan di area terbuka yang ditentukan, jika ada.
• Tidak diperbolehkan membawa hewan peliharaan ke dalam area kost.

3. PENGGUNAAN FASILITAS KAMAR & BERSAMA
• Penghuni wajib menggunakan seluruh fasilitas kamar (AC, water heater, kasur, lemari, meja, Wi-Fi) dan fasilitas bersama (dapur, kulkas, area jemur, parkiran) secara wajar dan bijak.
• Wajib mematikan lampu, AC, dan perangkat elektronik lainnya saat meninggalkan kamar dalam keadaan kosong untuk menghemat energi dan mencegah risiko korsleting listrik.
• Dilarang memaku, mengebor, menempel stiker permanen, atau memodifikasi cat/struktur dinding dan furnitur kamar tanpa izin pengelola.
• Dilarang menggunakan peralatan elektronik berdaya besar yang tidak diizinkan (seperti kompor listrik pribadi, mesin cuci mini, dll.) di dalam kamar.
• Kerusakan & Kehilangan: Segala bentuk kerusakan fasilitas atau kehilangan kunci/kartu akses akibat kelalaian penghuni akan dibebankan sesuai biaya perbaikan/penggantian dan dapat dipotong langsung dari Deposit (Rp300.000,-). Apabila biaya melebihi deposit, penghuni wajib melunasi selisihnya.

4. SANKSI PELANGGARAN
• Pelanggaran ringan akan diberikan teguran lisan hingga tertulis dari manajemen Kostory.
• Pelanggaran berat (aktivitas melanggar hukum, perusakan disengaja, atau mengabaikan teguran berulang) dapat mengakibatkan pemutusan sewa sepihak oleh pihak Kostory tanpa pengembalian sisa uang sewa dan deposit.`;

// Naikkan versi setiap kali isi ketentuan resmi diubah.
export const TERMS_VERSION = "2026-12-17-v1";
