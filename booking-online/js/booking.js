import { db, ADMIN_WHATSAPP, BOOKING_TERMS, RESIDENCE_RULES, TERMS_VERSION } from "./firebase.js";
import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const form = document.querySelector("#booking-form");
const steps = [...document.querySelectorAll(".form-step")];
const title = document.querySelector("#step-title");
const kicker = document.querySelector("#step-kicker");
const count = document.querySelector("#step-count");
const progress = document.querySelector("#progress-fill");
const prevBtn = document.querySelector("#prev-btn");
const nextBtn = document.querySelector("#next-btn");
const submitBtn = document.querySelector("#submit-btn");
const errorBox = document.querySelector("#form-error");
let currentStep = 1;

document.querySelector("#year").textContent = new Date().getFullYear();
document.querySelector("#booking-terms-copy").textContent = BOOKING_TERMS;
document.querySelector("#residence-rules-copy").textContent = RESIDENCE_RULES;
const dateInput = form.elements.checkIn;
const today = new Date();
const todayLocal = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
dateInput.min = todayLocal;
form.elements.birthDate.max = todayLocal;


// Tampilkan kolom tambahan hanya ketika jawaban memerlukannya.
function setupConditionalField(selectId, fieldIds, inputIds, triggerValues) {
  const select = document.getElementById(selectId);
  if (!select) return;
  const fields = fieldIds.map(id => document.getElementById(id));
  const inputs = inputIds.map(name => form.elements[name]).filter(Boolean);
  const update = () => {
    const show = triggerValues.includes(select.value);
    fields.forEach(field => { if (field) field.hidden = !show; });
    inputs.forEach(input => {
      input.required = show;
      if (!show) input.value = "";
    });
  };
  select.addEventListener("change", update);
  update();
}
setupConditionalField("has-special-disease", ["disease-detail-field"], ["specialDisease"], ["Ada"]);
setupConditionalField("roommate", ["partner-name-field", "partner-phone-field"], ["partnerName", "partnerPhone"], ["Suami", "Istri", "Orangtua", "Anak", "Adik", "Kakak"]);
setupConditionalField("brings-electronics", ["electronics-detail-field"], ["electronicsDetails"], ["Ya"]);

const stepTitles = ["Identitas", "Informasi Kost", "Kontak Keluarga", "Persetujuan"];
function showStep(step) {
  currentStep = step;
  steps.forEach((el, i) => {
    const active = i + 1 === step;
    el.hidden = !active;
    el.classList.toggle("active", active);
  });
  title.textContent = stepTitles[step - 1];
  kicker.textContent = `LANGKAH 0${step}`;
  count.textContent = `${step} / 4`;
  progress.style.width = `${step * 25}%`;
  prevBtn.hidden = step === 1;
  nextBtn.hidden = step === 4;
  submitBtn.hidden = step !== 4;
  errorBox.textContent = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function validateStep(step) {
  const section = steps[step - 1];
  const requiredFields = [...section.querySelectorAll("[required]")];
  for (const field of requiredFields) {
    if (field.type === "checkbox" && !field.checked) {
      field.focus();
      errorBox.textContent = "Kedua persetujuan wajib dicentang sebelum mengirim booking.";
      return false;
    }
    if (field.type !== "checkbox" && !field.value.trim()) {
      field.focus();
      field.reportValidity();
      errorBox.textContent = "Mohon lengkapi semua kolom wajib.";
      return false;
    }
    if (field.type === "tel" && field.value.replace(/\D/g, "").length < 8) {
      field.focus();
      errorBox.textContent = "Nomor telepon belum valid. Periksa kembali nomor yang dimasukkan.";
      return false;
    }
  }
  return true;
}

function value(name) { return (form.elements[name]?.value || "").trim(); }
function collectBookingData() {
  return {
    personalInfo: {
      name: value("name"), gender: value("gender"), maritalStatus: value("maritalStatus"),
      smoking: value("smoking"), hasSpecialDisease: value("hasSpecialDisease"), specialDisease: value("specialDisease"),
      birthDate: value("birthDate"), phone: value("phone"), address: value("address"), occupation: value("occupation"), company: value("company")
    },
    kostInfo: {
      branch: value("branch"), roomType: value("roomType"), duration: value("duration"),
      checkIn: value("checkIn"), vehicle: value("vehicle"), roommate: value("roommate"),
      partnerName: value("partnerName"), partnerPhone: value("partnerPhone"),
      bringsElectronics: value("bringsElectronics"), electronicsDetails: value("electronicsDetails")
    },
    familyContact: {
      name: value("familyName"), relation: value("familyRelation"),
      phone: value("familyPhone"), address: value("familyAddress")
    },
    consent: {
      bookingTermsAccepted: form.elements.bookingTermsAccepted.checked,
      residenceRulesAccepted: form.elements.residenceRulesAccepted.checked,
      termsVersion: TERMS_VERSION,
      acceptedAtClient: new Date().toISOString()
    },
    bookingStatus: "booking_baru",
    source: "online_booking",
    createdAt: serverTimestamp()
  };
}
function formatDate(dateString) {
  const d = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(d).toUpperCase();
}
function whatsappMessage(data, bookingId) {
  const p = data.personalInfo, k = data.kostInfo;
  return `Halo admin Kostory,\n\nPerkenalkan saya ${p.name}, saya telah mengajukan Booking online untuk KOST ${k.duration.toUpperCase()} dan rencana akan check-in tanggal ${formatDate(k.checkIn)}, di KOSTORY ${k.branch.toUpperCase()}.\n\nJenis kelamin: ${p.gender}\nStatus pernikahan: ${p.maritalStatus}\nMerokok/Vaping: ${p.smoking}\nPenyakit khusus: ${p.hasSpecialDisease}${p.specialDisease ? " - " + p.specialDisease : ""}\nTanggal lahir: ${formatDate(p.birthDate)}\nPekerjaan: ${p.occupation}\nPerusahaan/Instansi/Sekolah: ${p.company}.\nPartner sekamar: ${k.roommate}${k.partnerName ? " - " + k.partnerName : ""}${k.partnerPhone ? " (" + k.partnerPhone + ")" : ""}\nMembawa elektronik/perlengkapan kamar: ${k.bringsElectronics}${k.electronicsDetails ? " - " + k.electronicsDetails : ""}\n\nSaya menyetujui seluruh syarat dan ketentuan booking di Kostory dan bersedia mematuhi semua peraturan tinggal di Kostory.\n\nNomor pengajuan: ${bookingId}\n\nTerima kasih.`;
}

nextBtn.addEventListener("click", () => {
  if (validateStep(currentStep)) showStep(Math.min(4, currentStep + 1));
});
prevBtn.addEventListener("click", () => showStep(Math.max(1, currentStep - 1)));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.textContent = "";
  if (currentStep !== 4 || !validateStep(4)) return;

  if (!ADMIN_WHATSAPP || ADMIN_WHATSAPP.includes("GANTI_")) {
    errorBox.textContent = "Nomor WhatsApp admin belum diatur. Hubungi pengelola aplikasi.";
    return;
  }

  // Buka tab kosong secara sinkron saat klik agar tidak diblokir browser.
  const waWindow = window.open("about:blank", "_blank");
  submitBtn.disabled = true;
  submitBtn.querySelector(".btn-label").textContent = "Menyimpan booking...";
  try {
    const data = collectBookingData();
    const docRef = await addDoc(collection(db, "bookings"), data);
    const message = whatsappMessage(data, docRef.id);
    const waUrl = `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(message)}`;

    // WhatsApp hanya dibuka setelah Firestore mengonfirmasi penyimpanan.
    if (waWindow) {
      waWindow.location.href = waUrl;
    } else {
      window.location.href = waUrl;
    }
    form.reset();
    showSuccess(docRef.id);
  } catch (error) {
    if (waWindow && !waWindow.closed) waWindow.close();
    console.error("Gagal menyimpan booking:", error);
    errorBox.textContent = "Booking belum tersimpan. Periksa koneksi internet dan coba kembali. Jika masalah berlanjut, hubungi admin Kostory.";
    submitBtn.disabled = false;
    submitBtn.querySelector(".btn-label").textContent = "Kirim Booking via WhatsApp";
  }
});

function showSuccess(bookingId) {
  document.querySelector(".form-card").innerHTML = `
    <div class="success-state">
      <div class="success-icon">✓</div>
      <p class="eyebrow">PENGAJUAN TERSIMPAN</p>
      <h2>Booking berhasil direkam.</h2>
      <p>Nomor pengajuan Anda:</p>
      <strong class="booking-code">${escapeHtml(bookingId)}</strong>
      <p>WhatsApp telah dibuka. Tekan tombol <b>Kirim</b> di WhatsApp untuk menyampaikan pengajuan kepada admin Kostory.</p>
      <a class="btn btn-primary btn-full" href="index.html">Kembali ke halaman booking</a>
    </div>`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
showStep(1);
