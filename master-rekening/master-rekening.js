import { watchAuth, logout } from "../firebase/auth.js";
import { db } from "../firebase/firebase-config.js";
import { collection, doc, getDoc, getDocs, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
const $=id=>document.getElementById(id);
let profile=null,branches=[],accounts=[];
const owner=()=>profile?.role==="owner";
const canSeeAll=()=>owner()||profile?.role==="admin_pusat";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function notice(msg,type="success"){$("notice").textContent=msg;$("notice").className=`show ${type}`;}
async function loadBranches(){
 let docs=[];
 if(canSeeAll()){const s=await getDocs(collection(db,"branches"));docs=s.docs;}
 else {const ids=Array.isArray(profile.assignedBranches)?profile.assignedBranches:[];const ss=await Promise.all(ids.map(id=>getDoc(doc(db,"branches",id))));docs=ss.filter(x=>x.exists());}
 branches=docs.map(d=>({id:d.id,...d.data()})).filter(b=>b.status==="active");
 $("branchSelect").innerHTML='<option value="">Pilih cabang</option>'+branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("");
}
async function loadAccounts(){
 let rows=[];
 if(canSeeAll()){
   const s=await getDocs(collection(db,"branchPaymentAccounts"));rows=s.docs.map(d=>({id:d.id,...d.data()}));
 } else {
   rows=(await Promise.all(branches.map(async b=>{const s=await getDoc(doc(db,"branchPaymentAccounts",b.id));return s.exists()?{id:s.id,...s.data()}:null;}))).filter(Boolean);
 }
 accounts=rows;render();
}
function render(){
 const body=$("accountRows");
 if(!accounts.length){body.innerHTML='<tr><td colspan="6">Belum ada rekening yang didaftarkan.</td></tr>';return;}
 body.innerHTML=accounts.map(a=>{const b=branches.find(x=>x.id===a.branchId)||branches.find(x=>x.id===a.id);return `<tr><td><b>${esc(b?.name||a.branchName||a.branchId)}</b></td><td>${esc(a.bankName)}</td><td>${esc(a.accountNumber)}</td><td>${esc(a.accountHolder)}</td><td><span class="pill ${a.status==="active"?"":"off"}">${a.status==="active"?"Aktif":"Nonaktif"}</span></td><td>${owner()?`<button class="action" data-edit="${esc(a.id)}">Edit</button>`:"—"}</td></tr>`}).join("");
 body.querySelectorAll("[data-edit]").forEach(btn=>btn.onclick=()=>open(accounts.find(a=>a.id===btn.dataset.edit)));
}
function open(a=null){
 if(!owner())return;
 $("dialogTitle").textContent=a?"Ubah rekening cabang":"Tambah rekening cabang";
 $("branchSelect").disabled=!!a;
 $("branchSelect").value=a?.branchId||"";
 $("bankName").value=a?.bankName||"";
 $("accountNumber").value=a?.accountNumber||"";
 $("accountHolder").value=a?.accountHolder||"";
 $("status").value=a?.status||"active";
 $("branchId").value=a?.branchId||"";
 $("accountDialog").showModal();
}
$("addBtn").onclick=()=>open();
$("closeDialog").onclick=$("cancelBtn").onclick=()=>$("accountDialog").close();
$("accountForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!owner())return;
 const branchId=$("branchSelect").value, bankName=$("bankName").value.trim(), accountNumber=$("accountNumber").value.trim(), accountHolder=$("accountHolder").value.trim(), status=$("status").value;
 if(!branchId||!bankName||!accountNumber||!accountHolder)return notice("Semua kolom wajib diisi.","error");
 $("saveBtn").disabled=true;
 try{
  const branch=branches.find(b=>b.id===branchId);
  await setDoc(doc(db,"branchPaymentAccounts",branchId),{branchId,branchName:branch?.name||"",bankName,accountNumber,accountHolder,status,updatedAt:serverTimestamp(),updatedBy:profile.uid,...(!accounts.some(a=>a.id===branchId)?{createdAt:serverTimestamp(),createdBy:profile.uid}:{})});
  $("accountDialog").close();await loadAccounts();notice("Rekening cabang berhasil disimpan. Konfigurasi Booking akan menggunakan rekening aktif ini.");
 }catch(err){console.error(err);notice("Gagal menyimpan rekening. Periksa Firestore Rules branchPaymentAccounts.","error");}
 finally{$("saveBtn").disabled=false;}
});
$("logoutBtn").onclick=async()=>{await logout();location.replace("/login/");};
watchAuth(async user=>{
 if(!user){location.replace("/login/");return;}
 try{
  const s=await getDoc(doc(db,"users",user.uid));if(!s.exists()||s.data().status!=="active"){await logout();location.replace("/login/");return;}
  profile={uid:user.uid,...s.data()};$("userLabel").textContent=`${profile.fullName||profile.email} · ${profile.role}`;
  $("addBtn").hidden=!owner();
  await loadBranches();await loadAccounts();
 }catch(err){console.error(err);notice("Tidak dapat memuat data. Periksa akses cabang dan Firestore Rules.","error");}
});