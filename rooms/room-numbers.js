import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, serverTimestamp,
  query, where, documentId
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
let profile = null, branches = [], roomTypes = [], rooms = [], selectedBranch = "", editing = null;

const isOwner = () => profile?.role === "owner";
const canPropose = () => ["admin_pusat", "pengurus_cabang"].includes(profile?.role);

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}
function notice(message, type = "success") {
  $("notice").textContent = message;
  $("notice").className = `notice show ${type}`;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function renderBranches() {
  const active = branches.filter(b => b.status === "active");
  $("branchSelect").innerHTML = active.length
    ? '<option value="">Pilih cabang...</option>' + active.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join("")
    : '<option value="">Tidak ada cabang aktif</option>';
}
function typeName(typeId) {
  return roomTypes.find(t => t.id === typeId)?.name || "Tipe kamar tidak ditemukan";
}
function renderRooms() {
  const sorted = [...rooms].sort((a,b) => (a.roomNumber || "").localeCompare(b.roomNumber || "", "id", {numeric:true}));
  $("roomList").innerHTML = sorted.length ? `<div class="room-grid">${sorted.map(room => `
    <article class="room-card">
      <div class="room-head">
        <span class="room-name">Kamar ${esc(room.roomNumber)}</span>
        <div class="room-actions">
          <span class="status ${room.status === "active" ? "" : "inactive"}">${room.status === "active" ? "Aktif" : "Nonaktif"}</span>
          ${isOwner() ? `<button class="small" type="button" data-edit="${room.id}">Edit</button>` : ""}
        </div>
      </div>
      <div class="room-meta">${esc(typeName(room.roomTypeId))}</div>
    </article>`).join("")}</div>` : '<p class="empty">Belum ada nomor kamar untuk cabang ini.</p>';
}
async function loadRooms() {
  if (!selectedBranch) { rooms = []; renderRooms(); return; }
  const snap = await getDocs(query(collection(db, "rooms"), where("branchId", "==", selectedBranch)));
  rooms = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  renderRooms();
}
async function loadTypes() {
  if (!selectedBranch) { roomTypes = []; return; }
  const snap = await getDocs(query(collection(db, "roomTypes"), where("branchId", "==", selectedBranch)));
  roomTypes = snap.docs.map(d => ({ id:d.id, ...d.data() }));
}
function renderTypeOptions(selectedId = "") {
  const available = roomTypes.filter(t => t.status === "active" || t.id === selectedId);
  $("roomTypeSelect").innerHTML = '<option value="">Pilih tipe kamar...</option>' +
    available.map(t => `<option value="${t.id}" ${t.id === selectedId ? "selected" : ""}>${esc(t.name)}${t.status === "inactive" ? " (Nonaktif)" : ""}</option>`).join("");
}
function openDialog(item = null) {
  editing = item;
  $("dialogTitle").textContent = item ? "Edit Nomor Kamar" : "Tambah Nomor Kamar";
  $("roomId").value = item?.id || "";
  $("roomNumber").value = item?.roomNumber || "";
  $("roomStatus").value = item?.status || "active";
  renderTypeOptions(item?.roomTypeId || "");
  $("roomDialog").showModal();
}
function payload() {
  return {
    branchId: selectedBranch,
    roomNumber: $("roomNumber").value.trim(),
    roomTypeId: $("roomTypeSelect").value,
    status: $("roomStatus").value
  };
}
async function save(event) {
  event.preventDefault();
  if (!selectedBranch) return notice("Pilih cabang terlebih dahulu.", "error");
  const data = payload();
  if (!data.roomNumber || !data.roomTypeId) return notice("Nomor kamar dan tipe kamar wajib dipilih.", "error");
  const duplicate = rooms.some(r => r.id !== editing?.id &&
    String(r.roomNumber || "").trim().toLowerCase() === data.roomNumber.toLowerCase());
  if (duplicate) return notice("Nomor kamar sudah digunakan pada cabang ini.", "error");
  try {
    if (isOwner()) {
      if (editing) {
        await updateDoc(doc(db, "rooms", editing.id), {
          ...data, updatedAt: serverTimestamp(), updatedBy: profile.uid
        });
      } else {
        await addDoc(collection(db, "rooms"), {
          ...data, createdAt: serverTimestamp(), createdBy: profile.uid,
          updatedAt: serverTimestamp(), updatedBy: profile.uid
        });
      }
    } else if (canPropose()) {
      await addDoc(collection(db, "roomProposals"), {
        branchId: selectedBranch,
        roomId: editing?.id || null,
        action: editing ? "update" : "create",
        payload: data,
        reason: "Usulan perubahan nomor kamar",
        status: "pending",
        createdAt: serverTimestamp(),
        createdBy: profile.uid
      });
    } else {
      return notice("Akun tidak memiliki izin untuk tindakan ini.", "error");
    }
    $("roomDialog").close();
    await loadRooms();
    notice(isOwner() ? "Nomor kamar berhasil disimpan." : "Usulan nomor kamar berhasil dikirim kepada Owner.");
  } catch (error) {
    console.error(error);
    notice("Gagal menyimpan. Periksa Firestore Rules untuk koleksi rooms dan roomProposals.", "error");
  }
}
async function loadBranchList() {
  if (profile.role === "pengurus_cabang") {
    const ids = profile.assignedBranches || [];
    for (let i = 0; i < ids.length; i += 30) {
      const snap = await getDocs(query(collection(db, "branches"), where(documentId(), "in", ids.slice(i, i + 30))));
      branches.push(...snap.docs.map(d => ({ id:d.id, ...d.data() })));
    }
  } else {
    const snap = await getDocs(collection(db, "branches"));
    branches = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  }
}

$("branchSelect").addEventListener("change", async event => {
  selectedBranch = event.target.value;
  $("addBtn").disabled = !selectedBranch;
  try {
    await Promise.all([loadTypes(), loadRooms()]);
  } catch (error) {
    console.error(error);
    notice("Gagal memuat tipe kamar atau nomor kamar. Periksa Firestore Rules.", "error");
  }
});
$("addBtn").addEventListener("click", () => openDialog());
$("roomList").addEventListener("click", event => {
  const button = event.target.closest("[data-edit]");
  if (!button) return;
  const item = rooms.find(r => r.id === button.dataset.edit);
  if (item) openDialog(item);
});
$("roomForm").addEventListener("submit", save);
$("closeDialog").addEventListener("click", () => $("roomDialog").close());
$("cancelDialog").addEventListener("click", () => $("roomDialog").close());
$("logoutBtn").addEventListener("click", async () => {
  await logout();
  location.replace("/login/");
});

watchAuth(async user => {
  if (!user) { location.replace("/login/"); return; }
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists() || snap.data().status !== "active") {
      await logout(); location.replace("/login/"); return;
    }
    profile = { uid:user.uid, ...snap.data() };
    $("userLabel").textContent = `${profile.fullName || profile.email} · ${profile.role}`;
    $("addBtn").hidden = !isOwner() && !canPropose();
    $("addBtn").textContent = isOwner() ? "+ Tambah Nomor Kamar" : "+ Ajukan Nomor Kamar";
    await loadBranchList();
    renderBranches();
    $("addBtn").disabled = true;
  } catch (error) {
    console.error(error);
    notice("Gagal memuat data. Periksa profil dan Firestore Rules.", "error");
  }
});
