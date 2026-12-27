import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import {
  collection, doc, getDoc, getDocs, setDoc, serverTimestamp,
  query, where, documentId
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = id => document.getElementById(id);
let profile = null;
let branches = [];
let selectedBranchId = "";
let canEdit = false;

function showNotice(message,type="success"){
  $("notice").textContent=message;
  $("notice").className=`notice show ${type}`;
  window.scrollTo({top:0,behavior:"smooth"});
}
function money(value){
  return new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(value||0));
}
function setFormDisabled(disabled){
  ["depositAmount","guestDailyRate","guestMonthlyRate","saveBtn"].forEach(id=>$(id).disabled=disabled);
}
function clearForm(){
  $("depositAmount").value="";
  $("guestDailyRate").value="";
  $("guestMonthlyRate").value="";
  $("updatedInfo").textContent="Belum ada pengaturan untuk cabang ini.";
}
async function loadBranches(){
  let snap;
  if(profile.role==="pengurus_cabang"){
    const ids=Array.isArray(profile.assignedBranches)?profile.assignedBranches:[];
    if(!ids.length){branches=[];return;}
    const chunks=[];
    for(let i=0;i<ids.length;i+=30){
      const q=query(collection(db,"branches"),where(documentId(),"in",ids.slice(i,i+30)));
      chunks.push(await getDocs(q));
    }
    branches=chunks.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()})));
  }else{
    snap=await getDocs(collection(db,"branches"));
    branches=snap.docs.map(d=>({id:d.id,...d.data()}));
  }
  branches.sort((a,b)=>(a.name||"").localeCompare(b.name||"","id"));
}
function renderBranches(){
  const active=branches.filter(b=>b.status==="active");
  $("branchSelect").innerHTML=active.length
    ? '<option value="">Pilih cabang...</option>'+active.map(b=>`<option value="${b.id}">${escapeHtml(b.name)}</option>`).join("")
    : '<option value="">Tidak ada cabang aktif yang dapat ditampilkan</option>';
  $("branchSelect").disabled=!active.length;
}
function escapeHtml(value=""){
  return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function loadRates(branchId){
  selectedBranchId=branchId;
  clearForm();
  if(!branchId){setFormDisabled(true);$("branchStatus").textContent="Pilih cabang untuk melihat pengaturannya.";return;}
  $("branchStatus").textContent=branches.find(b=>b.id===branchId)?.address||"";
  setFormDisabled(true);
  try{
    const snap=await getDoc(doc(db,"branchRates",branchId));
    if(snap.exists()){
      const data=snap.data();
      $("depositAmount").value=data.depositAmount??0;
      $("guestDailyRate").value=data.guestDailyRate??0;
      $("guestMonthlyRate").value=data.guestMonthlyRate??0;
      $("updatedInfo").textContent=`Pengaturan tersedia. Terakhir diperbarui oleh ${data.updatedBy===profile.uid?"akun ini":"pengguna berwenang"}.`;
    }else{
      $("updatedInfo").textContent="Belum ada pengaturan. Isi nominal lalu simpan.";
    }
    setFormDisabled(!canEdit);
  }catch(error){
    console.error(error);
    showNotice("Gagal membaca pengaturan cabang. Periksa Firestore Rules.", "error");
  }
}
async function saveRates(event){
  event.preventDefault();
  if(!canEdit||!selectedBranchId)return;
  const values={
    branchId:selectedBranchId,
    depositAmount:Number($("depositAmount").value),
    guestDailyRate:Number($("guestDailyRate").value),
    guestMonthlyRate:Number($("guestMonthlyRate").value),
    updatedAt:serverTimestamp(),
    updatedBy:profile.uid
  };
  if(Object.values(values).some(v=>typeof v==="number"&&(!Number.isFinite(v)||v<0))){
    showNotice("Nominal harus berupa angka nol atau lebih.","error");return;
  }
  $("saveBtn").disabled=true;
  try{
    await setDoc(doc(db,"branchRates",selectedBranchId),values);
    $("updatedInfo").textContent="Pengaturan berhasil disimpan. Perubahan berlaku untuk transaksi baru.";
    showNotice("Tarif dan deposit cabang berhasil disimpan.");
  }catch(error){
    console.error(error);
    showNotice("Gagal menyimpan. Pastikan Firestore Rules terbaru sudah dipublikasikan.","error");
  }finally{
    $("saveBtn").disabled=!canEdit;
  }
}
$("branchSelect").addEventListener("change",e=>loadRates(e.target.value));
$("ratesForm").addEventListener("submit",saveRates);
$("logoutBtn").addEventListener("click",async()=>{await logout();location.replace("/login/");});

watchAuth(async user=>{
  if(!user){location.replace("/login/");return;}
  try{
    const userSnap=await getDoc(doc(db,"users",user.uid));
    if(!userSnap.exists()||userSnap.data().status!=="active"){await logout();location.replace("/login/");return;}
    profile={uid:user.uid,...userSnap.data()};
    $("userLabel").textContent=`${profile.fullName||profile.email} · ${profile.role}`;
    canEdit=["owner","admin_pusat"].includes(profile.role);
    $("accessLabel").textContent=canEdit?"Dapat mengubah nominal":"Hanya dapat melihat";
    $("saveBtn").hidden=!canEdit;
    await loadBranches();
    renderBranches();
    if(profile.role==="pengurus_cabang"&&branches.length===1){
      $("branchSelect").value=branches[0].id;
      await loadRates(branches[0].id);
    }else{
      setFormDisabled(true);
      $("branchStatus").textContent=branches.length?"Pilih cabang untuk melihat nominal.":"Belum ada cabang yang dapat ditampilkan.";
    }
  }catch(error){
    console.error(error);
    showNotice("Gagal memuat cabang. Periksa data profil dan Firestore Rules.","error");
  }
});
