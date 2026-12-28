import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { collection, doc, getDoc, getDocs, query, where, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db } from "../../firebase/firebase-config.js";
const ADMIN_WA="628xxxxxxxxxx"; // Ganti nomor WA admin/pengurus.
const $=id=>document.getElementById(id);let profile=null,records=[];
const money=n=>Number(n||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0});
const phone=p=>String(p||"").replace(/\D/g,"").replace(/^0/,"62");
async function load(){ $("list").textContent="Memuat data...";try{let snaps=[];if(profile.role==="pengurus_cabang"){for(const branchId of (profile.assignedBranches||[])){snaps.push(await getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",branchId))))}}else{snaps=[await getDocs(collection(db,"bookingRequests"))]}records=snaps.flatMap(s=>s.docs.map(d=>({id:d.id,...d.data()}))).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));render()}catch(e){$("list").textContent="Gagal memuat: "+e.message}}
function render(){const f=$("status").value;const rows=records.filter(r=>f==="all"||r.bookingStatus===f);$("list").innerHTML=rows.length?rows.map(r=>`<article class="item"><div><b>${r.applicant?.name||"-"}</b> <span class="tag">${r.bookingStatus||"-"}</span><br><small>${r.id} · ${r.stay?.branchName||r.stay?.branchId||""} · ${r.stay?.checkIn||""}</small><p>${r.stay?.roomTypeName||""} · ${money(r.stay?.roomPrice)} / ${r.stay?.duration||""}</p><small>Booking fee: ${r.payment?.status==="verified"?"Terverifikasi":"Belum diverifikasi"}</small></div><button data-id="${r.id}">Kelola</button></article>`).join(""):"Tidak ada data booking.";document.querySelectorAll("[data-id]").forEach(b=>b.addEventListener("click",()=>openDetail(records.find(r=>r.id===b.dataset.id))))}
function openDetail(r){if(!r)return;const content=$("detail-content");content.innerHTML=`<h2>${r.applicant?.name||"-"}</h2><p class="muted">${r.id} · ${r.stay?.branchName||""}</p><p>WhatsApp: ${r.applicant?.phone||"-"}<br>Tipe kamar: ${r.stay?.roomTypeName||"-"}<br>Rencana check-in: ${r.stay?.checkIn||"-"}<br>Harga kamar: <b>${money(r.stay?.roomPrice)}</b><br>Booking fee: <b>${money(r.payment?.bookingFee)}</b></p><p>Status pembayaran: <b>${r.payment?.status||"unverified"}</b><br>Status booking: <b>${r.bookingStatus}</b></p><div class="field"><label>Nomor kamar (isi untuk status booked)</label><select id="room"><option value="">Pilih kamar tersedia</option></select></div><div class="actions"><button id="payment-wa">Kirim Instruksi Pembayaran WA</button><button id="verify" ${r.payment?.status==="verified"?"disabled":""}>Verifikasi Pembayaran</button><button id="book" ${r.payment?.status!=="verified"?"disabled":""}>Tetapkan Booked</button><button id="wait" ${r.payment?.status!=="verified"?"disabled":""}>Tetapkan Waitlisted</button><button id="wa">WhatsApp Konfirmasi</button></div><p id="feedback" class="muted"></p>`;$("detail").showModal();loadRooms(r);$("payment-wa").onclick=()=>sendPaymentInstructions(r);$("verify").onclick=async()=>{await save(r,{payment:{...r.payment,status:"verified",verifiedAt:serverTimestamp(),verifiedBy:auth.currentUser.uid}},"Pembayaran diverifikasi.")};$("book").onclick=async()=>{const room=$("room").value;if(!room){$("feedback").textContent="Pilih kamar terlebih dahulu.";return}const selected=room.split("|");await save(r,{bookingStatus:"booked",roomAssignment:{roomId:selected[0],roomNumber:selected[1],assignedAt:serverTimestamp(),assignedBy:auth.currentUser.uid}},"Status booked tersimpan.")};$("wait").onclick=async()=>{await save(r,{bookingStatus:"waitlisted",roomAssignment:null},"Status waitlisted tersimpan.")};$("wa").onclick=()=>sendStatus(r)}
function addDuration(dateString,duration){
  const d=new Date(`${dateString}T00:00:00`);
  if(Number.isNaN(d.getTime())) return null;
  if(duration==="daily") d.setDate(d.getDate()+1);
  else if(duration==="weekly") d.setDate(d.getDate()+7);
  else if(duration==="monthly") d.setMonth(d.getMonth()+1);
  else if(duration==="yearly") d.setFullYear(d.getFullYear()+1);
  else return null;
  return d;
}
function dateAt(dateString){
  const d=new Date(`${dateString||""}T00:00:00`);
  return Number.isNaN(d.getTime())?null:d;
}
function bookingBlocksRoom(other,requestedStart,requestedEnd,currentId){
  if(other.id===currentId||other.bookingStatus!=="booked"||!other.roomAssignment?.roomId) return false;
  const otherStart=dateAt(other.stay?.checkIn);
  if(!otherStart) return false;
  // Penghuni bulanan dianggap otomatis memperpanjang masa tinggal,
  // sehingga kamar tetap terkunci sampai status booking/penempatan diakhiri.
  if(other.stay?.duration==="monthly") return otherStart<requestedEnd;
  const otherEnd=addDuration(other.stay?.checkIn,other.stay?.duration);
  if(!otherEnd) return true; // durasi tak dikenal: amankan kamar, jangan anggap tersedia
  return otherStart<requestedEnd && otherEnd>requestedStart;
}
async function loadRooms(r){
  try{
    const [roomSnap,bookingSnap]=await Promise.all([
      getDocs(query(collection(db,"rooms"),where("branchId","==",r.stay.branchId),where("status","==","active"))),
      getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",r.stay.branchId)))
    ]);
    const requestedStart=dateAt(r.stay?.checkIn);
    const requestedEnd=addDuration(r.stay?.checkIn,r.stay?.duration);
    const select=$("room");
    select.innerHTML='<option value="">Pilih kamar tersedia</option>';
    if(!requestedStart||!requestedEnd){
      $("feedback").textContent="Tanggal check-in atau durasi booking tidak valid.";
      return;
    }
    const bookings=bookingSnap.docs.map(d=>({id:d.id,...d.data()}));
    const matchingRooms=roomSnap.docs.filter(d=>{
      const room=d.data();
      return room.roomTypeId===r.stay.roomTypeId;
    });
    const available=matchingRooms.filter(roomDoc=>{
      const roomId=roomDoc.id;
      return !bookings.some(b=>
        b.roomAssignment?.roomId===roomId &&
        bookingBlocksRoom(b,requestedStart,requestedEnd,r.id)
      );
    });
    available.forEach(d=>{
      const room=d.data();
      const option=document.createElement("option");
      option.value=d.id+"|"+room.roomNumber;
      option.textContent=`${r.stay.roomTypeName||"Tipe kamar"} — ${room.roomNumber}`;
      select.append(option);
    });
    if(!available.length){
      $("feedback").textContent=matchingRooms.length
        ?"Tidak ada nomor kamar dengan tipe ini yang tersedia pada periode tersebut."
        :"Belum ada nomor kamar aktif untuk tipe kamar booking ini.";
    }else{
      $("feedback").textContent=`${available.length} kamar sesuai tipe dan periode tersedia.`;
    }
  }catch(e){
    $("feedback").textContent="Daftar kamar tidak dapat dimuat: "+e.message;
  }
}
function sendPaymentInstructions(r){const msg=`Halo ${r.applicant.name}, berikut konfirmasi pengajuan booking Kostory Anda.

ID Booking: ${r.id}
Booking fee yang harus ditransfer: ${money(r.payment?.bookingFee||300000)}
Harga kamar (${r.stay.duration}): ${money(r.stay.roomPrice)} — wajib dilunasi sebelum check-in.
Rencana check-in: ${r.stay.checkIn}

Rekening pembayaran:
${r.payment?.accountSnapshot?.bankName||""}
${r.payment?.accountSnapshot?.accountNumber||""}
a.n. ${r.payment?.accountSnapshot?.accountHolder||""}

Setelah transfer, mohon konfirmasi melalui WhatsApp ini. Tidak perlu mengunggah bukti transfer.`;window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank")}
async function save(r,patch,message){try{await updateDoc(doc(db,"bookingRequests",r.id),{...patch,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});$("feedback").textContent=message;await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh)}catch(e){$("feedback").textContent="Gagal menyimpan: "+e.message}}
function sendStatus(r){const booked=r.bookingStatus==="booked";if(!booked&&r.bookingStatus!=="waitlisted"){ $("feedback").textContent="Tetapkan booked atau waitlisted dahulu.";return}const msg=booked?`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Kamar Anda sudah kami tetapkan.\n\nID Booking: ${r.id}\nCabang: ${r.stay.branchName}\nNomor kamar: ${r.roomAssignment?.roomNumber||"-"}\nHarga kamar: ${money(r.stay.roomPrice)}\nPelunasan kamar wajib dilakukan sebelum check-in.\nRencana check-in: ${r.stay.checkIn}\n\nTerima kasih.`:`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Saat ini Anda masuk daftar tunggu dan belum mendapatkan nomor kamar. Kami akan menginformasikan kembali apabila kamar tersedia.\n\nID Booking: ${r.id}\nCabang: ${r.stay.branchName}\nTipe kamar: ${r.stay.roomTypeName}\nRencana check-in: ${r.stay.checkIn}\n\nTerima kasih.`;window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank")}
onAuthStateChanged(auth,async user=>{if(!user){$("user-label").textContent="Login diperlukan";$("list").textContent="Silakan login melalui halaman login Kostory, lalu buka kembali halaman ini.";return}try{const snap=await getDoc(doc(db,"users",user.uid));if(!snap.exists()||snap.data().status!=="active")throw new Error("Akun tidak aktif.");profile=snap.data();if(!["owner","admin_pusat","pengurus_cabang"].includes(profile.role))throw new Error("Akses ditolak.");$("user-label").textContent=profile.fullName||user.email;await load()}catch(e){$("list").textContent=e.message}});$("reload").onclick=load;$("status").onchange=render;
