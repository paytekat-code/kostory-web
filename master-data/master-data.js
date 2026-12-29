import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, setDoc,
  serverTimestamp, query, where, documentId
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const citiesBody = $("citiesBody");
const branchesBody = $("branchesBody");
const notice = $("notice");
let currentProfile = null;
let cities = [];
let branches = [];
let globalBranchFacilities = [];
let globalPolicies = [];
let selectedFacilityIds = [];
let selectedPolicyIds = [];

function showNotice(message, type = "success") {
  notice.textContent = message;
  notice.className = `notice show ${type}`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}
function statusLabel(status) {
  return status === "active"
    ? '<span class="status status-active">Aktif</span>'
    : '<span class="status status-inactive">Nonaktif</span>';
}
function isOwner() { return currentProfile?.role === "owner"; }

async function loadCities() {
  const snap = await getDocs(collection(db, "cities"));
  cities = snap.docs.map(d => ({ id:d.id, ...d.data() }))
    .sort((a,b) => (a.name || "").localeCompare(b.name || "", "id"));
  renderCities();
  fillCityOptions();
}
async function loadBranchCatalogs() {
  const facilityHost = $("branchFacilities");
  const policyHost = $("branchPolicies");
  if (facilityHost) facilityHost.innerHTML = '<p class="empty">Memuat katalog fasilitas...</p>';
  if (policyHost) policyHost.innerHTML = '<p class="empty">Memuat katalog kebijakan...</p>';

  try {
    // Samakan pola pembacaan dengan halaman Master Fasilitas dan Master Ketentuan:
    // baca koleksi, lalu filter kategori di sisi klien agar tidak bergantung
    // pada query terfilter yang mungkin ditolak oleh Firestore Rules.
    const [facilitySnap, policySnap] = await Promise.all([
      getDocs(collection(db, "globalFacilities")),
      getDocs(collection(db, "globalPolicies"))
    ]);
    globalBranchFacilities = facilitySnap.docs
      .map(d => ({ id:d.id, ...d.data() }))
      .filter(item => item.category === "branch")
      .sort((a,b) => (a.name || "").localeCompare(b.name || "", "id"));
    globalPolicies = policySnap.docs
      .map(d => ({ id:d.id, ...d.data() }))
      .sort((a,b) => (a.name || "").localeCompare(b.name || "", "id"));
    renderBranchChoices();
  } catch (error) {
    console.error("Gagal memuat katalog fasilitas/kebijakan cabang:", error);
    if (facilityHost) facilityHost.innerHTML = '<p class="empty error-text">Katalog fasilitas gagal dimuat. Periksa koneksi dan Firestore Rules.</p>';
    if (policyHost) policyHost.innerHTML = '<p class="empty error-text">Katalog kebijakan gagal dimuat. Periksa koneksi dan Firestore Rules.</p>';
    throw error;
  }
}

function renderBranchChoices() {
  const facilityHost = $("branchFacilities");
  const policyHost = $("branchPolicies");
  const visibleFacilities = globalBranchFacilities.filter(item =>
    item.status === "active" || selectedFacilityIds.includes(item.id)
  );
  const visiblePolicies = globalPolicies.filter(item =>
    item.status === "active" || selectedPolicyIds.includes(item.id)
  );

  facilityHost.innerHTML = visibleFacilities.length ? visibleFacilities.map(item => `
    <label class="choice-item ${item.status !== "active" ? "choice-item-inactive" : ""}">
      <input type="checkbox" data-branch-facility value="${esc(item.id)}" ${selectedFacilityIds.includes(item.id) ? "checked" : ""} ${item.status !== "active" ? "disabled" : ""}>
      <span>${esc(item.name || "Tanpa nama")}${item.status !== "active" ? ' <small>(Nonaktif · pilihan lama)</small>' : ""}</span>
    </label>`).join("") : '<p class="empty">Belum ada fasilitas cabang aktif di Master Fasilitas Umum.</p>';

  policyHost.innerHTML = visiblePolicies.length ? visiblePolicies.map(item => `
    <label class="choice-item ${item.status !== "active" ? "choice-item-inactive" : ""}">
      <input type="checkbox" data-branch-policy value="${esc(item.id)}" ${selectedPolicyIds.includes(item.id) ? "checked" : ""} ${item.status !== "active" ? "disabled" : ""}>
      <span>${esc(item.name || "Tanpa nama")}${item.status !== "active" ? ' <small>(Nonaktif · pilihan lama)</small>' : ""}</span>
    </label>`).join("") : '<p class="empty">Belum ada kebijakan aktif di Master Ketentuan Umum.</p>';
}
function readBranchChoices() {
  selectedFacilityIds = [...document.querySelectorAll("[data-branch-facility]:checked")].map(el => el.value);
  selectedPolicyIds = [...document.querySelectorAll("[data-branch-policy]:checked")].map(el => el.value);
}
async function loadBranches() {
  let docs = [];
  if (isOwner() || currentProfile.role === "admin_pusat") {
    const snap = await getDocs(collection(db, "branches"));
    docs = snap.docs;
  } else {
    const ids = Array.isArray(currentProfile.assignedBranches)
      ? [...new Set(currentProfile.assignedBranches)].slice(0, 30) : [];
    const results = await Promise.all(ids.map(id => getDoc(doc(db, "branches", id))));
    docs = results.filter(s => s.exists());
  }
  branches = docs.map(d => ({ id:d.id, ...d.data() }))
    .sort((a,b) => (a.name || "").localeCompare(b.name || "", "id"));
  renderBranches();
}
function renderCities() {
  if (!cities.length) {
    citiesBody.innerHTML = '<tr><td colspan="3" class="empty">Belum ada data kota.</td></tr>';
    return;
  }
  citiesBody.innerHTML = cities.map(city => `
    <tr>
      <td>${esc(city.name)}</td>
      <td>${statusLabel(city.status)}</td>
      <td>${isOwner() ? `<div class="row-actions"><button class="small-button" data-city-edit="${esc(city.id)}">Edit</button></div>` : "—"}</td>
    </tr>`).join("");
}
function renderBranches() {
  if (!branches.length) {
    branchesBody.innerHTML = '<tr><td colspan="5" class="empty">Belum ada cabang yang dapat ditampilkan.</td></tr>';
    return;
  }
  branchesBody.innerHTML = branches.map(branch => {
    const city = cities.find(c => c.id === branch.cityId);
    return `<tr>
      <td><strong>${esc(branch.name)}</strong></td>
      <td>${esc(city?.name || "Kota tidak ditemukan")}</td>
      <td>${esc(branch.address || "—")}</td>
      <td>${statusLabel(branch.status)}</td>
      <td>${isOwner() ? `<div class="row-actions"><button class="small-button" data-branch-edit="${esc(branch.id)}">Edit</button></div>` : "—"}</td>
    </tr>`;
  }).join("");
}
function fillCityOptions(selected = "") {
  const active = cities.filter(c => c.status === "active");
  $("branchCity").innerHTML = '<option value="">Pilih kota</option>' +
    active.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  $("branchCity").value = selected;
}
function openCityDialog(city = null) {
  $("cityDialogTitle").textContent = city ? "Edit Kota" : "Tambah Kota";
  $("cityId").value = city?.id || "";
  $("cityName").value = city?.name || "";
  $("cityStatus").value = city?.status || "active";
  $("cityDialog").showModal();
}
function openBranchDialog(branch = null) {
  $("branchDialogTitle").textContent = branch ? "Edit Cabang" : "Tambah Cabang";
  $("branchId").value = branch?.id || "";
  $("branchName").value = branch?.name || "";
  $("branchAddress").value = branch?.address || "";
  $("branchStatus").value = branch?.status || "active";
  selectedFacilityIds = Array.isArray(branch?.facilityIds) ? [...branch.facilityIds] : [];
  selectedPolicyIds = Array.isArray(branch?.policyIds) ? [...branch.policyIds] : [];
  fillCityOptions(branch?.cityId || "");
  renderBranchChoices();
  $("branchDialog").showModal();
}

// Publikasikan hanya nama kota/cabang dan status yang aman untuk formulir publik.
// Data master asli tetap memerlukan login; formulir publik membaca bookingPublicLocations.
async function publishBookingLocations() {
  if (!isOwner()) return;

  // Read internal master data as Owner; only curated fields are published.
  const [typeSnap, roomSnap, facilitySnap, policySnap] = await Promise.all([
    getDocs(collection(db, "roomTypes")),
    getDocs(collection(db, "rooms")),
    getDocs(collection(db, "globalFacilities")),
    getDocs(collection(db, "globalPolicies"))
  ]);
  const allTypes = typeSnap.docs.map(d => ({ id:d.id, ...d.data() }));
  const allRooms = roomSnap.docs.map(d => ({ id:d.id, ...d.data() }));
  const allFacilities = facilitySnap.docs.map(d => ({ id:d.id, ...d.data() }));
  const allPolicies = policySnap.docs.map(d => ({ id:d.id, ...d.data() }));
  // Room types already store selected facility document IDs in
  // roomFacilityIds / bathroomFacilityIds. Resolve those exact IDs directly.
  // Do not filter by current catalog status/category here: a previously selected
  // facility must remain visible on the public room detail even if its catalog
  // entry is later deactivated or its category label is normalized.
  const facilitiesById = new Map(allFacilities.map(item => [String(item.id), item]));
  const facilityNames = (ids) => (Array.isArray(ids) ? ids : [])
    .map(id => facilitiesById.get(String(id)))
    .filter(item => item && String(item.name || "").trim())
    .map(item => ({ id:item.id, name:String(item.name).trim() }));

  const publicCol = collection(db, "bookingPublicLocations");
  const locationWrites = [];
  for (const city of cities) {
    locationWrites.push(setDoc(doc(publicCol, `city_${city.id}`), {
      type: "city", cityId: city.id, cityName: city.name || "",
      active: city.status === "active", updatedAt: serverTimestamp()
    }));
  }
  for (const branch of branches) {
    const city = cities.find(c => c.id === branch.cityId);
    locationWrites.push(setDoc(doc(publicCol, `branch_${branch.id}`), {
      type: "branch", branchId: branch.id, branchName: branch.name || "",
      cityId: branch.cityId || "", cityName: city?.name || "",
      active: branch.status === "active" && city?.status === "active",
      updatedAt: serverTimestamp()
    }));
  }

  // Publish one curated public configuration document per active branch.
  const configCol = collection(db, "bookingPublicConfig");
  const configWrites = [];
  for (const branch of branches.filter(b => b.status === "active")) {
    const city = cities.find(c => c.id === branch.cityId);
    if (!city || city.status !== "active") continue;

    const branchTypes = allTypes
      .filter(t => t.branchId === branch.id && t.status === "active")
      .map(t => {
        const activeRooms = allRooms.filter(r =>
          r.branchId === branch.id &&
          r.roomTypeId === t.id &&
          r.status === "active"
        );
        return {
          roomTypeId: t.id,
          name: t.name || "",
          status: t.status || "inactive",
          lengthM: Number(t.lengthM || 0),
          widthM: Number(t.widthM || 0),
          areaM2: Number(t.areaM2 || 0),
          electricityIncluded: !!t.electricityIncluded,
          roomFacilityIds: Array.isArray(t.roomFacilityIds) ? t.roomFacilityIds : [],
          bathroomFacilityIds: Array.isArray(t.bathroomFacilityIds) ? t.bathroomFacilityIds : [],
          roomSize: `${Number(t.lengthM || 0)} × ${Number(t.widthM || 0)} m${Number(t.areaM2 || 0) ? ` (${Number(t.areaM2)} m²)` : ""}`,
          roomFacilities: facilityNames(t.roomFacilityIds),
          bathroomFacilities: facilityNames(t.bathroomFacilityIds),
          rates: {
            daily: Number(t.rates?.daily || 0),
            weekly: Number(t.rates?.weekly || 0),
            monthly: Number(t.rates?.monthly || 0),
            yearly: Number(t.rates?.yearly || 0)
          },
          totalActiveRooms: activeRooms.length
        };
      });

    let paymentAccount = {};
    try {
      const accountSnap = await getDoc(doc(db, "branchPaymentAccounts", branch.id));
      if (accountSnap.exists() && accountSnap.data().status === "active") {
        const a = accountSnap.data();
        paymentAccount = {
          bankName: a.bankName || "",
          accountNumber: a.accountNumber || "",
          accountHolder: a.accountHolder || ""
        };
      }
    } catch (error) {
      console.warn(`Rekening cabang ${branch.id} tidak dipublikasikan:`, error);
    }

    configWrites.push(setDoc(doc(configCol, branch.id), {
      branchId: branch.id,
      branchName: branch.name || "",
      cityId: branch.cityId || "",
      cityName: city.name || "",
      active: true,
      roomTypes: branchTypes,
      branchFacilities: (Array.isArray(branch.facilityIds) ? branch.facilityIds : [])
        .map(id => allFacilities.find(item => item.id === id && item.category === "branch" && item.status === "active"))
        .filter(Boolean)
        .map(item => ({ id:item.id, name:item.name || "" })),
      policies: (Array.isArray(branch.policyIds) ? branch.policyIds : [])
        .map(id => allPolicies.find(item => item.id === id && item.status === "active"))
        .filter(Boolean)
        .map(item => ({ id:item.id, name:item.name || "" })),
      paymentAccount,
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }));
  }

  await Promise.all([...locationWrites, ...configWrites]);
}

async function saveCity(event) {
  event.preventDefault();
  if (!isOwner()) return showNotice("Hanya Owner yang dapat mengubah Master Kota.", "error");
  const id = $("cityId").value;
  const data = {
    name: $("cityName").value.trim(),
    status: $("cityStatus").value,
    updatedAt: serverTimestamp()
  };
  if (!data.name) return showNotice("Nama kota wajib diisi.", "error");
  try {
    if (id) await updateDoc(doc(db, "cities", id), data);
    else await addDoc(collection(db, "cities"), { ...data, createdAt:serverTimestamp(), createdBy:currentProfile.uid });
    $("cityDialog").close();
    await loadCities();
    await loadBranches();
    await publishBookingLocations();
    showNotice("Master Kota berhasil disimpan dan lokasi booking dipublikasikan.");
  } catch (error) {
    console.error(error);
    showNotice("Gagal menyimpan kota. Periksa koneksi dan Firestore Rules.", "error");
  }
}
async function saveBranch(event) {
  event.preventDefault();
  if (!isOwner()) return showNotice("Hanya Owner yang dapat mengubah Master Cabang.", "error");
  const id = $("branchId").value;
  readBranchChoices();
  const data = {
    name: $("branchName").value.trim(),
    cityId: $("branchCity").value,
    address: $("branchAddress").value.trim(),
    facilityIds: [...new Set(selectedFacilityIds)],
    policyIds: [...new Set(selectedPolicyIds)],
    status: $("branchStatus").value,
    updatedAt: serverTimestamp()
  };
  if (!data.name || !data.cityId || !data.address) {
    return showNotice("Nama cabang, kota, dan alamat wajib diisi.", "error");
  }
  try {
    if (id) await updateDoc(doc(db, "branches", id), data);
    else await addDoc(collection(db, "branches"), { ...data, createdAt:serverTimestamp(), createdBy:currentProfile.uid });
    $("branchDialog").close();
    await loadBranches();
    await publishBookingLocations();
    showNotice("Master Cabang berhasil disimpan dan lokasi booking dipublikasikan.");
  } catch (error) {
    console.error(error);
    showNotice("Gagal menyimpan cabang. Pastikan kota aktif dan Firestore Rules sudah diperbarui.", "error");
  }
}

$("logoutBtn").addEventListener("click", async () => {
  await logout();
  location.replace("/login/");
});
$("addCityBtn").addEventListener("click", () => openCityDialog());
$("addBranchBtn").addEventListener("click", () => openBranchDialog());
$("cityForm").addEventListener("submit", saveCity);
$("branchForm").addEventListener("submit", saveBranch);

citiesBody.addEventListener("click", event => {
  const button = event.target.closest("[data-city-edit]");
  if (!button) return;
  const city = cities.find(c => c.id === button.dataset.cityEdit);
  if (city) openCityDialog(city);
});
branchesBody.addEventListener("click", event => {
  const button = event.target.closest("[data-branch-edit]");
  if (!button) return;
  const branch = branches.find(b => b.id === button.dataset.branchEdit);
  if (branch) openBranchDialog(branch);
});

watchAuth(async user => {
  if (!user) { location.replace("/login/"); return; }
  try {
    const profileSnap = await getDoc(doc(db, "users", user.uid));
    if (!profileSnap.exists() || profileSnap.data().status !== "active") {
      await logout();
      location.replace("/login/");
      return;
    }
    currentProfile = { uid:user.uid, ...profileSnap.data() };
    $("userLabel").textContent = `${currentProfile.fullName || currentProfile.email} · ${currentProfile.role}`;
    document.querySelectorAll(".owner-only").forEach(el => {
      el.hidden = !isOwner();
    });
    await loadCities();
    await loadBranchCatalogs();
    await loadBranches();
    await publishBookingLocations();
  } catch (error) {
    console.error(error);
    showNotice("Tidak dapat memuat data. Periksa Firestore Rules dan koneksi.", "error");
  }
});
