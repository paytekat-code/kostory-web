import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
const notice = $("notice");
let profile = null;
let facilities = [];

const categoryInfo = {
  room: { list:"roomList", label:"Fasilitas Kamar" },
  bathroom: { list:"bathroomList", label:"Fasilitas Kamar Mandi" },
  branch: { list:"branchList", label:"Fasilitas Umum Cabang" }
};
const isOwner = () => profile?.role === "owner";

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}
function showNotice(message, type = "success") {
  notice.textContent = message;
  notice.className = `notice show ${type}`;
  window.scrollTo({ top:0, behavior:"smooth" });
}
function render() {
  for (const [category, info] of Object.entries(categoryInfo)) {
    const rows = facilities
      .filter(item => item.category === category)
      .sort((a,b) => (a.name || "").localeCompare(b.name || "", "id"));
    $(info.list).innerHTML = rows.length ? rows.map(item => `
      <div class="facility">
        <span class="facility-name">${esc(item.name)}</span>
        <div class="facility-meta">
          <span class="status ${item.status === "active" ? "status-active" : "status-inactive"}">${item.status === "active" ? "Aktif" : "Nonaktif"}</span>
          ${isOwner() ? `<button class="small-button" data-edit="${esc(item.id)}">Edit</button>` : ""}
        </div>
      </div>`).join("") : '<p class="empty">Belum ada fasilitas pada kategori ini.</p>';
  }
}
async function loadFacilities() {
  const snap = await getDocs(collection(db, "globalFacilities"));
  facilities = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  render();
}
function openDialog(category, item = null) {
  $("dialogTitle").textContent = item ? "Edit Fasilitas" : `Tambah ${categoryInfo[category].label}`;
  $("facilityId").value = item?.id || "";
  $("facilityCategory").value = item?.category || category;
  $("facilityName").value = item?.name || "";
  $("facilityStatus").value = item?.status || "active";
  $("facilityDialog").showModal();
}
async function saveFacility(event) {
  event.preventDefault();
  if (!isOwner()) return showNotice("Hanya Owner yang dapat mengelola Master Fasilitas.", "error");
  const id = $("facilityId").value;
  const category = $("facilityCategory").value;
  const name = $("facilityName").value.trim();
  const status = $("facilityStatus").value;
  if (!name || !categoryInfo[category]) return showNotice("Nama dan kategori fasilitas wajib diisi.", "error");
  const duplicate = facilities.some(f =>
    f.id !== id && f.category === category &&
    (f.name || "").trim().toLocaleLowerCase("id") === name.toLocaleLowerCase("id")
  );
  if (duplicate) return showNotice("Nama fasilitas tersebut sudah ada pada kategori ini.", "error");

  const data = { name, category, status, updatedAt:serverTimestamp() };
  try {
    if (id) {
      await updateDoc(doc(db, "globalFacilities", id), data);
    } else {
      await addDoc(collection(db, "globalFacilities"), {
        ...data, createdAt:serverTimestamp(), createdBy:profile.uid
      });
    }
    $("facilityDialog").close();
    await loadFacilities();
    showNotice("Master Fasilitas berhasil disimpan.");
  } catch (error) {
    console.error(error);
    showNotice("Gagal menyimpan fasilitas. Periksa Firestore Rules dan koneksi.", "error");
  }
}

document.querySelectorAll("[data-add]").forEach(button => {
  button.addEventListener("click", () => openDialog(button.dataset.add));
});
document.body.addEventListener("click", event => {
  const button = event.target.closest("[data-edit]");
  if (!button) return;
  const item = facilities.find(f => f.id === button.dataset.edit);
  if (item) openDialog(item.category, item);
});
$("facilityForm").addEventListener("submit", saveFacility);
$("closeFacilityDialog").addEventListener("click", () => $("facilityDialog").close());
$("cancelFacilityDialog").addEventListener("click", () => $("facilityDialog").close());
$("logoutBtn").addEventListener("click", async () => {
  await logout();
  location.replace("/login/");
});

watchAuth(async user => {
  if (!user) { location.replace("/login/"); return; }
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists() || snap.data().status !== "active") {
      await logout();
      location.replace("/login/");
      return;
    }
    profile = { uid:user.uid, ...snap.data() };
    $("userLabel").textContent = `${profile.fullName || profile.email} · ${profile.role}`;
    document.querySelectorAll(".owner-only").forEach(el => { el.hidden = !isOwner(); });
    await loadFacilities();
  } catch (error) {
    console.error(error);
    showNotice("Tidak dapat memuat katalog fasilitas. Periksa Firestore Rules dan koneksi.", "error");
  }
});
