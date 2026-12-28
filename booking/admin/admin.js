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
async function loadRooms(r){try{const [s,bs]=await Promise.all([getDocs(query(collection(db,"rooms"),where("branchId","==",r.stay.branchId),where("status","==","active"))),getDocs(query(collection(db,"bookingRequests"),where("stay.branchId","==",r.stay.branchId)))]);const occupied=new Set(bs.docs.map(d=>d.data()).filter(x=>x.bookingStatus==="booked"&&x.roomAssignment?.roomId&&x.id!==r.id).map(x=>x.roomAssignment.roomId));const select=$("room");s.docs.filter(d=>!occupied.has(d.id)).forEach(d=>{const x=d.data();const o=document.createElement("option");o.value=d.id+"|"+x.roomNumber;o.textContent=x.roomNumber;select.append(o)})}catch(e){$("feedback").textContent="Daftar kamar tidak dapat dimuat: "+e.message}}
async function sendPaymentInstructions(r){
  const feedback=$("feedback");
  feedback.textContent="Memeriksa rekening pembayaran cabang...";
  try{
    // Selalu ambil konfigurasi terbaru agar rekening yang baru ditambahkan/
    // diperbarui di Master Rekening langsung digunakan oleh instruksi WA.
    const configSnap=await getDoc(doc(db,"bookingPublicConfig",r.stay.branchId));
    if(!configSnap.exists()) throw new Error("Konfigurasi Booking cabang belum tersedia. Periksa publikasi Master Data.");
    const config=configSnap.data();
    const account=config.paymentAccount||{};
    const bankName=String(account.bankName||"").trim();
    const accountNumber=String(account.accountNumber||"").trim();
    const accountHolder=String(account.accountHolder||"").trim();

    if(config.active!==true || !bankName || !accountNumber || !accountHolder){
      throw new Error("Rekening aktif cabang belum lengkap. Periksa Master Rekening dan publikasikan ulang konfigurasi Booking.");
    }

    const msg=`Halo ${r.applicant.name}, berikut konfirmasi pengajuan booking Kostory Anda.

ID Booking: ${r.id}
Booking fee yang harus ditransfer: ${money(r.payment?.bookingFee||300000)}
Harga kamar (${r.stay.duration}): ${money(r.stay.roomPrice)} — wajib dilunasi sebelum check-in.
Rencana check-in: ${r.stay.checkIn}

Rekening pembayaran:
${bankName}
${accountNumber}
a.n. ${accountHolder}

Setelah transfer, mohon konfirmasi melalui WhatsApp ini. Tidak perlu mengunggah bukti transfer.`;
    feedback.textContent="";
    window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank");
  }catch(error){
    console.error("Gagal menyiapkan instruksi pembayaran:",error);
    feedback.textContent=error.message||"Rekening pembayaran gagal dimuat. Instruksi WhatsApp tidak dikirim.";
  }
}
async function save(r,patch,message){try{await updateDoc(doc(db,"bookingRequests",r.id),{...patch,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});$("feedback").textContent=message;await load();const fresh=records.find(x=>x.id===r.id);if(fresh)openDetail(fresh)}catch(e){$("feedback").textContent="Gagal menyimpan: "+e.message}}
function sendStatus(r){const booked=r.bookingStatus==="booked";if(!booked&&r.bookingStatus!=="waitlisted"){ $("feedback").textContent="Tetapkan booked atau waitlisted dahulu.";return}const msg=booked?`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Kamar Anda sudah kami tetapkan.\n\nID Booking: ${r.id}\nCabang: ${r.stay.branchName}\nNomor kamar: ${r.roomAssignment?.roomNumber||"-"}\nHarga kamar: ${money(r.stay.roomPrice)}\nPelunasan kamar wajib dilakukan sebelum check-in.\nRencana check-in: ${r.stay.checkIn}\n\nTerima kasih.`:`Halo ${r.applicant.name}, pembayaran booking fee Kostory telah kami verifikasi. Saat ini Anda masuk daftar tunggu dan belum mendapatkan nomor kamar. Kami akan menginformasikan kembali apabila kamar tersedia.\n\nID Booking: ${r.id}\nCabang: ${r.stay.branchName}\nTipe kamar: ${r.stay.roomTypeName}\nRencana check-in: ${r.stay.checkIn}\n\nTerima kasih.`;window.open(`https://wa.me/${phone(r.applicant.phone)}?text=${encodeURIComponent(msg)}`,"_blank")}
onAuthStateChanged(auth,async user=>{if(!user){$("user-label").textContent="Login diperlukan";$("list").textContent="Silakan login melalui halaman login Kostory, lalu buka kembali halaman ini.";return}try{const snap=await getDoc(doc(db,"users",user.uid));if(!snap.exists()||snap.data().status!=="active")throw new Error("Akun tidak aktif.");profile=snap.data();if(!["owner","admin_pusat","pengurus_cabang"].includes(profile.role))throw new Error("Akses ditolak.");$("user-label").textContent=profile.fullName||user.email;await load()}catch(e){$("list").textContent=e.message}});$("reload").onclick=load;$("status").onchange=render;
