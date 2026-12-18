import { auth, db, storage, BOOKING_TERMS, RESIDENCE_RULES, TERMS_VERSION } from "./firebase.js";
import { onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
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

const allowedEmails = ["paytekat@gmail.com", "bibitwasilah@gmail.com"];
const googleProvider = new GoogleAuthProvider();

loginForm.addEventListener("submit", async e => {
  e.preventDefault();
  loginError.textContent = "";
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (!allowedEmails.includes((result.user.email || "").toLowerCase())) {
      await signOut(auth);
      loginError.textContent = "Akun Google tidak memiliki akses admin.";
    }
  } catch (error) {
    console.error(error);
    loginError.textContent = "Login Google gagal. Silakan coba lagi.";
  }
});

onAuthStateChanged(auth, user => {
  if (user && allowedEmails.includes((user.email || "").toLowerCase())) {
    loginPanel.hidden = true;
    dashboardPanel.hidden = false;
    document.querySelector("#admin-email").textContent = user.email || "Administrator";
    startListening();
  } else {
    if (user) signOut(auth);
    if (unsubscribeBookings) { unsubscribeBookings(); unsubscribeBookings = null; }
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

["search-input", "branch-filter", "status-filter"].forEach(id =>
  document.getElementById(id).addEventListener("input", renderBookings)
);

const statusLabels = {
  booking_baru: "Booking Baru", diproses: "Sedang Diproses", pdf_terkirim: "PDF Terkirim",
  dikonfirmasi: "Booking Dikonfirmasi", ditolak: "Booking Ditolak", dibatalkan: "Dibatalkan"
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
  bookingList.querySelectorAll("[data-open]").forEach(btn =>
    btn.addEventListener("click", () => openDetail(btn.dataset.open))
  );
}

function openDetail(id) {
  selectedBooking = allBookings.find(b => b.id === id);
  if (!selectedBooking) return;
  const b = selectedBooking;
  const p = b.personalInfo || {};
  const k = b.kostInfo || {};
  const f = b.familyContact || {};
  const c = b.consent || {};

  // Kompatibel dengan data baru (personalInfo.birthDate) dan data lama (root.birthDate).
  const birthDate = p.birthDate || b.birthDate || p.dateOfBirth || "-";

  document.querySelector("#detail-title").textContent = p.name || "Detail Booking";
  document.querySelector("#detail-status").value = b.bookingStatus || "booking_baru";
  document.querySelector("#detail-error").textContent = "";

  detailContent.innerHTML = `
    <div class="detail-section-title">Identitas calon penghuni</div>
    <div class="detail-grid">
      ${field("Nama", p.name)}
      ${field("Jenis kelamin", p.gender)}
      ${field("Status pernikahan", p.maritalStatus)}
      ${field("Merokok / Vaping", p.smoking)}
      ${field("Penyakit khusus", p.hasSpecialDisease === "Ada" ? `Ada - ${p.specialDisease || "-"}` : p.hasSpecialDisease)}
      ${field("Tanggal lahir", formatDate(birthDate))}
      ${field("No. telepon", p.phone)}
      ${field("Alamat", p.address)}
      ${field("Pekerjaan", p.occupation)}
      ${field("Perusahaan/Instansi/Sekolah", p.company)}
    </div>
    <div class="detail-section-title">Informasi kost</div>
    <div class="detail-grid">
      ${field("Cabang", k.branch)}${field("Tipe kamar", k.roomType)}${field("Durasi", k.duration)}
      ${field("Check-in", formatDate(k.checkIn))}${field("Kendaraan", k.vehicle)}
      ${field("Partner sekamar", k.roommate)}
      ${field("Nama partner", k.partnerName)}
      ${field("No. telepon partner", k.partnerPhone)}
      ${field("Membawa elektronik / perlengkapan kamar", k.bringsElectronics)}
      ${field("Detail elektronik / perlengkapan", k.electronicsDetails)}
    </div>
    <div class="detail-section-title">Kontak keluarga</div>
    <div class="detail-grid">
      ${field("Nama keluarga", f.name)}${field("Hubungan", f.relation)}${field("No. telepon", f.phone)}${field("Alamat", f.address)}
    </div>
    <div class="detail-section-title">Persetujuan</div>
    <div class="detail-grid">
      ${field("Syarat booking", c.bookingTermsAccepted ? "Disetujui" : "Belum disetujui")}
      ${field("Peraturan tinggal", c.residenceRulesAccepted ? "Disetujui" : "Belum disetujui")}
      ${field("Versi ketentuan", c.termsVersion)}
      ${field("Waktu persetujuan", c.acceptedAtClient ? new Date(c.acceptedAtClient).toLocaleString("id-ID") : "-")}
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
    selectedBooking.bookingStatus = status;
    document.querySelector("#detail-error").textContent = "Status berhasil diperbarui.";
    renderBookings();
  } catch (e) {
    document.querySelector("#detail-error").textContent = "Gagal memperbarui status. Periksa Firestore Rules.";
  }
});

document.querySelector("#whatsapp-btn").addEventListener("click", () => {
  if (!selectedBooking) return;
  const p = selectedBooking.personalInfo || {};
  const phone = (p.phone || "").replace(/\D/g, "").replace(/^0/, "62");
  if (!phone) return;
  const message = `Halo ${p.name || ""}, terima kasih telah mengajukan booking di Kostory. Admin kami akan membantu proses pengajuan Anda.`;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
});

document.querySelector("#pdf-btn").addEventListener("click", createBookingPdf);

// Buka halaman invoice untuk booking yang sedang dipilih.
document.querySelector("#invoice-btn").addEventListener("click", () => {
  if (!selectedBooking) return;
  window.location.href = `invoice.html?id=${encodeURIComponent(selectedBooking.id)}`;
});

async function createBookingPdf() {
  if (!selectedBooking) return;
  const error = document.querySelector("#detail-error");
  error.textContent = "";
  if (!window.jspdf?.jsPDF) {
    error.textContent = "Library PDF belum termuat. Periksa koneksi internet lalu muat ulang halaman.";
    return;
  }

  const b = selectedBooking, p = b.personalInfo || {}, k = b.kostInfo || {}, f = b.familyContact || {};
  const birthDate = p.birthDate || b.birthDate || p.dateOfBirth || "-";
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const left = 18, width = 174;
  let y = 20;

  const writeLine = (text, size = 10, bold = false, gap = 5) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(String(text ?? "-"), width);
    if (y + lines.length * gap > 278) { pdf.addPage(); y = 20; }
    pdf.text(lines, left, y);
    y += lines.length * gap;
  };
  const section = title => { y += 3; writeLine(title, 11, true, 6); };

  // HALAMAN 1 — data pengajuan.
  pdf.setTextColor(23, 63, 53); writeLine("KOSTORY", 22, true, 9);
  pdf.setTextColor(90, 100, 94); writeLine("WHEN STORIES FIND A HOME", 8, true, 7);
  pdf.setDrawColor(23, 63, 53); pdf.line(left, y, left + width, y); y += 8;
  pdf.setTextColor(25, 35, 31); writeLine("FORMULIR PENGAJUAN BOOKING", 15, true, 8);
  writeLine(`Nomor Booking: ${b.id}`, 9, false, 6);
  writeLine(`Status: ${statusLabels[b.bookingStatus] || "Booking Baru"}`, 9, false, 6);
  section("A. IDENTITAS CALON PENGHUNI");
  writeLine(`Nama: ${p.name}`);
  writeLine(`Jenis kelamin: ${p.gender || "-"}`);
  writeLine(`Status pernikahan: ${p.maritalStatus || "-"}`);
  writeLine(`Merokok / Vaping: ${p.smoking || "-"}`);
  writeLine(`Penyakit khusus: ${p.hasSpecialDisease === "Ada" ? `Ada - ${p.specialDisease || "-"}` : (p.hasSpecialDisease || "-")}`);
  writeLine(`Tanggal lahir: ${formatDate(birthDate)}`);
  writeLine(`Nomor telepon: ${p.phone}`);
  writeLine(`Alamat: ${p.address}`);
  writeLine(`Pekerjaan: ${p.occupation}`);
  writeLine(`Perusahaan/Instansi/Sekolah: ${p.company}`);
  section("B. INFORMASI PEMESANAN");
  writeLine(`Kostory: ${k.branch}`); writeLine(`Tipe kamar: ${k.roomType}`);
  writeLine(`Durasi: ${k.duration}`); writeLine(`Tanggal check-in: ${formatDate(k.checkIn)}`);
  writeLine(`Kendaraan: ${k.vehicle}`);
  writeLine(`Partner sekamar: ${k.roommate || "-"}`);
  if (k.partnerName) writeLine(`Nama partner: ${k.partnerName}`);
  if (k.partnerPhone) writeLine(`No. telepon partner: ${k.partnerPhone}`);
  writeLine(`Membawa elektronik / perlengkapan kamar: ${k.bringsElectronics || "-"}`);
  if (k.electronicsDetails) writeLine(`Detail elektronik / perlengkapan: ${k.electronicsDetails}`);
  section("C. KONTAK KELUARGA");
  writeLine(`Nama: ${f.name}`); writeLine(`Hubungan: ${f.relation}`);
  writeLine(`Nomor telepon: ${f.phone}`); writeLine(`Alamat: ${f.address || "-"}`);
  writeLine("Dokumen ini merupakan ringkasan pengajuan booking. Keputusan penerimaan dan ketersediaan kamar dikonfirmasi oleh admin Kostory.", 8, false, 4);

  // HALAMAN 2 — naskah lengkap, sama persis dengan yang tampil pada formulir.
  pdf.addPage();
  y = 17;
  pdf.setTextColor(23, 63, 53);
  writeLine("SYARAT DAN KETENTUAN BOOKING & PERATURAN TINGGAL", 13, true, 7);
  pdf.setTextColor(35, 45, 40);

  const writeTermsBlock = (heading, body, accepted) => {
    y += 2;
    writeLine(heading, 10, true, 5);
    const paragraphs = String(body).split(/\n\s*\n/);
    for (const paragraph of paragraphs) {
      const rows = paragraph.split("\n");
      for (const row of rows) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        const wrapped = pdf.splitTextToSize(row, width);
        if (y + wrapped.length * 4.1 > 280) { pdf.addPage(); y = 17; }
        pdf.text(wrapped, left, y);
        y += wrapped.length * 4.1;
      }
      y += 1.5;
    }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8);
    const acceptance = `Persetujuan calon penghuni: ${accepted ? "DISETUJUI" : "BELUM DISETUJUI"}`;
    if (y + 6 > 280) { pdf.addPage(); y = 17; }
    pdf.text(acceptance, left, y); y += 6;
  };

  writeTermsBlock("I. SYARAT DAN KETENTUAN BOOKING", BOOKING_TERMS, b.consent?.bookingTermsAccepted);
  writeTermsBlock("II. PERATURAN TINGGAL DI KOSTORY", RESIDENCE_RULES, b.consent?.residenceRulesAccepted);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7);
  if (y + 10 > 280) { pdf.addPage(); y = 17; }
  pdf.text(`Versi ketentuan: ${b.consent?.termsVersion || TERMS_VERSION}`, left, y);
  y += 4;
  pdf.text(`Waktu persetujuan: ${b.consent?.acceptedAtClient ? new Date(b.consent.acceptedAtClient).toLocaleString("id-ID") : "-"}`, left, y);

  const blob = pdf.output("blob");
  const safeName = (p.name || "calon-penghuni").replace(/[^a-z0-9-_]/gi, "-");
  const filename = `Kostory-Booking-${safeName}-${b.id.slice(0, 8)}.pdf`;
  pdf.save(filename);

  try {
    const storageRef = ref(storage, `booking-pdf/${b.id}/${filename}`);
    await uploadBytes(storageRef, blob, { contentType: "application/pdf" });
    const url = await getDownloadURL(storageRef);
    await updateDoc(doc(db, "bookings", b.id), { pdfUrl: url, pdfGeneratedAt: serverTimestamp() });
    error.textContent = "PDF berhasil dibuat, diunduh, dan disimpan di Firebase Storage.";
  } catch (e) {
    console.error(e);
    error.textContent = "PDF sudah diunduh, tetapi gagal diunggah ke Storage. Periksa Storage Rules.";
  }
}

function formatDate(value) {
  if (!value) return "-";
  // Mendukung string YYYY-MM-DD serta timestamp Firestore.
  if (typeof value === "object" && value.seconds) value = new Date(value.seconds * 1000).toISOString().slice(0, 10);
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(value) : new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(d);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
