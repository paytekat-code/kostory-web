import {onAuthStateChanged} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {collection,doc,getDoc,getDocs,query,where,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import {auth,db} from "../../firebase/firebase-config.js";
const $=id=>document.getElementById(id);
let profile=null,active=[],branches=[],selected=null,rooms=[],roomTypes=[];
const money=n=>Number(n||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0});
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const canBranch=id=>profile.role!=="pengurus_cabang"||(profile.assignedBranches||[]).includes(id);
const isAdmin=()=>["owner","admin_pusat"].includes(profile.role);
function blockId(roomId,bookingId){return `${roomId}__${bookingId||"transfer"}`}
async function load(){
 $("list").textContent="Memuat penghuni aktif...";
 try{
  const occSnaps=profile.role==="pengurus_cabang"?await Promise.all((profile.assignedBranches||[]).map(id=>getDocs(query(collection(db,"occupancies"),where("branchId","==",id))))):[await getDocs(query(collection(db,"occupancies"),where("status","==","active")))];
  active=occSnaps.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).filter(o=>o.status==="active");
  if(profile.role==="pengurus_cabang"){
   const bs=await Promise.all((profile.assignedBranches||[]).map(id=>getDoc(doc(db,"branches",id))));
   branches=bs.filter(x=>x.exists()).map(x=>({id:x.id,...x.data()}));
   const ts=await Promise.all((profile.assignedBranches||[]).map(id=>getDocs(query(collection(db,"roomTypes"),where("branchId","==",id)))));
   roomTypes=ts.flatMap(x=>x.docs.map(d=>({id:d.id,...d.data()})));
  }else{
   const [bs,ts]=await Promise.all([getDocs(collection(db,"branches")),getDocs(collection(db,"roomTypes"))]);
   branches=bs.docs.map(d=>({id:d.id,...d.data()}));roomTypes=ts.docs.map(d=>({id:d.id,...d.data()}));
  }
  render();
  const requested=new URLSearchParams(location.search).get("occupancyId");
  if(requested){const target=active.find(o=>o.id===requested);if(target)openTransfer(target);else $("list").insertAdjacentHTML("afterbegin",'<p class="feedback error">Occupancy dari profil tidak ditemukan atau tidak aktif.</p>');}
 }catch(e){console.error(e);$("list").textContent="Gagal memuat data: "+e.message}
}
function render(){
 const term=$("search").value.trim().toLowerCase(),old=$("branch").value||"all";
 $("branch").innerHTML='<option value="all">Semua cabang</option>'+branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name||b.branchName||b.id)}</option>`).join("");
 $("branch").value=branches.some(b=>b.id===old)?old:"all";$("count-active").textContent=active.length;
 const rows=active.filter(o=>($("branch").value==="all"||o.branchId===$("branch").value)&&(!term||[o.tenantName,o.roomNumber,o.bookingId,o.branchName].join(" ").toLowerCase().includes(term)));
 $("result-count").textContent=`${rows.length} penghuni`;
 $("list").innerHTML=rows.length?rows.map(o=>`<article class="person"><div><strong>${esc(o.tenantName||"Nama belum tersedia")} · Kamar ${esc(o.roomNumber||"-")}</strong><small>${esc(o.branchName||o.branchId)} · ${esc(o.roomTypeName||"-")} · Check-in ${esc(o.actualCheckIn||"-")}</small><small>Booking: ${esc(o.bookingId||"-")} · Token awal ${Number(o.initialMeterKwh||0)} kWh</small></div><button data-transfer="${esc(o.id)}">Transfer Kamar</button></article>`).join(""):'<div class="empty">Tidak ada penghuni aktif pada filter ini.</div>';
 document.querySelectorAll("[data-transfer]").forEach(b=>b.onclick=()=>openTransfer(active.find(o=>o.id===b.dataset.transfer)));
}
function openTransfer(o){
 if(!o||o.status!=="active")return;selected=o;
 $("dialog-title").textContent=`Transfer Kamar · ${o.tenantName||"Penghuni"}`;
 $("tenant-summary").innerHTML=`<b>${esc(o.tenantName||"-")}</b><br>${esc(o.branchName||o.branchId)} · Kamar ${esc(o.roomNumber||"-")} · ${esc(o.roomTypeName||"-")}<br>Booking: ${esc(o.bookingId||"-")} · Deposit tetap tercatat dan tidak dikembalikan saat transfer.`;
 const options=branches.filter(b=>isAdmin()||b.id===o.branchId);
 $("target-branch").innerHTML=options.map(b=>`<option value="${esc(b.id)}">${esc(b.name||b.branchName||b.id)}</option>`).join("");
 $("target-branch").value=o.branchId;$("transfer-date").value=today();$("old-initial").value=Number(o.initialMeterKwh||0);$("old-final").value="";$("old-notes").value="";$("new-initial").value="";$("notes").value="";
 $("new-price").value=Number(o.agreedPrice??o.roomPrice??0);$("old-price-label").textContent=money(o.agreedPrice??o.roomPrice??0);$("form-feedback").textContent="";
 updateApprovalNote();$("transfer-dialog").showModal();loadTargetRooms();
}
function updateApprovalNote(){
 const cross=$("target-branch").value!==selected?.branchId;
 $("approval-note").textContent=cross?"Transfer antar cabang hanya dapat diproses oleh Admin Pusat atau Owner.":"Transfer dalam cabang yang sama dapat diproses Pengurus Cabang.";
}
async function loadTargetRooms(){
 if(!selected)return;const branchId=$("target-branch").value;$("target-room").innerHTML='<option value="">Memuat kamar...</option>';
 try{
  const [roomSnap,occSnap,blockSnap]=await Promise.all([
   getDocs(query(collection(db,"rooms"),where("branchId","==",branchId),where("status","==","active"))),
   getDocs(query(collection(db,"occupancies"),where("branchId","==",branchId))),
   getDocs(query(collection(db,"bookingPublicAvailability"),where("branchId","==",branchId)))
  ]);
  const occupied=new Set(occSnap.docs.filter(d=>d.data().status==="active").map(d=>d.data().roomId));
  const blocked=new Set(blockSnap.docs.map(d=>d.data().roomId));
  rooms=roomSnap.docs.map(d=>({id:d.id,...d.data()})).filter(r=>r.id!==selected.roomId&&!occupied.has(r.id)&&!blocked.has(r.id));
  $("target-room").innerHTML=rooms.length?'<option value="">Pilih kamar tujuan</option>'+rooms.map(r=>`<option value="${esc(r.id)}">${esc(r.roomNumber)} · ${esc(roomTypes.find(t=>t.id===r.roomTypeId)?.name||"Tipe kamar")}</option>`).join(""):'<option value="">Tidak ada kamar tersedia</option>';
 }catch(e){$("target-room").innerHTML='<option value="">Gagal memuat kamar</option>';$("form-feedback").textContent="Gagal memuat kamar tujuan: "+e.message}
}
function selectedRoom(){return rooms.find(r=>r.id===$("target-room").value)}
function updatePrice(){
 const r=selectedRoom(),type=roomTypes.find(t=>t.id===r?.roomTypeId),duration=selected?.duration||"monthly",rate=Number(type?.rates?.[duration]||0);
 if(r&&rate>0)$("new-price").value=rate;
 $("new-price-label").textContent=money($("new-price").value);const diff=Number($("new-price").value||0)-Number(selected?.agreedPrice??selected?.roomPrice??0);
 $("price-difference").textContent=diff>0?`Tambahan ${money(diff)}`:diff<0?`Lebih murah ${money(Math.abs(diff))} · tanpa refund`:"Tidak ada selisih";
}
function readForm(){
 const room=selectedRoom(),branch=branches.find(b=>b.id===$("target-branch").value);
 return {transferDate:$("transfer-date").value,targetBranchId:branch?.id,targetBranchName:branch?.name||branch?.branchName||branch?.id,targetRoom:room,newPrice:Number($("new-price").value),oldFinal:Number($("old-final").value),newInitial:Number($("new-initial").value),oldNotes:$("old-notes").value.trim(),notes:$("notes").value.trim()};
}
function validate(v){
 if(!v.transferDate)return "Tanggal transfer wajib diisi.";
 if(!v.targetBranchId||!v.targetRoom)return "Pilih cabang dan kamar tujuan.";
 if(v.targetBranchId!==selected.branchId&&!isAdmin())return "Transfer antar cabang hanya dapat diproses Admin Pusat atau Owner.";
 if(!Number.isFinite(v.newPrice)||v.newPrice<0)return "Harga kamar baru tidak valid.";
 if(!Number.isFinite(v.oldFinal)||v.oldFinal<0||!Number.isFinite(v.newInitial)||v.newInitial<0)return "Token akhir dan token awal wajib diisi dengan angka 0 atau lebih.";
 if(v.transferDate<selected.actualCheckIn)return "Tanggal transfer tidak boleh sebelum tanggal Check-in penghuni.";
 if(!canBranch(selected.branchId))return "Anda tidak memiliki akses ke cabang asal.";
 return "";
}
async function submitTransfer(ev){
 ev.preventDefault();if(!selected)return;const v=readForm(),err=validate(v);if(err){$("form-feedback").textContent=err;return}
 const cross=v.targetBranchId!==selected.branchId;
 if(!confirm(`Proses transfer ${selected.tenantName} ke ${v.targetBranchName}, kamar ${v.targetRoom.roomNumber}?\nDeposit tetap tercatat. Harga lebih murah tidak menghasilkan refund otomatis.`))return;
 $("submit-transfer").disabled=true;$("form-feedback").textContent="Memproses transfer secara aman...";
 try{
  const transferRef=doc(collection(db,"roomTransfers")),oldRef=doc(db,"occupancies",selected.id),newRef=doc(collection(db,"occupancies")),roomRef=doc(db,"rooms",v.targetRoom.id),lockRef=doc(db,"roomAssignmentLocks",v.targetRoom.id),oldPublic=doc(db,"bookingPublicAvailability",blockId(selected.roomId,selected.bookingId||selected.id)),newPublic=doc(db,"bookingPublicAvailability",blockId(v.targetRoom.id,selected.bookingId||selected.id));
  // Firestore Web SDK transaction.get() hanya menerima DocumentReference,
  // bukan Query. Ambil kandidat dokumen lebih dahulu, lalu baca ulang seluruh
  // dokumen kandidat di dalam transaksi sebelum melakukan penulisan.
  const [occCandidates,blockCandidates]=await Promise.all([
   getDocs(query(collection(db,"occupancies"),where("branchId","==",v.targetBranchId))),
   getDocs(query(collection(db,"bookingPublicAvailability"),where("branchId","==",v.targetBranchId)))
  ]);
  const occRefs=occCandidates.docs.map(d=>doc(db,"occupancies",d.id));
  const blockRefs=blockCandidates.docs.map(d=>doc(db,"bookingPublicAvailability",d.id));
  const oldLockRef=doc(db,"roomAssignmentLocks",selected.roomId);
  await runTransaction(db,async tx=>{
   const fixedReads=[tx.get(oldRef),tx.get(roomRef),tx.get(lockRef),tx.get(oldLockRef),tx.get(oldPublic)];
   const candidateReads=[...occRefs.map(ref=>tx.get(ref)),...blockRefs.map(ref=>tx.get(ref))];
   const snapshots=await Promise.all([...fixedReads,...candidateReads]);
   const [oldSnap,roomSnap,lockSnap,oldLockSnap,oldPublicSnap]=snapshots.slice(0,5);
   const occSnaps=snapshots.slice(5,5+occRefs.length);
   const blockSnaps=snapshots.slice(5+occRefs.length);
   if(!oldSnap.exists()||oldSnap.data().status!=="active")throw new Error("Occupancy asal sudah tidak aktif. Muat ulang.");
   const latest=oldSnap.data();
   if(!canBranch(latest.branchId))throw new Error("Akses cabang asal tidak diizinkan.");
   if(v.targetBranchId!==latest.branchId&&!isAdmin())throw new Error("Transfer antar cabang memerlukan Admin Pusat/Owner.");
   if(!roomSnap.exists()||roomSnap.data().status!=="active"||roomSnap.data().branchId!==v.targetBranchId)throw new Error("Kamar tujuan tidak aktif atau cabang tidak sesuai.");
   if(lockSnap.exists()&&lockSnap.data().branchId&&lockSnap.data().branchId!==v.targetBranchId)throw new Error("Lock kamar tujuan tidak cocok dengan cabang.");
   if(occSnaps.some(snap=>snap.exists()&&snap.data().roomId===v.targetRoom.id&&snap.data().status==="active"))throw new Error("Kamar tujuan sudah memiliki occupancy aktif.");
   if(blockSnaps.some(snap=>snap.exists()&&snap.data().roomId===v.targetRoom.id))throw new Error("Kamar tujuan sedang diblokir Booking atau occupancy.");
   const room=roomSnap.data(),type=roomTypes.find(t=>t.id===room.roomTypeId);
   const transferData={transferId:transferRef.id,tenantId:latest.tenantId||null,tenantName:latest.tenantName||"",tenantPhone:latest.tenantPhone||"",bookingId:latest.bookingId||null,fromOccupancyId:selected.id,fromBranchId:latest.branchId,fromBranchName:latest.branchName||latest.branchId,fromRoomId:latest.roomId,fromRoomNumber:latest.roomNumber||"",toBranchId:v.targetBranchId,toBranchName:v.targetBranchName,toRoomId:v.targetRoom.id,toRoomNumber:room.roomNumber,toRoomTypeId:room.roomTypeId,toRoomTypeName:type?.name||"",transferDate:v.transferDate,oldInitialMeterKwh:Number(latest.initialMeterKwh||0),oldFinalMeterKwh:v.oldFinal,newInitialMeterKwh:v.newInitial,newPrice:v.newPrice,oldRoomConditionNotes:v.oldNotes,notes:v.notes,transferType:cross?"cross_branch":"same_branch",status:"completed",processedBy:auth.currentUser.uid,processedAt:serverTimestamp()};
   const newData={...latest,branchId:v.targetBranchId,branchName:v.targetBranchName,roomId:v.targetRoom.id,roomNumber:room.roomNumber,roomTypeId:room.roomTypeId,roomTypeName:type?.name||"",roomPrice:v.newPrice,agreedPrice:v.newPrice,originalCheckIn:latest.originalCheckIn||latest.actualCheckIn,actualCheckIn:v.transferDate,initialMeterKwh:v.newInitial,checkOutDate:null,status:"active",previousOccupancyId:selected.id,transferId:transferRef.id,transferDate:v.transferDate,createdAt:serverTimestamp(),createdBy:auth.currentUser.uid,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid,transferSnapshot:transferData};
   tx.update(oldRef,{status:"transferred",checkOutDate:v.transferDate,transfer:transferData,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
   tx.set(newRef,newData);
   const lock=lockSnap.exists()?lockSnap.data():{};
   tx.set(lockRef,{...lock,branchId:v.targetBranchId,roomId:v.targetRoom.id,version:Number(lock.version||0)+1,activeOccupancyId:newRef.id,lastTransferId:transferRef.id,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
   if(oldLockSnap.exists()&&oldLockSnap.data().activeOccupancyId===selected.id){
    tx.update(oldLockRef,{activeOccupancyId:null,version:Number(oldLockSnap.data().version||0)+1,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
   }
   if(oldPublicSnap.exists())tx.delete(oldPublic);
   tx.set(newPublic,{branchId:v.targetBranchId,roomTypeId:room.roomTypeId,roomId:v.targetRoom.id,startDate:v.transferDate,endDate:null,blocksUntilReleased:true,status:"occupied",updatedAt:serverTimestamp()});
   tx.set(transferRef,{...transferData,toOccupancyId:newRef.id,createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
  });
  $("transfer-dialog").close();$("result-title").textContent="Transfer berhasil";$("result-message").textContent=`${selected.tenantName} berhasil dipindahkan ke ${v.targetBranchName}, kamar ${v.targetRoom.roomNumber}. Penghuni tetap aktif, deposit tidak dikembalikan, dan riwayat kamar lama tersimpan.`;$("result-dialog").showModal();selected=null;await load();
 }catch(e){console.error(e);$("form-feedback").textContent="Transfer gagal: "+e.message}
 finally{$("submit-transfer").disabled=false}
}
onAuthStateChanged(auth,async user=>{if(!user){$("list").textContent="Silakan login melalui halaman login Kostory.";return}try{const s=await getDoc(doc(db,"users",user.uid));if(!s.exists()||s.data().status!=="active")throw new Error("Akun tidak aktif.");profile=s.data();if(!["owner","admin_pusat","pengurus_cabang"].includes(profile.role))throw new Error("Akses ditolak.");$("user-label").textContent=profile.fullName||user.email;await load()}catch(e){$("list").textContent=e.message}});
$("reload").onclick=load;$("search").oninput=render;$("branch").onchange=render;$("close-dialog").onclick=()=>$("transfer-dialog").close();$("cancel").onclick=()=>$("transfer-dialog").close();$("transfer-form").onsubmit=submitTransfer;$("target-branch").onchange=()=>{updateApprovalNote();loadTargetRooms()};$("target-room").onchange=updatePrice;$("new-price").oninput=updatePrice;$("close-result").onclick=()=>$("result-dialog").close();$("done").onclick=()=>$("result-dialog").close();
