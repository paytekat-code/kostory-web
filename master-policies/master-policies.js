import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import { collection, doc, getDoc, getDocs, addDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
let profile = null;
let policies = [];

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function showNotice(message, type="success") {
  $("notice").textContent = message;
  $("notice").className = `notice show ${type}`;
  window.scrollTo({top:0,behavior:"smooth"});
}
function isOwner() { return profile?.role === "owner"; }
function render() {
  policies.sort((a,b)=>(a.name||"").localeCompare(b.name||"","id"));
  $("policyList").innerHTML = policies.length ? policies.map(p => `
    <div class="policy">
      <span class="policy-name">${esc(p.name)}</span>
      <div class="policy-meta">
        <span class="status ${p.status==="active"?"status-active":"status-inactive"}">${p.status==="active"?"Aktif":"Nonaktif"}</span>
        ${isOwner()?`<button class="small-button" data-edit="${esc(p.id)}">Edit</button>`:""}
      </div>
    </div>`).join("") : '<p class="empty">Belum ada ketentuan umum.</p>';
}
async function loadPolicies() {
  const snap = await getDocs(collection(db,"globalPolicies"));
  policies = snap.docs.map(d=>({id:d.id,...d.data()}));
  render();
}
function openDialog(item=null) {
  $("dialogTitle").textContent = item ? "Edit Ketentuan" : "Tambah Ketentuan";
  $("policyId").value = item?.id || "";
  $("policyName").value = item?.name || "";
  $("policyStatus").value = item?.status || "active";
  $("policyDialog").showModal();
}
async function savePolicy(event) {
  event.preventDefault();
  if (!isOwner()) return showNotice("Hanya Owner yang dapat mengelola Master Ketentuan.", "error");
  const id=$("policyId").value;
  const name=$("policyName").value.trim();
  const status=$("policyStatus").value;
  if (!name) return showNotice("Nama ketentuan wajib diisi.","error");
  const duplicate=policies.some(p=>p.id!==id&&(p.name||"").trim().toLocaleLowerCase("id")===name.toLocaleLowerCase("id"));
  if(duplicate) return showNotice("Nama ketentuan tersebut sudah ada.","error");
  const data={name,status,updatedAt:serverTimestamp()};
  try {
    if(id) await updateDoc(doc(db,"globalPolicies",id),data);
    else await addDoc(collection(db,"globalPolicies"),{...data,createdAt:serverTimestamp(),createdBy:profile.uid});
    $("policyDialog").close();
    await loadPolicies();
    showNotice("Master Ketentuan berhasil disimpan.");
  } catch(error) {
    console.error(error);
    showNotice("Gagal menyimpan ketentuan. Periksa Firestore Rules dan koneksi.","error");
  }
}
$("addPolicyBtn").addEventListener("click",()=>openDialog());
$("policyForm").addEventListener("submit",savePolicy);
$("closeDialog").addEventListener("click",()=>$("policyDialog").close());
$("cancelDialog").addEventListener("click",()=>$("policyDialog").close());
$("policyList").addEventListener("click",event=>{
  const button=event.target.closest("[data-edit]");
  if(!button)return;
  const item=policies.find(p=>p.id===button.dataset.edit);
  if(item)openDialog(item);
});
$("logoutBtn").addEventListener("click",async()=>{await logout();location.replace("/login/");});

watchAuth(async user=>{
  if(!user){location.replace("/login/");return;}
  try{
    const snap=await getDoc(doc(db,"users",user.uid));
    if(!snap.exists()||snap.data().status!=="active"){await logout();location.replace("/login/");return;}
    profile={uid:user.uid,...snap.data()};
    $("userLabel").textContent=`${profile.fullName||profile.email} · ${profile.role}`;
    document.querySelectorAll(".owner-only").forEach(el=>{el.hidden=!isOwner();});
    await loadPolicies();
  }catch(error){console.error(error);showNotice("Tidak dapat memuat katalog ketentuan. Periksa Firestore Rules dan koneksi.","error");}
});
