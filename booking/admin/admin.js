import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { collection, doc, getDoc, getDocs, query, where, updateDoc, serverTimestamp, arrayUnion, runTransaction, addDoc, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db } from "../../firebase/firebase-config.js";
const $=id=>document.getElementById(id);let profile=null,records=[],activeRecord=null,changeTypes=[];
const money=n=>Number(n||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0});
const phone=p=>String(p||"").replace(/\D/g,"").replace(/^0/,"62");
function addDaysISO(value,days){
 const d=dateAt(value);if(!d)return null;d.setDate(d.getDate()+days);return d.toLocaleDateString("en-CA");
}
async function runAutomaticCancellations(){
 const today=new Date();today.setHours(0,0,0,0);
 const due=records.filter(r=>["booked","waitlisted"].includes(r.bookingStatus)&&r.stay?.checkIn&&(()=>{
  const deadline=dateAt(addDaysISO(r.stay.checkIn,3));return deadline&&today>deadline;
 })());
 for(const r of due){
  const cancellation={type:"automatic",reason:"Tidak ada kabar dari calon penghuni dan dianggap membatalkan sepihak.",bookingFeeRefundDecision:"none",bookingFeeAmount:Number(r.payment?.bookingFee||300000),refundAmount:0,forfeitedAmount:Number(r.payment?.bookingFee||300000),cancelledAt:serverTimestamp(),cancelledBy:"system",rule:"no_checkin_after_3_days"};
  await updateDoc(doc(db,"bookingRequests",r.id),{bookingStatus:"cancelled",roomAssignment:null,cancellation,updatedAt:serverTimestamp(),updatedBy:"system"});
  if(r.roomAssignment?.roomId)await deleteDoc(doc(db,"bookingPublicAvailability",publicBlockId(r.roomAssignment.roomId,r.id)));
 }
 if(due.length){
  records=records.map(r=>due.some(d=>d.id===r.id)?{...r,bookingStatus:"cancelled",roomAssignment:null}:r);
  console.info(`${due.length} booking otomatis dibatalkan karena melewati 3 hari tanpa check-in.`);
 }
}
async function cancelBookingManually(r){
 if(!["booked","waitlisted"].includes(r.bookingStatus)){ $("feedback").textContent="Hanya booking Booked atau Waiting List yang dapat dibatalkan.";return; }
 const reason=prompt("Alasan pembatalan wajib diisi:");
 if(reason===null)return;
 if(!reason.trim()){alert("Alasan pembatalan wajib diisi.");return;}
 const fee=Number(r.payment?.bookingFee||300000);
 const choice=prompt(`Keputusan pengembalian Booking Fee Rp${fee.toLocaleString("id-ID")}\\nKetik: FULL = seluruhnya, PARTIAL = sebagian, NONE = tidak dikembalikan`);
 if(choice===null)return;
 const mode=choice.trim().toUpperCase();
 let refundAmount=0;
 if(mode==="FULL")refundAmount=fee;
 else if(mode==="PARTIAL"){
  const raw=prompt(`Masukkan nominal pengembalian (maksimal Rp${fee.toLocaleString("id-ID")})`);
  if(raw===null)return;
  refundAmount=Number(String(raw).replace(/[^0-9]/g,""));
  if(!Number.isFinite(refundAmount)||refundAmount<=0||refundAmount>=fee){alert("Nominal sebagian harus lebih dari 0 dan kurang dari booking fee.");return;}
 }else if(mode!=="NONE"){alert("Pilihan tidak dikenal. Gunakan FULL, PARTIAL, atau NONE.");return;}
 if(!confirm("Batalkan booking ini? Kamar akan dilepas dan riwayat pembatalan disimpan."))return;
 const cancellation={type:"manual",reason:reason.trim(),bookingFeeRefundDecision:mode.toLowerCase(),bookingFeeAmount:fee,refundAmount,forfeitedAmount:fee-refundAmount,cancelledAt:serverTimestamp(),cancelledBy:auth.currentUser.uid};
 try{
  await updateDoc(doc(db,"bookingRequests",r.id),{bookingStatus:"cancelled",roomAssignment:null,cancellation,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});
  if(r.roomAssignment?.roomId)await deleteDoc(doc(db,"bookingPublicAvailability",publicBlockId(r.roomAssignment.roomId,r.id)));
  $("feedback").textContent="Booking dibatalkan. Kamar sudah dilepas.";
  await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh);
 }catch(e){$("feedback").textContent="Gagal membatalkan booking: "+e.message;}
}
async function load(){ $("list").textContent="Memuat data...";try{let snaps=[];if(profile.role==="pengurus_cabang"){for(const branchId of (profile.assignedBranches||[])){snaps.push(await getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",branchId))))}}else{snaps=[await getDocs(collection(db,"bookingRequests"))]}records=snaps.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));try{await runAutomaticCancellations()}catch(cancelError){console.warn("Pembatalan otomatis gagal",cancelError)}try{await syncPublicAvailability()}catch(syncError){console.warn("Sinkronisasi ketersediaan publik gagal",syncError)}render()}catch(e){$("list").textContent="Gagal memuat: "+e.message}}
function agreedPrice(r){return Number(r.checkInAgreement?.agreedPrice ?? r.stay?.roomPrice ?? 0);}
function isFullyPaid(r){return r.payment?.status==="verified" && r.payment?.roomPaymentStatus==="paid" && Number(r.payment?.roomPaidAmount||0)>=agreedPrice(r);}
function paymentSummary(r){
 if(isFullyPaid(r)) return "Pembayaran: LUNAS";
 if(r.payment?.status==="verified") return "Booking fee terverifikasi · Pelunasan kamar belum dibayar";
 return "Booking fee belum diverifikasi";
}
function publicBlockId(roomId,bookingId){return `${roomId}__${bookingId}`;}
function publicBlockData({branchId,roomTypeId,roomId,startDate,endDate,duration,status="reserved"}){
 return {branchId,roomTypeId,roomId,startDate,endDate:endDate||null,blocksUntilReleased:duration==="monthly"||duration==="yearly",status,updatedAt:new Date()};
}
async function syncPublicAvailability(){
 // Publikasikan hanya data ketersediaan kamar; tidak ada nama/telepon penghuni.
 const branchIds=[...new Set(records.map(r=>r.stay?.branchId).filter(Boolean))];
 for(const branchId of branchIds){
  const [occSnap,publicSnap]=await Promise.all([
   getDocs(query(collection(db,"occupancies"),where("branchId","==",branchId))),
   getDocs(query(collection(db,"bookingPublicAvailability"),where("branchId","==",branchId)))
  ]);
  const desired=new Map();
  for(const r of records){
   if(r.stay?.branchId!==branchId||r.bookingStatus!=="booked"||!r.roomAssignment?.roomId)continue;
   const start=r.stay?.checkIn,end=addDurationString(start,r.stay?.duration);
   if(!start||!end)continue;
   const id=publicBlockId(r.roomAssignment.roomId,r.id);
   desired.set(id,publicBlockData({branchId,roomTypeId:r.stay.roomTypeId,roomId:r.roomAssignment.roomId,startDate:start,endDate:r.stay.duration==="monthly"||r.stay.duration==="yearly"?null:end,duration:r.stay.duration,status:"reserved"}));
  }
  for(const d of occSnap.docs){
   const o=d.data();if(o.status!=="active"||!o.roomId)continue;
   const start=o.actualCheckIn||o.checkIn;if(!start)continue;
   const end=o.duration==="monthly"||o.duration==="yearly"?null:(o.checkOutDate||addDurationString(start,o.duration));
   const id=publicBlockId(o.roomId,o.bookingId||d.id);
   desired.set(id,publicBlockData({branchId,roomTypeId:o.roomTypeId,roomId:o.roomId,startDate:start,endDate:end,duration:o.duration,status:"occupied"}));
  }
  const batch=writeBatch(db),existing=new Set(publicSnap.docs.map(d=>d.id));
  for(const [id,data] of desired){batch.set(doc(db,"bookingPublicAvailability",id),data);existing.delete(id);}
  for(const id of existing)batch.delete(doc(db,"bookingPublicAvailability",id));
  if(desired.size||existing.size)await batch.commit();
 }
}
function addDurationString(value,duration){const d=dateAt(value);if(!d)return null;if(duration==="daily")d.setDate(d.getDate()+1);else if(duration==="weekly")d.setDate(d.getDate()+7);else if(duration==="monthly")d.setMonth(d.getMonth()+1);else if(duration==="yearly")d.setFullYear(d.getFullYear()+1);else return null;return d.toLocaleDateString("en-CA");}
function render(){
 const status=$("status").value,branch=$("branch").value,term=String($("search").value||"").trim().toLowerCase();
 const total=records.length,pending=records.filter(r=>r.bookingStatus==="pending_payment").length,booked=records.filter(r=>r.bookingStatus==="booked").length+records.filter(r=>r.bookingStatus==="checked_in").length,waitlisted=records.filter(r=>r.bookingStatus==="waitlisted").length;
 $("count-total").textContent=total;$("count-pending").textContent=pending;$("count-booked").textContent=booked;$("count-waitlisted").textContent=waitlisted;
 const branches=[...new Map(records.map(r=>[r.stay?.branchId,{id:r.stay?.branchId,name:r.stay?.branchName||r.stay?.branchId}]).filter(x=>x[0])).values()].sort((a,b)=>a.name.localeCompare(b.name));
 const branchSelect=$("branch"),old=branchSelect.value||"all";
 branchSelect.innerHTML='<option value="all">Semua cabang</option>'+branches.map(b=>`<option value="${b.id}">${b.name}</option>`).join("");
 branchSelect.value=branches.some(b=>b.id===old)?old:"all";
 const rows=records.filter(r=>{
   const text=[r.id,r.applicant?.name,r.applicant?.phone,r.stay?.branchName,r.stay?.roomTypeName].join(" ").toLowerCase();
   return (status==="all"||r.bookingStatus===status)&&(branchSelect.value==="all"||r.stay?.branchId===branchSelect.value)&&(!term||text.includes(term));
 });
 $("result-count").textContent=`${rows.length} pengajuan`;
 $("list").innerHTML=rows.length?rows.map(r=>{
   const st=r.bookingStatus==="checked_in"?"Checked-in":r.bookingStatus==="booked"?"Booked":r.bookingStatus==="waitlisted"?"Waiting list":r.bookingStatus==="cancelled"?"Dibatalkan":"Menunggu pembayaran";
   const cls=r.bookingStatus==="checked_in"?"status-checked-in":r.bookingStatus==="booked"?"status-booked":r.bookingStatus==="waitlisted"?"status-waitlisted":r.bookingStatus==="cancelled"?"status-cancelled":"status-pending";
   return `<article class="item"><div class="item-main"><div class="item-top"><b>${r.applicant?.name||"-"}</b><span class="tag ${cls}">${st}</span></div><small class="booking-meta">${r.id} · ${r.stay?.branchName||r.stay?.branchId||""} · Check-in ${r.stay?.checkIn||"-"}</small><p class="room-line">${r.stay?.roomTypeName||"-"} <span>·</span> ${money(r.stay?.roomPrice)} / ${r.stay?.duration||""}</p><small class="payment-state">${paymentSummary(r)}</small></div><button class="manage-btn" data-id="${r.id}">Kelola</button></article>`;
 }).join(""):"<div class='empty-state'>Tidak ada pengajuan yang sesuai dengan pencarian atau filter.</div>";
 document.querySelectorAll("[data-id]").forEach(b=>b.addEventListener("click",()=>openDetail(records.find(r=>r.id===b.dataset.id))));
}
function minimumLeadDays(duration){
 return ({daily:2,weekly:3,monthly:14,yearly:14})[duration]??null;
}
function durationLabel(duration){
 return ({daily:"Daily · Harian",weekly:"Weekly · Mingguan",monthly:"Monthly · Bulanan",yearly:"Yearly · Tahunan"})[duration]||duration||"-";
}
function formatDateLong(value){
 const d=dateAt(value);return d?d.toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric"}):(value||"-");
}
function bookedLeadTimeMessage(r){
 const days=minimumLeadDays(r.stay?.duration);
 if(days===null)return "Durasi booking tidak dikenali.";
 const checkIn=dateAt(r.stay?.checkIn);
 if(!checkIn)return "Tanggal check-in tidak valid.";
 const today=new Date();today.setHours(0,0,0,0);
 const latest=new Date(today);latest.setDate(latest.getDate()+days);
 const fmt=d=>d.toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric"});
 if(checkIn<today)return "Tanggal rencana check-in sudah lewat. Tidak dapat ditetapkan Booked.";
 if(checkIn<=latest)return `Memenuhi syarat Booked. Durasi ${durationLabel(r.stay.duration)}: check-in dapat dilakukan hari ini sampai maksimal H-${days} ke depan (${fmt(latest)}).`;
 return `Belum memenuhi syarat Booked. Durasi ${durationLabel(r.stay.duration)}: batas maksimal check-in ${days} hari ke depan, yaitu ${fmt(latest)}. Pengajuan tetap bisa diproses sebagai Waiting List.`;
}
function canSetBooked(r){
 const days=minimumLeadDays(r.stay?.duration);
 if(days===null)return false;
 const checkIn=dateAt(r.stay?.checkIn);
 if(!checkIn)return false;
 const today=new Date();today.setHours(0,0,0,0);
 const latest=new Date(today);latest.setDate(latest.getDate()+days);
 return checkIn>=today&&checkIn<=latest;
}
function safe(value){return String(value??"-").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function detailProfileMarkup(r){
 const a=r.applicant||{},f=r.familyContact||{},st=r.stay||{};
 const rows=[
  ["Nama lengkap",a.name],["Nomor WhatsApp",a.phone],["Jenis kelamin",a.gender],["Tanggal lahir",formatDateLong(a.birthDate)],
  ["Status pernikahan",a.maritalStatus],["Alamat sesuai KTP",a.address],["Pekerjaan",a.occupation],["Perusahaan / Instansi / Sekolah",a.company],
  ["Kendaraan",a.vehicle],["Merokok",a.smoking],["Penyakit kritis",a.criticalIllness],...(a.illnessDetail?[["Keterangan penyakit",a.illnessDetail]]:[]),
  ["Tinggal bersama partner",st.hasPartner],...(st.partner?[["Nama partner",st.partner.name],["Hubungan partner",st.partner.relation],["WhatsApp partner",st.partner.phone]]:[]),
  ["Membawa perlengkapan sendiri",st.bringsEquipment],...(st.equipmentDetail?[["Detail perlengkapan",st.equipmentDetail]]:[]),
  ["Nama keluarga darurat",f.name],["Hubungan keluarga",f.relation],["WhatsApp keluarga",f.phone],["Alamat keluarga",f.address]
 ];
 return `<section id="profile-panel" class="change-box profile-panel" hidden><div class="profile-head"><h3>Detail Profil Pemohon</h3><button type="button" id="profile-close" class="profile-close">Tutup detail</button></div><div class="profile-grid">${rows.map(([k,v])=>`<div class="profile-field"><small>${safe(k)}</small><div>${safe(v||"-")}</div></div>`).join("")}</div></section>`;
}
async function openDetail(r){
 if(!r)return;activeRecord=r;
 const content=$("detail-content");
 content.innerHTML=`<div class="detail-title-row"><div><h2>${safe(r.applicant?.name||"-")}</h2><p class="muted">${safe(r.id)} · ${safe(r.stay?.branchName||"")}</p></div><button type="button" id="profile-toggle" class="profile-toggle">Detail Profil</button></div><p>WhatsApp: ${safe(r.applicant?.phone||"-")}<br>Tipe kamar: <b>${safe(r.stay?.roomTypeName||"-")}</b><br>Rencana check-in: ${formatDateLong(r.stay?.checkIn)}<br>Durasi: <b>${durationLabel(r.stay?.duration)}</b><br>Syarat penetapan Booked: ${bookedLeadTimeMessage(r)}<br>Harga kamar: <b>${money(r.stay?.roomPrice)}</b><br>Booking fee: <b>${money(r.payment?.bookingFee)}</b></p><p>Booking fee: <b>${r.payment?.status==="verified"?"Terverifikasi":"Belum diverifikasi"}</b><br>Pelunasan kamar: <b>${r.payment?.roomPaymentStatus==="paid"?"Lunas":"Belum lunas"}</b><br>Status pembayaran: <b>${isFullyPaid(r)?"LUNAS":"BELUM LUNAS"}</b><br>Status booking: <b>${safe(r.bookingStatus||"-")}</b></p>${detailProfileMarkup(r)}
 <div class="field"><label>Nomor kamar (isi untuk status booked)</label><select id="room"><option value="">Pilih kamar tersedia</option></select></div>
 <div class="actions"><button id="payment-wa">Kirim Instruksi Pembayaran WA</button><button id="verify" ${r.payment?.status==="verified"?"disabled":""}>Verifikasi Booking Fee</button><button id="book" ${r.payment?.status!=="verified"||r.bookingStatus==="checked_in"?"disabled":""}>Tetapkan Booked</button><button id="wait" ${r.payment?.status!=="verified"||r.bookingStatus==="checked_in"?"disabled":""}>Tetapkan Waitlisted</button><button id="wa">WhatsApp Konfirmasi</button>${["booked","waitlisted"].includes(r.bookingStatus)?'<button id="cancel-booking" class="danger-btn">Batalkan Booking</button>':""}</div>${r.cancellation?`<section class="change-box"><h3>Riwayat Pembatalan</h3><p>Jenis: ${safe(r.cancellation.type)}<br>Alasan: ${safe(r.cancellation.reason)}<br>Booking fee: ${money(r.cancellation.bookingFeeAmount)}<br>Keputusan refund: ${safe(r.cancellation.bookingFeeRefundDecision)}<br>Nominal refund: ${money(r.cancellation.refundAmount)}<br>Nominal hangus: ${money(r.cancellation.forfeitedAmount)}</p></section>`:""}
 <hr><section class="change-box"><h3>Check-in Penghuni</h3><p class="muted">Tanggal aktual check-in dapat berbeda dari tanggal rencana booking. Waiting list dapat langsung check-in tanpa melalui status Booked.</p><div class="field"><label for="actual-checkin">Pilih Tanggal Check-in</label><input id="actual-checkin" type="date" value="${r.checkInAgreement?.actualDate||new Date().toLocaleDateString("en-CA")}"></div><div class="field"><label for="checkin-duration">Pilih Durasi</label><select id="checkin-duration"><option value="daily">Daily · Harian</option><option value="weekly">Weekly · Mingguan</option><option value="monthly">Monthly · Bulanan</option><option value="yearly">Yearly · Tahunan</option></select></div><div class="field"><label for="checkin-room-type">Tipe Kamar</label><select id="checkin-room-type"><option value="">Memuat tipe kamar...</option></select></div><div class="field"><label for="checkin-price">Harga Kesepakatan (Rp)</label><input id="checkin-price" type="number" min="1" step="1000" placeholder="Masukkan harga kesepakatan" value="${r.checkInAgreement?.agreedPrice??r.stay?.roomPrice??""}"></div><div class="field"><label for="checkin-room">Pilih Nomor Kamar tersedia</label><select id="checkin-room"><option value="">Pilih tipe kamar dan tanggal</option></select></div><div class="field"><label for="checkin-meter">Token Meteran Awal (kWh)</label><input id="checkin-meter" type="number" min="0" step="0.01" placeholder="Masukkan angka meteran awal" value="${r.checkInAgreement?.initialMeterKwh??""}"></div><div class="actions checkin-actions"><button id="settle" ${r.payment?.status!=="verified"||r.payment?.roomPaymentStatus==="paid"?"disabled":""}>Konfirmasi Pelunasan</button><button id="checkin" ${!isFullyPaid(r)||!["booked","waitlisted"].includes(r.bookingStatus)?"disabled":""}>Proses Check-in</button></div><p id="checkin-feedback" class="muted"></p></section>
 <hr><section class="change-box"><h3>Ubah Tipe Kamar</h3><p class="muted">Gunakan jika tipe kamar awal tidak tersedia atau calon penghuni meminta alternatif.</p><div class="field"><label>Tipe kamar pengganti</label><select id="change-type"><option value="">Memuat tipe kamar...</option></select></div><div class="field"><label>Harga sesuai durasi booking</label><p id="change-price" class="muted">Pilih tipe kamar.</p></div><div class="field"><label>Nomor kamar tersedia</label><select id="change-room"><option value="">Pilih tipe kamar terlebih dahulu</option></select></div><div class="actions"><button id="change-wa">Kirim penawaran via WhatsApp</button><button id="change-save" disabled>Simpan setelah disetujui</button></div><p id="change-feedback" class="muted">Perubahan belum disimpan. Minta persetujuan calon penghuni terlebih dahulu.</p></section>
 <p id="feedback" class="muted"></p>`;
 $("detail").showModal();loadRooms(r);loadChangeTypes(r);
 $("profile-toggle").onclick=()=>{$("profile-panel").hidden=!$("profile-panel").hidden;$("profile-toggle").textContent=$("profile-panel").hidden?"Detail Profil":"Tutup Detail Profil";};
 $("profile-close").onclick=()=>{$("profile-panel").hidden=true;$("profile-toggle").textContent="Detail Profil";};
 $("checkin-duration").value=r.checkInAgreement?.duration||r.stay?.duration||"monthly";
 await loadCheckinRoomTypes(r);
 $("checkin-room-type").value=r.checkInAgreement?.roomTypeId||r.stay?.roomTypeId||"";
 $("actual-checkin").onchange=()=>loadCheckinRooms(r);$("checkin-duration").onchange=()=>loadCheckinRooms(r);$("checkin-room-type").onchange=()=>loadCheckinRooms(r);loadCheckinRooms(r);$("checkin").onclick=()=>processCheckin(r);
 $("settle").onclick=()=>confirmRoomSettlement(r);
 $("payment-wa").onclick=()=>sendPaymentInstructions(r);
 $("verify").onclick=async()=>{await save(r,{payment:{...r.payment,status:"verified",verifiedAt:serverTimestamp(),verifiedBy:auth.currentUser.uid}},"Pembayaran diverifikasi.")};
 $("book").onclick=async()=>{if(!canSetBooked(r)){$("feedback").textContent=bookedLeadTimeMessage(r);return}const room=$("room").value;if(!room){$("feedback").textContent="Pilih kamar terlebih dahulu.";return}const selected=room.split("|");try{await commitRoomAssignment({booking:r,roomId:selected[0],roomNumber:selected[1],roomTypeId:r.stay.roomTypeId,roomTypeName:r.stay.roomTypeName,roomPrice:r.stay.roomPrice,ratesSnapshot:r.stay.ratesSnapshot||{}});$("feedback").textContent="Status booked tersimpan. Kamar berhasil dikunci melalui transaksi Firestore.";await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh)}catch(e){$("feedback").textContent="Gagal menetapkan kamar: "+e.message}};
 $("wait").onclick=async()=>{await save(r,{bookingStatus:"waitlisted",roomAssignment:null},"Status waitlisted tersimpan.")};
 $("wa").onclick=()=>sendStatus(r);
 if($("cancel-booking"))$("cancel-booking").onclick=()=>cancelBookingManually(r);
 $("change-type").onchange=()=>refreshChangeRooms(r);
 $("change-wa").onclick=()=>sendChangeOffer(r);
 $("change-save").onclick=()=>saveRoomTypeChange(r);
}
async function loadCheckinRoomTypes(r){
 const sel=$("checkin-room-type");
 sel.innerHTML='<option value="">Memuat tipe kamar...</option>';
 try{
  const snap=await getDocs(query(collection(db,"roomTypes"),where("branchId","==",r.stay.branchId),where("status","==","active")));
  const types=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
  sel.innerHTML='<option value="">Pilih tipe kamar</option>';
  types.forEach(t=>{const o=document.createElement("option");o.value=t.id;o.textContent=t.name||"Tipe kamar";o.dataset.name=t.name||"";sel.append(o)});
  if(!types.length)sel.innerHTML='<option value="">Tidak ada tipe kamar aktif</option>';
 }catch(e){sel.innerHTML='<option value="">Gagal memuat tipe kamar</option>';$("checkin-feedback").textContent="Tipe kamar tidak dapat dimuat: "+e.message;}
}
async function getAvailableRoomsForPeriod(r,typeId,checkIn,duration){
 const start=dateAt(checkIn),end=addDuration(checkIn,duration);if(!start||!end)throw new Error("Tanggal aktual atau durasi check-in tidak valid.");
 const [rs,bs,os]=await Promise.all([getDocs(query(collection(db,"rooms"),where("branchId","==",r.stay.branchId),where("status","==","active"))),getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",r.stay.branchId))),getDocs(query(collection(db,"occupancies"),where("branchId","==",r.stay.branchId)))]);
 const bookings=bs.docs.map(d=>({id:d.id,...d.data()})),occupancies=os.docs.map(d=>d.data());
 return rs.docs.filter(d=>d.data().roomTypeId===typeId&&!bookings.some(b=>b.id!==r.id&&b.bookingStatus==="booked"&&b.roomAssignment?.roomId===d.id&&blocksRoom(b,start,end,r.id))&&!occupancies.some(o=>{const od=dateAt(o.actualCheckIn||o.checkIn),oe=o.duration==="monthly"||o.duration==="yearly"?null:dateAt(o.checkOutDate||addDurationString(o.actualCheckIn||o.checkIn,o.duration));return o.status==="active"&&o.roomId===d.id&&od&&(!oe||od<end)&&(!oe||oe>start)})).map(d=>({id:d.id,...d.data()}));
}
async function loadCheckinRooms(r){
 const date=$("actual-checkin").value,duration=$("checkin-duration").value,typeId=$("checkin-room-type").value,sel=$("checkin-room");
 sel.innerHTML='<option value="">Memuat kamar...</option>';
 try{
  if(!date)throw new Error("Pilih tanggal aktual check-in.");
  if(!typeId)throw new Error("Pilih tipe kamar terlebih dahulu.");
  const rooms=await getAvailableRoomsForPeriod(r,typeId,date,duration);
  sel.innerHTML='<option value="">Pilih nomor kamar tersedia</option>';
  rooms.forEach(x=>{const o=document.createElement("option");o.value=x.id+"|"+x.roomNumber;o.textContent=`${x.roomNumber}`;sel.append(o)});
  const selectedType=$("checkin-room-type").selectedOptions[0];
  $("checkin-feedback").textContent=rooms.length?`${selectedType?.textContent||"Tipe kamar"}: ${rooms.length} nomor kamar tersedia.`:"Tidak ada nomor kamar tersedia untuk tipe, tanggal, dan durasi ini.";
 }catch(e){sel.innerHTML='<option value="">Kamar tidak dapat dimuat</option>';$("checkin-feedback").textContent=e.message}
}
function readCheckinForm(){return {actualDate:$("actual-checkin").value,duration:$("checkin-duration").value,agreedPrice:Number($("checkin-price").value),initialMeterKwh:Number($("checkin-meter").value),roomTypeId:$("checkin-room-type").value,roomTypeName:$("checkin-room-type").selectedOptions[0]?.textContent||"",selectedRoom:$("checkin-room").value};}
function validateCheckinForm(v){if(!v.actualDate)return "Tanggal aktual check-in wajib dipilih.";if(!["daily","weekly","monthly","yearly"].includes(v.duration))return "Durasi check-in wajib dipilih.";if(!Number.isFinite(v.agreedPrice)||v.agreedPrice<=0)return "Harga kesepakatan wajib diisi lebih dari nol.";if(!Number.isFinite(v.initialMeterKwh)||v.initialMeterKwh<0||$("checkin-meter").value.trim()==="")return "Token meteran awal wajib diisi dengan angka kWh.";if(!v.roomTypeId)return "Tipe kamar wajib dipilih.";if(!v.selectedRoom)return "Nomor kamar wajib dipilih.";return "";}
async function confirmRoomSettlement(r){
 const v=readCheckinForm(),err=validateCheckinForm(v);if(err){$("checkin-feedback").textContent=err;return;}
 if(r.payment?.status!=="verified"){$("checkin-feedback").textContent="Booking fee harus diverifikasi terlebih dahulu.";return;}
 if(!confirm(`Konfirmasi bahwa pelunasan kamar sebesar ${money(v.agreedPrice)} sudah diterima dan cocok dengan mutasi rekening?`))return;
 try{$("settle").disabled=true;await updateDoc(doc(db,"bookingRequests",r.id),{checkInAgreement:{actualDate:v.actualDate,duration:v.duration,roomTypeId:v.roomTypeId,roomTypeName:v.roomTypeName,agreedPrice:v.agreedPrice,initialMeterKwh:v.initialMeterKwh,confirmedAt:serverTimestamp(),confirmedBy:auth.currentUser.uid},stay:{...r.stay,roomTypeId:v.roomTypeId,roomTypeName:v.roomTypeName},payment:{...r.payment,roomPaymentStatus:"paid",roomPaidAmount:v.agreedPrice,roomPaidAt:serverTimestamp(),roomPaidBy:auth.currentUser.uid},updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});$("checkin-feedback").textContent="Pelunasan dikonfirmasi dan kesepakatan check-in tersimpan.";await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh);}catch(e){$("checkin-feedback").textContent="Gagal mengonfirmasi pelunasan: "+e.message;$("settle").disabled=false;}
}
async function processCheckin(r){
 const v=readCheckinForm(),err=validateCheckinForm(v);if(err){$("checkin-feedback").textContent=err;return;}
 if(!isFullyPaid(r)){$("checkin-feedback").textContent="Konfirmasi Pelunasan harus dilakukan setelah pembayaran kamar diterima.";return;}
 if(r.payment?.status!=="verified"){$("checkin-feedback").textContent="Booking fee harus diverifikasi terlebih dahulu.";return;}
 if(!["booked","waitlisted"].includes(r.bookingStatus)){$("checkin-feedback").textContent="Hanya booking Booked atau Waiting list yang dapat diproses check-in.";return;}
 const saved=r.checkInAgreement||{};if(saved.actualDate!==v.actualDate||saved.duration!==v.duration||saved.roomTypeId!==v.roomTypeId||Number(saved.agreedPrice)!==v.agreedPrice||Number(saved.initialMeterKwh)!==v.initialMeterKwh){$("checkin-feedback").textContent="Data tanggal, durasi, tipe kamar, harga, atau meteran berubah. Klik Konfirmasi Pelunasan kembali setelah memastikan pembayaran sesuai harga kesepakatan.";return;}
 const [roomId,roomNumber]=v.selectedRoom.split("|"),bookingRef=doc(db,"bookingRequests",r.id),roomRef=doc(db,"rooms",roomId),lockRef=doc(db,"roomAssignmentLocks",roomId),occupancyRef=doc(collection(db,"occupancies")),publicAvailabilityRef=doc(db,"bookingPublicAvailability",publicBlockId(roomId,r.id));
 const branchBookings=query(collection(db,"bookingRequests"),where("stay.branchId","==",r.stay.branchId)),branchOccupancies=query(collection(db,"occupancies"),where("branchId","==",r.stay.branchId));const start=dateAt(v.actualDate),end=addDuration(v.actualDate,v.duration);if(!start||!end){$("checkin-feedback").textContent="Tanggal atau durasi check-in tidak valid.";return}
 $("checkin").disabled=true;$("checkin-feedback").textContent="Memeriksa ketersediaan dan menyimpan check-in...";let failureStage="memuat data konflik";
 try{
  if(!db||!auth?.currentUser)throw new Error("Sesi Firebase tidak aktif. Silakan login ulang.");
  const [bookingList,occupancyList]=await Promise.all([getDocs(branchBookings),getDocs(branchOccupancies)]);failureStage="membaca dokumen transaksi";
  await runTransaction(db,async tx=>{
   const lockSnap=await tx.get(lockRef),roomSnap=await tx.get(roomRef),bookingSnap=await tx.get(bookingRef);
   if(!bookingSnap.exists()||!roomSnap.exists())throw new Error("Data booking atau kamar tidak ditemukan.");
   const latest=bookingSnap.data(),room=roomSnap.data(),latestAgreement=latest.checkInAgreement||{};
   if(!["booked","waitlisted"].includes(latest.bookingStatus))throw new Error("Status booking sudah berubah. Muat ulang data.");
   if(latest.payment?.status!=="verified"||latest.payment?.roomPaymentStatus!=="paid"||Number(latest.payment?.roomPaidAmount||0)<v.agreedPrice)throw new Error("Pelunasan belum dikonfirmasi atau jumlah pembayaran kurang dari harga kesepakatan.");
   if(latestAgreement.actualDate!==v.actualDate||latestAgreement.duration!==v.duration||latestAgreement.roomTypeId!==v.roomTypeId||Number(latestAgreement.agreedPrice)!==v.agreedPrice||Number(latestAgreement.initialMeterKwh)!==v.initialMeterKwh)throw new Error("Data kesepakatan berubah. Muat ulang dan konfirmasi kembali.");
   if(room.status!=="active"||room.branchId!==latest.stay.branchId||room.roomTypeId!==v.roomTypeId)throw new Error("Kamar tidak aktif atau tidak sesuai cabang/tipe kamar.");
   failureStage="memeriksa benturan kamar";
   const conflictBooking=bookingList.docs.some(d=>{const b={id:d.id,...d.data()};return b.id!==r.id&&b.bookingStatus==="booked"&&b.roomAssignment?.roomId===roomId&&blocksRoom(b,start,end,r.id)});
   if(conflictBooking)throw new Error("Kamar sudah dipesan pada periode check-in ini.");
   const conflictOccupancy=occupancyList.docs.some(d=>{const o=d.data(),od=dateAt(o.actualCheckIn||o.checkIn),oe=o.duration==="monthly"||o.duration==="yearly"?null:dateAt(o.checkOutDate||addDurationString(o.actualCheckIn||o.checkIn,o.duration));return o.status==="active"&&o.roomId===roomId&&od&&(!oe||od<end)&&(!oe||oe>start)});
   if(conflictOccupancy)throw new Error("Kamar masih memiliki penghuni aktif. Pilih kamar lain.");
   failureStage="menyimpan occupancy dan status booking";const lock=lockSnap.exists()?lockSnap.data():{};
   tx.set(lockRef,{branchId:latest.stay.branchId,roomId,version:Number(lock.version||0)+1,lastBookingId:r.id,updatedAt:new Date(),updatedBy:auth.currentUser.uid});
   tx.set(publicAvailabilityRef,publicBlockData({branchId:latest.stay.branchId,roomTypeId:v.roomTypeId,roomId,startDate:v.actualDate,endDate:v.duration==="monthly"||v.duration==="yearly"?null:addDurationString(v.actualDate,v.duration),duration:v.duration,status:"occupied"}));
   tx.set(occupancyRef,{bookingId:r.id,tenantId:latest.tenantId||null,branchId:latest.stay.branchId,branchName:latest.stay.branchName||"",roomId,roomNumber,roomTypeId:v.roomTypeId,roomTypeName:v.roomTypeName||"",tenantName:latest.applicant?.name||"",tenantPhone:latest.applicant?.phone||"",duration:v.duration,roomPrice:v.agreedPrice,agreedPrice:v.agreedPrice,rateSource:"checkin_agreement",ratesSnapshot:latest.stay.ratesSnapshot||{},plannedCheckIn:latest.stay.checkIn||null,actualCheckIn:v.actualDate,initialMeterKwh:v.initialMeterKwh,checkOutDate:null,status:"active",initialBookingStatus:latest.bookingStatus,paymentSnapshot:{bookingFee:latest.payment?.bookingFee||0,roomPaidAmount:v.agreedPrice,roomPaymentStatus:"paid"},createdAt:new Date(),createdBy:auth.currentUser.uid,updatedAt:new Date(),updatedBy:auth.currentUser.uid});
   tx.update(bookingRef,{stay:{...latest.stay,roomTypeId:v.roomTypeId,roomTypeName:v.roomTypeName},bookingStatus:"checked_in",initialBookingStatus:latest.initialBookingStatus||latest.bookingStatus,occupancyId:occupancyRef.id,checkIn:{actualDate:v.actualDate,duration:v.duration,agreedPrice:v.agreedPrice,initialMeterKwh:v.initialMeterKwh,roomId,roomNumber,checkedInAt:new Date(),checkedInBy:auth.currentUser.uid},roomAssignment:{roomId,roomNumber,assignedAt:new Date(),assignedBy:auth.currentUser.uid},updatedAt:new Date(),updatedBy:auth.currentUser.uid});
  });
  $("checkin-feedback").textContent="Check-in berhasil. Durasi, harga kesepakatan, dan meteran awal tersimpan di occupancies.";await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh);
 }catch(e){console.error("Kostory Check-in BUILD 02 error",{stage:failureStage,error:e,stack:e?.stack,roomId,roomNumber,bookingId:r?.id});$("checkin-feedback").textContent="Check-in gagal pada tahap "+failureStage+": "+(e?.message||String(e));$("checkin").disabled=false;}
}

function dateAt(s){const d=new Date(`${s||""}T00:00:00`);return Number.isNaN(d.getTime())?null:d}
function addDuration(s,duration){const d=dateAt(s);if(!d)return null;if(duration==="daily")d.setDate(d.getDate()+1);else if(duration==="weekly")d.setDate(d.getDate()+7);else if(duration==="monthly")d.setMonth(d.getMonth()+1);else if(duration==="yearly")d.setFullYear(d.getFullYear()+1);else return null;return d}
function blocksRoom(b,start,end,currentId){if(b.id===currentId||b.bookingStatus!=="booked"||!b.roomAssignment?.roomId)return false;const os=dateAt(b.stay?.checkIn);if(!os)return false;if(b.stay?.duration==="monthly")return os<end;const oe=addDuration(b.stay?.checkIn,b.stay?.duration);if(!oe)return true;return os<end&&oe>start}
async function getAvailableRooms(r,typeId){
 const [rs,bs]=await Promise.all([getDocs(query(collection(db,"rooms"),where("branchId","==",r.stay.branchId),where("status","==","active"))),getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",r.stay.branchId)))]);
 const start=dateAt(r.stay?.checkIn),end=addDuration(r.stay?.checkIn,r.stay?.duration);
 if(!start||!end)throw new Error("Tanggal check-in atau durasi booking tidak valid.");
 const bookings=bs.docs.map(d=>({id:d.id,...d.data()}));
 return rs.docs.filter(d=>d.data().roomTypeId===typeId&&!bookings.some(b=>b.roomAssignment?.roomId===d.id&&blocksRoom(b,start,end,r.id))).map(d=>({id:d.id,...d.data()}));
}
async function loadRooms(r){try{const rooms=await getAvailableRooms(r,r.stay.roomTypeId);const select=$("room");select.innerHTML='<option value="">Pilih kamar tersedia</option>';rooms.forEach(x=>{const o=document.createElement("option");o.value=x.id+"|"+x.roomNumber;o.textContent=`${r.stay.roomTypeName||"Tipe kamar"} — ${x.roomNumber}`;select.append(o)});$("feedback").textContent=rooms.length?`${rooms.length} kamar sesuai tipe dan periode tersedia.`:"Tidak ada kamar untuk tipe dan periode ini."}catch(e){$("feedback").textContent="Daftar kamar tidak dapat dimuat: "+e.message}}
async function loadChangeTypes(r){try{const snap=await getDocs(query(collection(db,"roomTypes"),where("branchId","==",r.stay.branchId),where("status","==","active")));changeTypes=snap.docs.map(d=>({id:d.id,...d.data()}));const sel=$("change-type");sel.innerHTML='<option value="">Pilih tipe kamar pengganti</option>'+changeTypes.filter(t=>t.id!==r.stay.roomTypeId).map(t=>`<option value="${t.id}">${t.name||"Tipe kamar"}</option>`).join("");if(changeTypes.filter(t=>t.id!==r.stay.roomTypeId).length===0)sel.innerHTML='<option value="">Tidak ada tipe kamar alternatif aktif</option>'}catch(e){$("change-feedback").textContent="Tipe kamar tidak dapat dimuat: "+e.message}}
function selectedChange(r){const t=changeTypes.find(x=>x.id===$("change-type").value);if(!t)return null;const price=Number(t.rates?.[r.stay.duration]||0);return {type:t,price}}
async function refreshChangeRooms(r){const choice=selectedChange(r);$("change-room").innerHTML='<option value="">Memuat kamar tersedia...</option>';$("change-save").disabled=true;if(!choice){$("change-price").textContent="Pilih tipe kamar.";return} $("change-price").textContent=money(choice.price)+" / "+r.stay.duration;try{const rooms=await getAvailableRooms(r,choice.type.id);$("change-room").innerHTML='<option value="">Pilih nomor kamar</option>'+rooms.map(x=>`<option value="${x.id}|${x.roomNumber}">${x.roomNumber}</option>`).join("");$("change-feedback").textContent=rooms.length?`${rooms.length} kamar alternatif tersedia. Kirim penawaran dan tunggu persetujuan penghuni.`:"Tidak ada kamar alternatif yang tersedia pada periode ini."}catch(e){$("change-room").innerHTML='<option value="">Tidak dapat memuat kamar</option>';$("change-feedback").textContent=e.message}}
function sendChangeOffer(r){const choice=selectedChange(r),room=$("change-room").value;if(!choice||!room){$("change-feedback").textContent="Pilih tipe dan nomor kamar pengganti terlebih dahulu.";return}const number=room.split("|")[1];const msg=`Halo ${r.applicant.name}, terkait pengajuan booking Kostory Anda:

ID Booking: ${r.id}
Tipe kamar awal: ${r.stay.roomTypeName}
Kami menawarkan perubahan menjadi:
Tipe kamar: ${choice.type.name}
Nomor kamar: ${number}
Harga baru (${r.stay.duration}): ${money(choice.price)}
Rencana check-in: ${r.stay.checkIn}

Mohon konfirmasi apakah Anda menyetujui perubahan tipe kamar dan harga tersebut. Perubahan baru akan kami simpan setelah mendapat persetujuan Anda.`;window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank");$("change-save").disabled=false;$("change-feedback").textContent="Penawaran WhatsApp dibuka. Klik Simpan setelah disetujui hanya setelah calon penghuni menyatakan setuju."}
async function commitRoomAssignment({booking,r,roomId,roomNumber,roomTypeId,roomTypeName,roomPrice,ratesSnapshot,historyEntry=null}){
 const bookingRef=doc(db,"bookingRequests",booking.id);
 const roomRef=doc(db,"rooms",roomId);
 // One mutex document per physical room serializes simultaneous assignment attempts.
 const lockRef=doc(db,"roomAssignmentLocks",roomId);
 const publicRef=doc(db,"bookingPublicAvailability",publicBlockId(roomId,booking.id));
 const branchQuery=query(collection(db,"bookingRequests"),where("stay.branchId","==",booking.stay.branchId));
 await runTransaction(db,async tx=>{
   const [lockSnap,roomSnap,bookingSnap,branchBookings]=await Promise.all([
     tx.get(lockRef),tx.get(roomRef),tx.get(bookingRef),tx.get(branchQuery)
   ]);
   if(!bookingSnap.exists()) throw new Error("Data booking tidak ditemukan.");
   if(!roomSnap.exists()) throw new Error("Data nomor kamar tidak ditemukan.");
   const latest=bookingSnap.data(),roomData=roomSnap.data();
   if(roomData.branchId!==booking.stay.branchId||roomData.status!=="active"||roomData.roomTypeId!==roomTypeId){
     throw new Error("Nomor kamar tidak aktif atau tidak sesuai cabang/tipe kamar.");
   }
   if(latest.payment?.status!=="verified") throw new Error("Booking fee belum diverifikasi.");
   const start=dateAt(latest.stay?.checkIn),end=addDuration(latest.stay?.checkIn,latest.stay?.duration);
   if(!start||!end) throw new Error("Tanggal atau durasi booking tidak valid.");
   const currentRoom=latest.roomAssignment?.roomId||null;
   const conflict=branchBookings.docs.some(d=>{
     const other={id:d.id,...d.data()};
     if(other.id===booking.id||other.bookingStatus!=="booked"||other.roomAssignment?.roomId!==roomId)return false;
     return blocksRoom(other,start,end,booking.id);
   });
   if(conflict) throw new Error("Kamar sudah ditempati/dipesan pada periode tersebut. Pilih kamar lain.");
   const lockData=lockSnap.exists()?lockSnap.data():{};
   if(lockData.branchId&&lockData.branchId!==booking.stay.branchId) throw new Error("Data pengunci kamar tidak cocok dengan cabang.");
   const patch={
     bookingStatus:"booked",
     roomAssignment:{roomId,roomNumber,assignedAt:new Date(),assignedBy:auth.currentUser.uid},
     updatedAt:new Date(),
     updatedBy:auth.currentUser.uid
   };
   if(roomTypeId!==latest.stay.roomTypeId){
     patch.stay={...latest.stay,roomTypeId,roomTypeName,roomPrice,ratesSnapshot:ratesSnapshot||{}};
     patch.changeHistory=[...(latest.changeHistory||[]),historyEntry||{
       roomTypeId:latest.stay.roomTypeId,roomTypeName:latest.stay.roomTypeName,
       roomPrice:latest.stay.roomPrice,roomAssignment:latest.roomAssignment||null,
       changedAt:new Date().toISOString(),changedBy:auth.currentUser.uid
     }];
   }
   tx.set(lockRef,{
     branchId:booking.stay.branchId,roomId,
     version:Number(lockData.version||0)+1,
     lastBookingId:booking.id,
     updatedAt:new Date(),
     updatedBy:auth.currentUser.uid
   });
   tx.set(publicRef,publicBlockData({branchId:booking.stay.branchId,roomTypeId,roomId,startDate:latest.stay.checkIn,endDate:latest.stay.duration==="monthly"||latest.stay.duration==="yearly"?null:addDurationString(latest.stay.checkIn,latest.stay.duration),duration:latest.stay.duration,status:"reserved"}));
   if(currentRoom&&currentRoom!==roomId)tx.delete(doc(db,"bookingPublicAvailability",publicBlockId(currentRoom,booking.id)));
   tx.update(bookingRef,patch);
 });
}
async function saveRoomTypeChange(r){
 const choice=selectedChange(r),room=$("change-room").value;
 if(!choice||!room){$("change-feedback").textContent="Pilih tipe dan nomor kamar terlebih dahulu.";return}
 if(r.payment?.status!=="verified"){$("change-feedback").textContent="Verifikasi booking fee terlebih dahulu sebelum perubahan disimpan.";return}
 const [roomId,roomNumber]=room.split("|");
 try{
   const old={roomTypeId:r.stay.roomTypeId,roomTypeName:r.stay.roomTypeName,roomPrice:r.stay.roomPrice,roomAssignment:r.roomAssignment||null,changedAt:new Date().toISOString(),changedBy:auth.currentUser.uid};
   await commitRoomAssignment({booking:r,roomId,roomNumber,roomTypeId:choice.type.id,roomTypeName:choice.type.name,roomPrice:choice.price,ratesSnapshot:choice.type.rates||{},historyEntry:old});
   $("change-feedback").textContent="Perubahan tipe kamar tersimpan. Kamar berhasil dikunci melalui transaksi Firestore.";
   await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh);
 }catch(e){$("change-feedback").textContent="Gagal menyimpan perubahan: "+e.message}
}
async function sendPaymentInstructions(r){const feedback=$("feedback");feedback.textContent="Memeriksa rekening aktif cabang...";try{const branchId=String(r.stay?.branchId||"").trim();if(!branchId)throw new Error("ID cabang pada data booking tidak ditemukan.");const snap=await getDoc(doc(db,"branchPaymentAccounts",branchId));if(!snap.exists())throw new Error("Rekening cabang belum terdaftar di Master Rekening.");const a=snap.data();const bank=String(a.bankName||"").trim(),number=String(a.accountNumber||"").trim(),holder=String(a.accountHolder||"").trim();if(a.status!=="active"||!bank||!number||!holder)throw new Error("Rekening cabang belum aktif atau datanya belum lengkap.");const msg=`Halo ${r.applicant.name}, berikut konfirmasi pengajuan booking Kostory Anda.

ID Booking: ${r.id}
Booking fee yang harus ditransfer: ${money(r.payment?.bookingFee||300000)}
Harga kamar (${r.stay.duration}): ${money(r.stay.roomPrice)} — wajib dilunasi sebelum check-in.
Rencana check-in: ${r.stay.checkIn}

Rekening pembayaran:
${bank}
${number}
a.n. ${holder}

Setelah transfer, kirim bukti transfer disini.

More info :
08131566168`;feedback.textContent="";window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank")}catch(e){feedback.textContent=e.message||"Rekening pembayaran gagal dimuat."}}
async function save(r,patch,message){try{await updateDoc(doc(db,"bookingRequests",r.id),{...patch,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});if(patch.bookingStatus==="waitlisted"&&r.roomAssignment?.roomId)await deleteDoc(doc(db,"bookingPublicAvailability",publicBlockId(r.roomAssignment.roomId,r.id)));$("feedback").textContent=message;await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh)}catch(e){$("feedback").textContent="Gagal menyimpan: "+e.message}}
function sendStatus(r){const booked=r.bookingStatus==="booked";if(!booked&&r.bookingStatus!=="waitlisted"){$("feedback").textContent="Tetapkan booked atau waitlisted dahulu.";return}const msg=booked?`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Kamar Anda sudah kami tetapkan.

ID Booking: ${r.id}
Cabang: ${r.stay.branchName}
Tipe kamar: ${r.stay.roomTypeName}
Nomor kamar: ${r.roomAssignment?.roomNumber||"-"}
Harga kamar: ${money(r.stay.roomPrice)}
Pelunasan kamar wajib dilakukan sebelum check-in.
Rencana check-in: ${r.stay.checkIn}

Terima kasih.`:`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Saat ini Anda masuk daftar tunggu dan belum mendapatkan nomor kamar.

ID Booking: ${r.id}
Cabang: ${r.stay.branchName}
Tipe kamar: ${r.stay.roomTypeName}
Rencana check-in: ${r.stay.checkIn}

Terima kasih.`;window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank")}
onAuthStateChanged(auth,async user=>{if(!user){$("user-label").textContent="Login diperlukan";$("list").textContent="Silakan login melalui halaman login Kostory, lalu buka kembali halaman ini.";return}try{const snap=await getDoc(doc(db,"users",user.uid));if(!snap.exists()||snap.data().status!=="active")throw new Error("Akun tidak aktif.");profile=snap.data();if(!["owner","admin_pusat","pengurus_cabang"].includes(profile.role))throw new Error("Akses ditolak.");$("user-label").textContent=profile.fullName||user.email;await load()}catch(e){$("list").textContent=e.message}});$("reload").onclick=load;$("status").onchange=render;$("branch").onchange=render;$("search").oninput=render;
