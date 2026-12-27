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
  fillCityOptions(branch?.cityId || "");
  $("branchDialog").showModal();
}

// Publikasikan hanya nama kota/cabang dan status yang aman untuk formulir publik.
// Data master asli tetap memerlukan login; formulir publik membaca bookingPublicLocations.
async function publishBookingLocations() {
  if (!isOwner()) return;
  const publicCol = collection(db, "bookingPublicLocations");
  const writes = [];
  for (const city of cities) {
    writes.push(setDoc(doc(publicCol, `city_${city.id}`), {
      type: "city", cityId: city.id, cityName: city.name || "",
      active: city.status === "active", updatedAt: serverTimestamp()
    }));
  }
  for (const branch of branches) {
    const city = cities.find(c => c.id === branch.cityId);
    writes.push(setDoc(doc(publicCol, `branch_${branch.id}`), {
      type: "branch", branchId: branch.id, branchName: branch.name || "",
      cityId: branch.cityId || "", cityName: city?.name || "",
      active: branch.status === "active" && city?.status === "active",
      updatedAt: serverTimestamp()
    }));
  }
  await Promise.all(writes);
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
  const data = {
    name: $("branchName").value.trim(),
    cityId: $("branchCity").value,
    address: $("branchAddress").value.trim(),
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
    await loadBranches();
    await publishBookingLocations();
  } catch (error) {
    console.error(error);
    showNotice("Tidak dapat memuat data. Periksa Firestore Rules dan koneksi.", "error");
  }
});
