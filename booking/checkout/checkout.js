import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { collection, doc, getDoc, getDocs, query, where, runTransaction, serverTimestamp, deleteDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db } from "../../firebase/firebase-config.js";
const $=id=>document.getElementById(id);
let profile=null,occupancies=[],selected=null,lastResult=null,roomHistory=[];
const money=n=>Number(n||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0});
const dateToday=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function branchAllowed(branchId){return profile.role!=="pengurus_cabang"||(profile.assignedBranches||[]).includes(branchId)}
async function load(){
 $("list").textContent="Memuat data penghuni aktif...";
 try{
  let snaps=[];
  if(profile.role==="pengurus_cabang"){
   for(const branchId of (profile.assignedBranches||[]))snaps.push(await getDocs(query(collection(db,"occupancies"),where("branchId","==",branchId))));
  }else snaps=[await getDocs(query(collection(db,"occupancies"),where("status","==","active")))];
  occupancies=snaps.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).filter(o=>o.status==="active").sort((a,b)=>String(a.tenantName||"").localeCompare(String(b.tenantName||"")));
  render();
  const requested=new URLSearchParams(location.search).get("occupancyId");
  if(requested){const target=occupancies.find(o=>o.id===requested);if(target)openCheckout(target);else $("list").insertAdjacentHTML("afterbegin",'<p class="feedback error">Occupancy dari profil tidak ditemukan atau tidak aktif.</p>');}
 }catch(e){console.error(e);$("list").textContent="Gagal memuat data: "+e.message}
}
function render(){
 const term=$("search").value.trim().toLowerCase(),old=$("branch").value||"all";
 const branches=[...new Map(occupancies.map(o=>[o.branchId,{id:o.branchId,name:o.branchName||o.branchId}])).values()];
 $("branch").innerHTML='<option value="all">Semua cabang</option>'+branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("");
 $("branch").value=branches.some(b=>b.id===old)?old:"all";
 $("count-active").textContent=occupancies.length;$("count-branches").textContent=branches.length;
 const rows=occupancies.filter(o=>( $("branch").value==="all"||o.branchId===$("branch").value)&&(!term||[o.tenantName,o.roomNumber,o.bookingId,o.branchName].join(" ").toLowerCase().includes(term)));
 $("result-count").textContent=`${rows.length} penghuni`;
 $("list").innerHTML=rows.length?rows.map(o=>`<article class="person"><div><strong>${esc(o.tenantName||"Nama belum tersedia")} · Kamar ${esc(o.roomNumber||"-")}</strong><small>${esc(o.branchName||o.branchId||"-")} · ${esc(o.roomTypeName||"-")} · Check-in ${esc(o.actualCheckIn||"-")}</small><small>ID Booking: ${esc(o.bookingId||"-")} · Token awal: ${Number(o.initialMeterKwh||0)} kWh</small></div><button data-checkout="${esc(o.id)}">Proses Check-out</button></article>`).join(""):'<div class="empty">Tidak ada penghuni aktif pada filter ini.</div>';
 document.querySelectorAll("[data-checkout]").forEach(b=>b.onclick=()=>openCheckout(occupancies.find(o=>o.id===b.dataset.checkout)));
}

async function loadRoomHistory(o){
 roomHistory=[];
 if(!o)return [];
 const found=new Map();
 const add=s=>s.docs.forEach(d=>found.set(d.id,{id:d.id,...d.data()}));
 if(profile.role==="owner"||profile.role==="admin_pusat"){
  add(await getDocs(collection(db,"roomTransfers")));
 }else{
  const branches=[...new Set(profile.assignedBranches||[])];
  const jobs=[];
  for(const branchId of branches){
   jobs.push(getDocs(query(collection(db,"roomTransfers"),where("fromBranchId","==",branchId))));
   jobs.push(getDocs(query(collection(db,"roomTransfers"),where("toBranchId","==",branchId))));
  }
  (await Promise.all(jobs)).forEach(add);
 }
 const relatedIds=new Set([o.id,o.previousOccupancyId].filter(Boolean));
 roomHistory=[...found.values()].filter(t=>
  (o.bookingId&&t.bookingId===o.bookingId) ||
  relatedIds.has(t.fromOccupancyId) || relatedIds.has(t.toOccupancyId)
 );
 // Follow the occupancy chain so multiple transfers remain visible even if
 // the current occupancy document only points to its immediate predecessor.
 let changed=true;
 while(changed){
  changed=false;
  for(const t of found.values()){
   if(relatedIds.has(t.fromOccupancyId)||relatedIds.has(t.toOccupancyId)){
    if(t.fromOccupancyId&&!relatedIds.has(t.fromOccupancyId)){relatedIds.add(t.fromOccupancyId);changed=true}
    if(t.toOccupancyId&&!relatedIds.has(t.toOccupancyId)){relatedIds.add(t.toOccupancyId);changed=true}
    if(!roomHistory.some(x=>x.id===t.id)){roomHistory.push(t);changed=true}
   }
  }
 }
 roomHistory.sort((a,b)=>String(a.transferDate||"").localeCompare(String(b.transferDate||"")));
 return roomHistory;
}
function renderRoomHistory(){
 const el=$("room-history");if(!el)return;
 if(!roomHistory.length){
  el.innerHTML='<div class="history-empty">Belum ada riwayat pindah kamar. Kamar saat ini merupakan kamar pertama dalam masa hunian.</div>';
  return;
 }
 el.innerHTML='<ol class="room-history">'+roomHistory.map(t=>
  `<li><b>${esc(t.fromBranchName||t.fromBranchId||"-")} · Kamar ${esc(t.fromRoomNumber||"-")} → ${esc(t.toBranchName||t.toBranchId||"-")} · Kamar ${esc(t.toRoomNumber||"-")}</b><small>Tanggal transfer: ${esc(t.transferDate||"-")}</small><small>Token akhir kamar lama: ${Number(t.oldFinalMeterKwh||0)} kWh · Token awal kamar baru: ${Number(t.newInitialMeterKwh||0)} kWh</small>${t.oldRoomConditionNotes?`<small>Kondisi kamar lama: ${esc(t.oldRoomConditionNotes)}</small>`:""}${t.notes?`<small>Catatan: ${esc(t.notes)}</small>`:""}</li>`
 ).join("")+'</ol>';
}

function calc(){
 const initial=Number($("initial-meter").value||0),final=Number($("final-meter").value||0),rate=Number($("electricity-rate").value||0),deposit=Number($("deposit-amount").value||0),damage=Number($("damage-deduction").value||0),other=Number($("other-deduction").value||0);
 const token=Math.max(0,initial-final)*rate,total=token+damage+other,refund=Math.max(0,deposit-total),balance=Math.max(0,total-deposit);
 $("token-result").textContent=money(token);$("damage-result").textContent=money(damage);$("other-result").textContent=money(other);$("total-result").textContent=money(total);$("refund-result").textContent=money(refund);$("balance-result").textContent=money(balance);$("balance-row").hidden=balance<=0;
 return {initial,final,rate,deposit,token,damage,other,total,refund,balance};
}
function openCheckout(o){
 if(!o||o.status!=="active")return;
 selected=o;
 $("dialog-title").textContent=`Check-out · ${o.tenantName||"Penghuni"}`;
 $("tenant-summary").innerHTML=`<b>${esc(o.tenantName||"-")}</b><br>${esc(o.branchName||o.branchId||"-")} · Kamar ${esc(o.roomNumber||"-")} · ${esc(o.roomTypeName||"-")}<br>ID Booking: ${esc(o.bookingId||"-")} · Durasi: ${esc(o.duration||"-")}`;
 $("checkout-date").value=dateToday();$("initial-meter").value=Number(o.initialMeterKwh||0);$("final-meter").value="";$("electricity-rate").value=1500;
 ["wall","floor","door","furniture","electrical","bathroom","facilities"].forEach(k=> $("ck-"+k).checked=false);
 $("condition-notes").value="";$("damage-deduction").value=0;$("other-deduction").value=0;$("other-note").value="";
 $("deposit-amount").value=Number(o.paymentSnapshot?.bookingFee||300000);$("refund-recipient").value=o.tenantName||"Penghuni";
 $("form-feedback").textContent="";$("form-feedback").className="feedback";roomHistory=[];renderRoomHistory();$("checkout-dialog").showModal();calc();
 loadRoomHistory(o).then(renderRoomHistory).catch(e=>{console.error("Gagal memuat riwayat transfer",e);$("room-history").textContent="Riwayat transfer tidak dapat dimuat: "+e.message});
}
function readChecklist(){return {wall:$("ck-wall").checked,floor:$("ck-floor").checked,doorAndKeys:$("ck-door").checked,furniture:$("ck-furniture").checked,electrical:$("ck-electrical").checked,bathroom:$("ck-bathroom").checked,otherFacilities:$("ck-facilities").checked}}
function validate(v){
 if(!v.checkoutDate)return "Tanggal Check-out wajib diisi.";
 if(!Number.isFinite(v.finalMeter)||v.finalMeter<0)return "Token akhir harus berupa angka 0 atau lebih.";
 if(!Number.isFinite(v.rate)||v.rate<0)return "Tarif listrik tidak valid.";
 if(!Number.isFinite(v.deposit)||v.deposit<0||v.damage<0||v.other<0)return "Nominal deposit dan potongan tidak boleh negatif.";
 if(v.checklist&&Object.values(v.checklist).some(x=>!x)&&!v.notes.trim())return "Checklist belum seluruhnya baik. Jelaskan kondisi/kerusakan pada catatan.";
 return "";
}
async function completeCheckout(ev){
 ev.preventDefault();if(!selected)return;
 const v={checkoutDate:$("checkout-date").value,finalMeter:Number($("final-meter").value),rate:Number($("electricity-rate").value),deposit:Number($("deposit-amount").value),damage:Number($("damage-deduction").value||0),other:Number($("other-deduction").value||0),notes:$("condition-notes").value.trim(),otherNote:$("other-note").value.trim(),checklist:readChecklist()};
 const error=validate(v);if(error){$("form-feedback").textContent=error;$("form-feedback").className="feedback error";return}
 const c=calc(),occRef=doc(db,"occupancies",selected.id),bookingRef=selected.bookingId?doc(db,"bookingRequests",selected.bookingId):null;
 if(!confirm(`Selesaikan Check-out ${selected.tenantName||""} dari kamar ${selected.roomNumber||""}?\nEstimasi refund: ${money(c.refund)}\nTotal potongan: ${money(c.total)}`))return;
 $("complete").disabled=true;$("form-feedback").textContent="Menyimpan proses Check-out...";
 try{
  const checkoutData={actualDate:v.checkoutDate,roomHistorySnapshot:roomHistory.map(t=>({transferId:t.id||t.transferId||"",fromBranchId:t.fromBranchId||"",fromBranchName:t.fromBranchName||"",fromRoomNumber:t.fromRoomNumber||"",toBranchId:t.toBranchId||"",toBranchName:t.toBranchName||"",toRoomNumber:t.toRoomNumber||"",transferDate:t.transferDate||"",oldFinalMeterKwh:Number(t.oldFinalMeterKwh||0),newInitialMeterKwh:Number(t.newInitialMeterKwh||0)})),finalMeterKwh:v.finalMeter,initialMeterKwh:c.initial,electricityRatePerKwh:v.rate,tokenDeduction:c.token,damageDeduction:c.damage,otherDeduction:c.other,otherDeductionNote:v.otherNote,conditionChecklist:v.checklist,conditionNotes:v.notes,depositAmount:c.deposit,totalDeductions:c.total,refundAmount:c.refund,remainingAmountDue:c.balance,refundRecipient:selected.tenantName||"",refundRecipientPhone:selected.tenantPhone||"",status:"completed",processedAt:serverTimestamp(),processedBy:auth.currentUser.uid};
  await runTransaction(db,async tx=>{
   const occSnap=await tx.get(occRef);if(!occSnap.exists())throw new Error("Data occupancy tidak ditemukan.");
   const latest=occSnap.data();if(latest.status!=="active")throw new Error("Occupancy sudah tidak aktif atau telah di-check-out.");
   if(!branchAllowed(latest.branchId))throw new Error("Akses cabang tidak diizinkan.");
   let bookingSnap=null;if(bookingRef)bookingSnap=await tx.get(bookingRef);
   tx.update(occRef,{status:"checked_out",checkOutDate:v.checkoutDate,checkout:checkoutData,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
   if(bookingRef&&bookingSnap?.exists())tx.update(bookingRef,{bookingStatus:"checked_out",checkOut:{...checkoutData},updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
  });
  const publicId=`${selected.roomId}__${selected.bookingId||selected.id}`;
  try{await deleteDoc(doc(db,"bookingPublicAvailability",publicId))}catch(e){console.warn("Dokumen ketersediaan publik belum terhapus; periksa Rules/ID.",e)}
  lastResult={...v,...c,tenantName:selected.tenantName||"",tenantPhone:selected.tenantPhone||"",branchName:selected.branchName||selected.branchId||"",roomNumber:selected.roomNumber||"",bookingId:selected.bookingId||"",occupancyId:selected.id};
  $("checkout-dialog").close();$("result-message").textContent=`Check-out ${lastResult.tenantName} berhasil dicatat. Occupancy ditutup. Estimasi refund ${money(c.refund)}; total potongan ${money(c.total)}.`;$("result-dialog").showModal();
  occupancies=occupancies.filter(o=>o.id!==selected.id);selected=null;render();
 }catch(e){console.error(e);$("form-feedback").textContent="Gagal menyimpan Check-out: "+e.message;$("form-feedback").className="feedback error"}
 finally{$("complete").disabled=false}
}
function sendWhatsApp(){
 if(!lastResult)return;const x=lastResult,p=String(x.tenantPhone||"").replace(/\D/g,"").replace(/^0/,"62");
 if(!p){$("result-message").textContent+=" Nomor WhatsApp penghuni tidak tersedia pada data Check-in.";return}
 const msg=`Halo ${x.tenantName}, berikut laporan penyelesaian Check-out Kostory.\n\nCabang: ${x.branchName}\nKamar: ${x.roomNumber}\nID Booking: ${x.bookingId}\nTanggal Check-out: ${x.checkoutDate}\n\nRiwayat kamar: ${roomHistory.length?roomHistory.map(t=>`${t.fromBranchName||t.fromBranchId} kamar ${t.fromRoomNumber} → ${t.toBranchName||t.toBranchId} kamar ${t.toRoomNumber} (${t.transferDate})`).join("; "):"Tidak ada perpindahan kamar"}\n\nDeposit: ${money(x.deposit)}\nToken awal: ${x.initial} kWh\nToken akhir: ${x.final} kWh\nTarif listrik: ${money(x.rate)}/kWh\nPotongan token: ${money(x.token)}\nPotongan kerusakan/kehilangan: ${money(x.damage)}\nPotongan lainnya: ${money(x.other)}\nTotal potongan: ${money(x.total)}\n\nPENGEMBALIAN DEPOSIT: ${money(x.refund)}${x.balance>0?`\nKekurangan yang masih harus dibayar: ${money(x.balance)}`:""}\nPenerima: ${x.tenantName}\nStatus: Check-out selesai\n\nTerima kasih telah menjadi bagian dari Kostory.`;
 window.open(`https://wa.me/${p}?text=${encodeURIComponent(msg)}`,"_blank");
}
onAuthStateChanged(auth,async user=>{
 if(!user){$("user-label").textContent="Login diperlukan";$("list").textContent="Silakan login melalui halaman login Kostory, lalu buka kembali halaman ini.";return}
 try{const snap=await getDoc(doc(db,"users",user.uid));if(!snap.exists()||snap.data().status!=="active")throw new Error("Akun tidak aktif.");profile=snap.data();if(!["owner","admin_pusat","pengurus_cabang"].includes(profile.role))throw new Error("Akses ditolak.");$("user-label").textContent=profile.fullName||user.email;await load()}catch(e){$("list").textContent=e.message}
});
$("reload").onclick=load;$("search").oninput=render;$("branch").onchange=render;$("checkout-form").onsubmit=completeCheckout;
["final-meter","electricity-rate","deposit-amount","damage-deduction","other-deduction"].forEach(id=>$(id).addEventListener("input",calc));
$("close-dialog").onclick=()=>$("checkout-dialog").close();$("cancel").onclick=()=>$("checkout-dialog").close();$("close-result").onclick=()=>$("result-dialog").close();$("done").onclick=()=>$("result-dialog").close();$("send-wa").onclick=sendWhatsApp;
