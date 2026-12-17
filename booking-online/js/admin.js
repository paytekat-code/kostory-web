import { auth, db, storage, BOOKING_TERMS, RESIDENCE_RULES, TERMS_VERSION } from "./firebase.js";
import {
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, query, orderBy, onSnapshot, doc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";

const loginPanel = document.querySelector("#login-panel");
const dashboardPanel = document.querySelector("#dashboard-panel");
const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");
const bookingList = document.querySelector("#booking-list");
const modal = document.querySelector("#detail-modal");
const detailContent = document.querySelector("#detail-content");
let allBookings = [];
let selectedBooking = null;
let unsubscribeBookings = null;

const googleProvider = new GoogleAuthProvider();

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  loginError.textContent = "";

  try {
    const result = await signInWithPopup(auth, googleProvider);

    const allowedEmails = [
      "paytekat@gmail.com",
      "bibitwasilah@gmail.com"
    ];

    if (!allowedEmails.includes(result.user.email.toLowerCase())) {
      await signOut(auth);
      loginError.textContent = "Akun Google tidak memiliki akses admin.";
    }
  } catch (error) {
    console.error(error);
    loginError.textContent = "Login Google gagal. Silakan coba lagi.";
  }
});

const allowedEmails = [
  "paytekat@gmail.com",
  "bibitwasilah@gmail.com"
];

onAuthStateChanged(auth, user => {
  if (user && allowedEmails.includes(user.email?.toLowerCase())) {
    loginPanel.hidden = true;
    dashboardPanel.hidden = false;

    document.querySelector("#admin-email").textContent =
      user.email || "Administrator";

    startListening();

  } else {
    if (user) {
      signOut(auth);
    }

    if (unsubscribeBookings) {
      unsubscribeBookings();
      unsubscribeBookings = null;
    }

    dashboardPanel.hidden = true;
    loginPanel.hidden = false;
  }
});

document.querySelector("#logout-btn").addEventListener("click", () => signOut(auth));
function startListening() {
  if (unsubscribeBookings) unsubscribeBookings();
  const q = query(collection(db, "bookings"), orderBy("createdAt", "desc"));
  unsubscribeBookings = onSnapshot(q, snapshot => {
    allBookings = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    renderBookings();
  }, error => {
    console.error(error);
    bookingList.innerHTML = `<div class="empty-state">Tidak dapat membaca data. Periksa Firestore Rules dan koneksi.</div>`;
  });
}
["search-input","branch-filter","status-filter"].forEach(id => document.getElementById(id).addEventListener("input", renderBookings));

const statusLabels = {
  booking_baru:"Booking Baru", diproses:"Sedang Diproses", pdf_terkirim:"PDF Terkirim",
  dikonfirmasi:"Booking Dikonfirmasi", ditolak:"Booking Ditolak", dibatalkan:"Dibatalkan"
};
function renderBookings() {
  const search = document.querySelector("#search-input").value.toLowerCase();
  const branch = document.querySelector("#branch-filter").value;
  const status = document.querySelector("#status-filter").value;
  document.querySelector("#stat-total").textContent = allBookings.length;
  document.querySelector("#stat-new").textContent = allBookings.filter(x => x.bookingStatus === "booking_baru").length;
  document.querySelector("#stat-process").textContent = allBookings.filter(x => x.bookingStatus === "diproses").length;
  const filtered = allBookings.filter(b => {
    const name = b.personalInfo?.name || "";
    return (!search || name.toLowerCase().includes(search) || b.id.toLowerCase().includes(search)) &&
      (!branch || b.kostInfo?.branch === branch) && (!status || b.bookingStatus === status);
  });
  if (!filtered.length) {
    bookingList.innerHTML = `<div class="empty-state">Belum ada data booking yang sesuai.</div>`;
    return;
  }
  bookingList.innerHTML = filtered.map(b => `
    <article class="booking-item">
      <div>
        <h3>${esc(b.personalInfo?.name || "Tanpa nama")}</h3>
        <div class="booking-meta">${esc(b.kostInfo?.branch || "-")} · ${esc(b.kostInfo?.duration || "-")} · Check-in ${esc(formatDate(b.kostInfo?.checkIn))}<br>${esc(b.personalInfo?.phone || "")}</div>
      </div>
      <div class="booking-side">
        <span class="status-pill ${esc(b.bookingStatus || "booking_baru")}">${esc(statusLabels[b.bookingStatus] || "Booking Baru")}</span>
        <button class="text-btn" data-open="${esc(b.id)}">Lihat detail →</button>
      </div>
    </article>`).join("");
  bookingList.querySelectorAll("[data-open]").forEach(btn => btn.addEventListener("click", () => openDetail(btn.dataset.open)));
}
function openDetail(id) {
  selectedBooking = allBookings.find(b => b.id === id);
  if (!selectedBooking) return;
  const b = selectedBooking, p = b.personalInfo || {}, k = b.kostInfo || {}, f = b.familyContact || {}, c = b.consent || {};
  document.querySelector("#detail-title").textContent = p.name || "Detail Booking";
  document.querySelector("#detail-status").value = b.bookingStatus || "booking_baru";
  document.querySelector("#detail-error").textContent = "";
  detailContent.innerHTML = `
    <div class="detail-section-title">Identitas calon penghuni</div>
    <div class="detail-grid">
      ${field("Nama",p.name)}${field("Tanggal lahir",formatDate(p.birthDate))}${field("No. telepon",p.phone)}${field("Alamat",p.address)}${field("Pekerjaan",p.occupation)}${field("Perusahaan/Instansi/Sekolah",p.company)}
    </div>
    <div class="detail-section-title">Informasi kost</div>
    <div class="detail-grid">
      ${field("Cabang",k.branch)}${field("Tipe kamar",k.roomType)}${field("Durasi",k.duration)}${field("Check-in",formatDate(k.checkIn))}${field("Kendaraan",k.vehicle)}${field("Teman sekamar",k.roommate)}
    </div>
    <div class="detail-section-title">Kontak keluarga</div>
    <div class="detail-grid">
      ${field("Nama keluarga",f.name)}${field("Hubungan",f.relation)}${field("No. telepon",f.phone)}${field("Alamat",f.address)}
    </div>
    <div class="detail-section-title">Persetujuan</div>
    <div class="detail-grid">
      ${field("Syarat booking",c.bookingTermsAccepted ? "Disetujui" : "Belum disetujui")}
      ${field("Peraturan tinggal",c.residenceRulesAccepted ? "Disetujui" : "Belum disetujui")}
      ${field("Versi ketentuan",c.termsVersion)}${field("Waktu persetujuan",c.acceptedAtClient ? new Date(c.acceptedAtClient).toLocaleString("id-ID") : "-")}
    </div>
    <div class="detail-section-title">Nomor pengajuan</div>
    <div class="detail-block"><small>Firestore document ID</small><strong>${esc(b.id)}</strong></div>`;
  modal.hidden = false;
}
function field(label, value) {
  return `<div class="detail-block"><small>${esc(label)}</small><strong>${esc(value || "-")}</strong></div>`;
}
document.querySelector("#close-modal").addEventListener("click", () => modal.hidden = true);
modal.addEventListener("click", e => { if (e.target === modal) modal.hidden = true; });
document.querySelector("#save-status-btn").addEventListener("click", async () => {
  if (!selectedBooking) return;
  try {
    const status = document.querySelector("#detail-status").value;
    await updateDoc(doc(db, "bookings", selectedBooking.id), { bookingStatus: status, updatedAt: serverTimestamp() });
    document.querySelector("#detail-error").textContent = "Status berhasil diperbarui.";
  } catch (e) { document.querySelector("#detail-error").textContent = "Gagal memperbarui status. Periksa Firestore Rules."; }
});
document.querySelector("#whatsapp-btn").addEventListener("click", () => {
  if (!selectedBooking) return;
  const p = selectedBooking.personalInfo || {};
  const text = `Halo ${p.name || ""}, terima kasih telah mengajukan booking di Kostory. Admin kami akan membantu proses pengajuan Anda.`;
  const phone = (p.phone || "").replace(/\D/g, "").replace(/^0/, "62");
  if (!phone) return;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
});
document.querySelector("#pdf-btn").addEventListener("click", createBookingPdf);

async function createBookingPdf() {
  if (!selectedBooking) return;
  const error = document.querySelector("#detail-error");
  error.textContent = "";
  if (!window.jspdf?.jsPDF) {
    error.textContent = "Library PDF belum termuat. Periksa koneksi internet lalu muat ulang halaman.";
    return;
  }
  const b = selectedBooking, p = b.personalInfo || {}, k = b.kostInfo || {}, f = b.familyContact || {};
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit:"mm", format:"a4" });
  const left = 18, width = 174;
  let y = 20;
  const line = (text, size=10, bold=false, gap=6) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(String(text || "-"), width);
    if (y + lines.length * gap > 278) { pdf.addPage(); y = 20; }
    pdf.text(lines, left, y); y += lines.length * gap;
  };
  pdf.setTextColor(23,63,53); line("KOSTORY", 22, true, 9);
  pdf.setTextColor(90,100,94); line("WHEN STORIES FIND A HOME", 8, true, 8);
  pdf.setDrawColor(23,63,53); pdf.line(left,y,width+left,y); y += 9;
  pdf.setTextColor(25,35,31); line("FORMULIR PENGAJUAN BOOKING", 15, true, 8);
  line(`Nomor Booking: ${b.id}`, 9, false, 7);
  line(`Status: ${statusLabels[b.bookingStatus] || "Booking Baru"}`, 9, false, 8);
  const section = title => { y += 3; line(title, 11, true, 7); };
  section("A. IDENTITAS CALON PENGHUNI");
  line(`Nama: ${p.name}`); line(`Tanggal lahir: ${formatDate(p.birthDate)}`); line(`Nomor telepon: ${p.phone}`); line(`Alamat: ${p.address}`); line(`Pekerjaan: ${p.occupation || "-"}`); line(`Perusahaan/Instansi/Sekolah: ${p.company || "-"}`);
  section("B. INFORMASI PEMESANAN");
  line(`Kostory: ${k.branch}`); line(`Tipe kamar: ${k.roomType}`); line(`Durasi: ${k.duration}`);
  line(`Tanggal check-in: ${formatDate(k.checkIn)}`); line(`Kendaraan: ${k.vehicle}`); line(`Teman sekamar: ${k.roommate}`);
  section("C. KONTAK KELUARGA");
  line(`Nama: ${f.name}`); line(`Hubungan: ${f.relation}`); line(`Nomor telepon: ${f.phone}`); line(`Alamat: ${f.address || "-"}`);
  section("D. PERSETUJUAN SYARAT DAN KETENTUAN BOOKING");
  line(BOOKING_TERMS, 9, false, 5);
  line(`Persetujuan calon penghuni: ${b.consent?.bookingTermsAccepted ? "DISETUJUI" : "BELUM DISETUJUI"}`, 9, true, 7);
  section("E. PERSETUJUAN PERATURAN TINGGAL DI KOSTORY");
  line(RESIDENCE_RULES, 9, false, 5);
  line(`Persetujuan calon penghuni: ${b.consent?.residenceRulesAccepted ? "DISETUJUI" : "BELUM DISETUJUI"}`, 9, true, 7);
  line(`Versi ketentuan: ${b.consent?.termsVersion || TERMS_VERSION}`, 8, false, 6);
  line(`Waktu persetujuan: ${b.consent?.acceptedAtClient ? new Date(b.consent.acceptedAtClient).toLocaleString("id-ID") : "-"}`, 8, false, 7);
  y += 4; pdf.setDrawColor(210,220,214); pdf.line(left,y,width+left,y); y += 8;
  line("Dokumen ini merupakan ringkasan pengajuan booking. Konfirmasi ketersediaan kamar dan keputusan penerimaan booking tetap dilakukan oleh admin Kostory.", 8, false, 5);
  const blob = pdf.output("blob");
  const safeName = (p.name || "calon-penghuni").replace(/[^a-z0-9-_]/gi,"-");
  const filename = `Kostory-Booking-${safeName}-${b.id.slice(0,8)}.pdf`;
  pdf.save(filename);
  try {
    const storageRef = ref(storage, `booking-pdf/${b.id}/${filename}`);
    await uploadBytes(storageRef, blob, { contentType:"application/pdf" });
    const url = await getDownloadURL(storageRef);
    await updateDoc(doc(db, "bookings", b.id), { pdfUrl:url, pdfGeneratedAt:serverTimestamp() });
    error.textContent = "PDF berhasil dibuat, diunduh, dan disimpan di Firebase Storage. Lampirkan file PDF secara manual saat mengirim WhatsApp.";
  } catch (e) {
    console.error(e);
    error.textContent = "PDF sudah diunduh, tetapi gagal diunggah ke Storage. Periksa Storage Rules.";
  }
}
function formatDate(value) {
  if (!value) return "-";
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"long",year:"numeric"}).format(d);
}
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}
