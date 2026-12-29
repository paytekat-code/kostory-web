import { collection, doc, getDocs, getDoc, query, where, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "../../firebase/firebase-config.js";

const ADMIN_WA = "628131566168";
const $ = (id) => document.getElementById(id);
const form = $("booking-form");
const steps = [...document.querySelectorAll(".step")];
let current=1, selectedConfig=null, selectedRoomType=null, selectedCity=null, availabilityCheckSequence=0;

function showStep(n){current=n;steps.forEach(s=>{const on=Number(s.dataset.step)===n;s.hidden=!on;s.classList.toggle("active",on)});$("step-label").textContent=`LANGKAH 0${n}`;$("step-title").textContent=["","Memilih Kamar Baru","Memperkenalkan Diri","Kontak Keluarga","Persetujuan"][n];$("step-count").textContent=`${n} / 4`;$("progress").style.width=`${n*25}%`;$("back").hidden=n===1;$("next").hidden=n===4;$("submit").hidden=n!==4;$("error").textContent=""}
function validStep(){const active=steps[current-1];for(const el of active.querySelectorAll("input,select,textarea")){if(el.disabled||el.type==="checkbox"&&el.closest("[hidden]"))continue;if(!el.checkValidity()){el.reportValidity();return false}}return true}
function rupiah(v){return Number(v||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0})}
function normalizePhone(v){let p=String(v||"").replace(/\D/g,"");if(p.startsWith("0"))p="62"+p.slice(1);return p}
function toggleConditional(selectId,wrapId,fieldIds,required){const on=$(selectId).value==="Iya"||$(selectId).value==="Ada";$(wrapId).hidden=!on;fieldIds.forEach(id=>$(id).required=on)}
$("critical-illness")?.addEventListener("change",()=>{const on=$("critical-illness").value==="Ada";if($("illness-detail-wrap"))$("illness-detail-wrap").hidden=!on;if($("illness-detail"))$("illness-detail").required=on});
$("has-partner")?.addEventListener("change",()=>{const on=$("has-partner").value==="Iya";if($("partner-fields"))$("partner-fields").hidden=!on;["partner-name","partner-relation","partner-phone"].forEach(id=>{if($(id))$(id).required=on})});
$("brings-equipment")?.addEventListener("change",()=>{const on=$("brings-equipment").value==="Iya";if($("equipment-wrap"))$("equipment-wrap").hidden=!on;if($("equipment-detail"))$("equipment-detail").required=on});

let publicCities=[], publicBranches=[];
function escHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

async function loadConfigs(){
 // Hanya membaca lokasi publik. bookingPublicConfig sengaja tidak di-query
 // karena Firestore Rules hanya mengizinkan get per dokumen cabang, bukan list.
 const locSnap = await getDocs(query(
   collection(db,"bookingPublicLocations"),
   where("active","==",true)
 ));
 const locations=locSnap.docs.map(d=>({id:d.id,...d.data()}));
 publicCities=locations.filter(x=>x.type==="city");
 publicBranches=locations.filter(x=>x.type==="branch");
 $("city").innerHTML='<option value="">Pilih kota</option>'+publicCities
   .sort((a,b)=>(a.cityName||"").localeCompare(b.cityName||"","id"))
   .map(c=>`<option value="${escHtml(c.cityId)}">${escHtml(c.cityName)}</option>`).join("");
 if(!publicCities.length)throw new Error("Belum ada kota aktif yang dipublikasikan. Login sebagai Owner, buka /master-data/, lalu muat ulang halaman booking.");
}
$("city").addEventListener("change",()=>{
 selectedCity=$("city").value;
 const branches=publicBranches.filter(c=>c.cityId===selectedCity);
 $("branch").disabled=!branches.length;
 $("branch").innerHTML='<option value="">'+(branches.length?'Pilih cabang Kostory':'Belum ada cabang aktif di kota ini')+'</option>'+
   branches.sort((a,b)=>(a.branchName||"").localeCompare(b.branchName||"","id"))
   .map(c=>`<option value="${escHtml(c.branchId)}">${escHtml(c.branchName)}</option>`).join("");
 $("room-type").disabled=true;$("room-type").innerHTML='<option value="">Pilih cabang terlebih dahulu</option>';
 selectedConfig=null;selectedRoomType=null;$("rate-preview").textContent="Pilih cabang dan tipe kamar untuk melihat harga serta ketersediaan.";$("room-detail-open").hidden=true;

});
$("branch").addEventListener("change",async()=>{
 const branchId=$("branch").value;
 selectedConfig=null;selectedRoomType=null;$("room-detail-open").hidden=true;
 $("room-type").disabled=true;$("room-type").innerHTML='<option value="">Memuat tipe kamar...</option>';
 if(!branchId)return;
 try{
   const snap=await getDoc(doc(db,"bookingPublicConfig",branchId));
   if(!snap.exists()||snap.data().active!==true){
     $("room-type").innerHTML='<option value="">Konfigurasi tipe kamar belum dipublikasikan</option>';
     $("rate-preview").textContent="Lokasi tersedia, tetapi data tipe kamar, tarif, dan rekening cabang belum dipublikasikan oleh Admin.";
    return;
   }
   selectedConfig={id:snap.id,...snap.data()};
   const types=selectedConfig.roomTypes||[];
   $("room-type").disabled=!types.length;
   $("room-type").innerHTML='<option value="">'+(types.length?'Pilih tipe kamar':'Tipe kamar belum tersedia')+'</option>'+
     types.filter(t=>t.status!=="inactive").map(t=>`<option value="${escHtml(t.roomTypeId)}">${escHtml(t.name)}</option>`).join("");
   $("rate-preview").textContent="Pilih tipe kamar untuk melihat harga dan ketersediaan.";
   // Rekening pembayaran tidak ditampilkan pada formulir publik. Admin mengirim instruksi setelah memeriksa pengajuan.
 }catch(error){
   console.error(error);$("room-type").innerHTML='<option value="">Gagal memuat tipe kamar</option>';
   $("rate-preview").textContent="Gagal membaca konfigurasi cabang. Periksa izin baca bookingPublicConfig.";
 }
});
async function updateRoomPreview(){
 selectedRoomType=(selectedConfig?.roomTypes||[]).find(t=>t.roomTypeId===$("room-type").value)||null;
 if(!selectedRoomType){$("rate-preview").textContent="Pilih tipe kamar untuk melihat harga dan ketersediaan.";$("room-detail-open").hidden=true;return}
 $("room-detail-open").hidden=false;
 const checkSequence=++availabilityCheckSequence;
 const duration=$("duration").value,rate=selectedRoomType.rates?.[duration],rateText=rate==null?"Tarif untuk durasi ini belum tersedia.":`Harga ${$("duration").selectedOptions[0]?.text||duration}: ${rupiah(rate)}`;
 const checkIn=document.querySelector('[name="checkIn"]')?.value;
 if(!duration||!checkIn){$("rate-preview").textContent=`${selectedRoomType.name}\n${rateText}\nPilih tanggal check-in dan durasi untuk memeriksa ketersediaan.`;return}
 try{
  const start=toDate(checkIn),end=addDurationPublic(checkIn,duration);if(!start||!end)throw new Error("Tanggal atau durasi tidak valid.");
  const branchId=selectedConfig.branchId||selectedConfig.id;
  const blocks=await getDocs(query(collection(db,"bookingPublicAvailability"),where("branchId","==",branchId)));
  if(checkSequence!==availabilityCheckSequence)return;
  const blockedRoomIds=new Set(blocks.docs.map(d=>d.data()).filter(b=>b.roomTypeId===selectedRoomType.roomTypeId&&isOverlapping(b,start,end)).map(b=>b.roomId));
  const total=Math.max(0,Number(selectedRoomType.totalActiveRooms||0));
  const available=Math.max(0,total-blockedRoomIds.size);
  const status=available>0?"✓ Kamar tersedia":"✕ Kamar full booked";
  const note=available>0?"Silakan lanjutkan pengajuan booking.":"Kamar sedang penuh. Pengajuan Anda akan dimasukkan ke Waiting List.";
  $("rate-preview").innerHTML=`<strong>${escHtml(selectedRoomType.name)}</strong><br>${escHtml(rateText)}<br><strong class="availability-status ${available>0?"available":"full"}">${status}</strong><br>${escHtml(note)}`;
 }catch(error){if(checkSequence!==availabilityCheckSequence)return;console.error("Availability check",error);$("rate-preview").textContent=`${selectedRoomType.name}\n${rateText}\nStatus ketersediaan belum dapat diperiksa. Silakan muat ulang atau hubungi Admin.`}
}
function toDate(value){const d=new Date(`${value}T00:00:00`);return Number.isNaN(d.getTime())?null:d}
function addDurationPublic(value,duration){const d=toDate(value);if(!d)return null;if(duration==="daily")d.setDate(d.getDate()+1);else if(duration==="weekly")d.setDate(d.getDate()+7);else if(duration==="monthly")d.setMonth(d.getMonth()+1);else if(duration==="yearly")d.setFullYear(d.getFullYear()+1);else return null;return d}
function isOverlapping(block,start,end){const bs=toDate(block.startDate);if(!bs||bs>=end)return false;if(block.blocksUntilReleased)return true;const be=toDate(block.endDate);return !be||be>start}

function firstValue(objects, keys){
 for(const obj of objects){if(!obj||typeof obj!=="object")continue;for(const key of keys){const value=obj[key];if(value!==undefined&&value!==null&&value!==""&&!(Array.isArray(value)&&!value.length))return value;}}
 return null;
}
function asItems(value){
 if(value==null)return [];
 if(Array.isArray(value))return value.map(x=>typeof x==="string"?x:(x?.name||x?.label||x?.title||"")).filter(Boolean);
 if(typeof value==="string")return value.split(/\r?\n|[,;•]/).map(x=>x.trim()).filter(Boolean);
 if(typeof value==="object")return Object.values(value).filter(v=>typeof v==="string"&&v.trim());
 return [String(value)];
}
function detailSection(title,icon,items){
 const list=asItems(items);
 return `<article class="detail-section"><div class="detail-section-title"><span>${icon}</span><h3>${title}</h3></div>${list.length?`<ul>${list.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`:'<p class="detail-empty">Informasi belum tersedia.</p>'}</article>`;
}
let globalFacilityMapPromise=null;
async function resolveRoomTypeFacilities(room){
 // room-types menyimpan pilihan sebagai ID dokumen globalFacilities, bukan nama fasilitas.
 const roomIds=Array.isArray(room.roomFacilityIds)?room.roomFacilityIds:[];
 const bathroomIds=Array.isArray(room.bathroomFacilityIds)?room.bathroomFacilityIds:[];
 if(!roomIds.length&&!bathroomIds.length)return {roomFacilities:[],bathroomFacilities:[]};
 if(!globalFacilityMapPromise){
  globalFacilityMapPromise=getDocs(collection(db,"globalFacilities"))
   .then(snapshot=>new Map(snapshot.docs.map(d=>[d.id,{id:d.id,...d.data()}])))
   .catch(error=>{globalFacilityMapPromise=null;throw error;});
 }
 const facilityMap=await globalFacilityMapPromise;
 const namesFor=(ids,category)=>ids.map(id=>facilityMap.get(id))
  .filter(item=>item&&(!item.category||item.category===category))
  .map(item=>item.name||item.label||item.title).filter(Boolean);
 return {roomFacilities:namesFor(roomIds,"room"),bathroomFacilities:namesFor(bathroomIds,"bathroom")};
}
async function openRoomDetails(){
 if(!selectedConfig||!selectedRoomType)return;
 const branch=selectedConfig,room=selectedRoomType;
 const branchName=branch.branchName||branch.name||$("branch").selectedOptions[0]?.text||"Kostory";
 const roomName=room.name||$("room-type").selectedOptions[0]?.text||"Tipe Kamar";
 const branchFacilities=firstValue([branch,branch.publicDetails,branch.facilities],["branchFacilities","kostFacilities","propertyFacilities","facilities","facilityList","sharedFacilities"]);
 const roomSize=firstValue([room,room.details,room.specification],["roomSize","size","roomArea","area","sizeDescription"])
   || (room.lengthM&&room.widthM?`${room.lengthM} × ${room.widthM} m${room.areaM2?` (${room.areaM2} m²)`:""}`:null);
 const policies=firstValue([branch,branch.publicDetails,room,room.details],["policies","policy","kebijakan","houseRules","rules"]);
 $("room-detail-title").textContent=roomName;
 $("room-detail-branch").textContent=branchName;
 $("room-detail-content").innerHTML=
  detailSection("Fasilitas Kost","⌂",branchFacilities)+
  detailSection("Ukuran Kamar","▦",roomSize)+
  detailSection("Fasilitas Kamar","✦","Memuat...")+
  detailSection("Fasilitas KM","♨","Memuat...")+
  detailSection("Kebijakan","✓",policies);
 $("room-detail-modal").hidden=false;
 document.body.classList.add("modal-open");
 try{
  const {roomFacilities,bathroomFacilities}=await resolveRoomTypeFacilities(room);
  if(selectedRoomType!==room||$("room-detail-modal").hidden)return;
  const sections=$("room-detail-content").querySelectorAll(".detail-section");
  sections[2].outerHTML=detailSection("Fasilitas Kamar","✦",roomFacilities);
  sections[3].outerHTML=detailSection("Fasilitas KM","♨",bathroomFacilities);
 }catch(error){
  console.error("Gagal memuat fasilitas tipe kamar:",error);
  const sections=$("room-detail-content").querySelectorAll(".detail-section");
  if(sections[2])sections[2].innerHTML='<div class="detail-section-title"><span>✦</span><h3>Fasilitas Kamar</h3></div><p class="detail-empty">Fasilitas belum dapat dimuat. Periksa izin baca globalFacilities.</p>';
  if(sections[3])sections[3].innerHTML='<div class="detail-section-title"><span>♨</span><h3>Fasilitas KM</h3></div><p class="detail-empty">Fasilitas belum dapat dimuat. Periksa izin baca globalFacilities.</p>';
 }
 const message=`Halo Admin,\n\nSaya tertarik dengan tipe ${roomName} di ${branchName.toUpperCase()}, mohon informasi lebih lanjut.`;
 $("room-detail-wa").href=`https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(message)}`;
}
function closeRoomDetails(){
 $("room-detail-modal").hidden=true;
 document.body.classList.remove("modal-open");
}
$("room-detail-open").addEventListener("click",openRoomDetails);
$("room-detail-modal").querySelectorAll("[data-detail-close]").forEach(el=>el.addEventListener("click",closeRoomDetails));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("room-detail-modal").hidden)closeRoomDetails();});

$("room-type").addEventListener("change",updateRoomPreview);
$("duration").addEventListener("change",updateRoomPreview);
document.querySelector('[name="checkIn"]')?.addEventListener("change",updateRoomPreview);
$("next").addEventListener("click",()=>{if(!validStep())return;if(current===1&&(!selectedConfig||!selectedRoomType)){ $("error").textContent="Pilih kota, cabang, dan tipe kamar.";return;}if(current===1&&!$("duration").value){$("error").textContent="Pilih durasi sewa.";return;}showStep(Math.min(4,current+1))});
$("back").addEventListener("click",()=>showStep(Math.max(1,current-1)));
function makeId(){const d=new Date(),yy=String(d.getFullYear()).slice(-2),mm=String(d.getMonth()+1).padStart(2,"0"),chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";let s="";for(let i=0;i<4;i++)s+=chars[Math.floor(Math.random()*chars.length)];return `BK-${yy}${mm}-${s}`}
function calcAge(birthDate){
 const birth=new Date(`${birthDate}T00:00:00`);
 const today=new Date();
 let age=today.getFullYear()-birth.getFullYear();
 const beforeBirthday=today.getMonth()<birth.getMonth() ||
   (today.getMonth()===birth.getMonth() && today.getDate()<birth.getDate());
 if(beforeBirthday)age--;
 return age;
}
function formatDateId(value){
 const d=new Date(`${value}T00:00:00`);
 return new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"long",year:"numeric"}).format(d).toUpperCase();
}
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!validStep())return;
 const b=$("submit");b.disabled=true;b.textContent="Menyimpan pengajuan...";
 try{
 const f=Object.fromEntries(new FormData(form).entries()),bookingId=makeId(),rates=selectedRoomType.rates||{},account=selectedConfig.paymentAccount||{};
 const rawPhone=String(f.phone||"").trim();
 const payload={bookingId,applicant:{name:f.name,phone:normalizePhone(f.phone),gender:f.gender,birthDate:f.birthDate,maritalStatus:f.maritalStatus,address:f.address,occupation:f.occupation,company:f.company,vehicle:f.vehicle,smoking:f.smoking,criticalIllness:f.criticalIllness,illnessDetail:f.criticalIllness==="Ada"?f.illnessDetail:""},stay:{cityId:selectedConfig.cityId||selectedCity,cityName:selectedConfig.cityName||selectedConfig.city||"",branchId:selectedConfig.branchId||selectedConfig.id,branchName:selectedConfig.branchName,roomTypeId:selectedRoomType.roomTypeId,roomTypeName:selectedRoomType.name,duration:f.duration,checkIn:f.checkIn,roomPrice:Number(rates[f.duration]||0),ratesSnapshot:rates,hasPartner:f.hasPartner,partner:f.hasPartner==="Iya"?{name:f.partnerName,relation:f.partnerRelation,phone:normalizePhone(f.partnerPhone)}:null,bringsEquipment:f.bringsEquipment,equipmentDetail:f.bringsEquipment==="Iya"?f.equipmentDetail:""},familyContact:{name:f.familyName,relation:f.familyRelation,phone:normalizePhone(f.familyPhone),address:f.familyAddress||""},consents:{bookingTermsAccepted:true,residenceRulesAccepted:true},payment:{bookingFee:300000,status:"unverified",accountSnapshot:{bankName:account.bankName||"",accountNumber:account.accountNumber||"",accountHolder:account.accountHolder||""}},bookingStatus:"pending_payment",createdAt:serverTimestamp(),source:"public_web"};
 const ref=doc(db,"bookingRequests",bookingId);
 if((await getDoc(ref)).exists())throw new Error("ID booking bentrok. Silakan kirim ulang.");
 await setDoc(ref,payload);
 const durationLabel={daily:"HARIAN",weekly:"MINGGUAN",monthly:"BULANAN",yearly:"TAHUNAN"}[f.duration]||String(f.duration).toUpperCase();
 const partnerSentence=f.hasPartner==="Iya"
   ? `, dan Rencana akan tinggal bersama ${f.partnerRelation} saya ${f.partnerName}`
   : "";
 const msg=[
   "Halo Admin Kostory",
   "",
   `Perkenalkan saya ${f.name}, ${f.gender} (${calcAge(f.birthDate)} tahun), saya telah mengajukan untuk booking untuk Kost ${durationLabel}, yang rencana akan Check-in tanggal ${formatDateId(f.checkIn)}, di ${String(selectedConfig.branchName||"").toUpperCase()}.`,
   "",
   `Saya ${f.maritalStatus}, bekerja sebagai ${f.occupation} di ${f.company}${partnerSentence}.`,
   "",
   "Saya telah menyetujui syarat dan ketentuan booking, dan bersedia mematuhi Peraturan Tinggal di Kostory.",
   "",
   `No Whatsapp : ${rawPhone}`,
   `No Pengajuan : ${bookingId}`,
   "",
   "Terimakasih"
 ].join("\n");
 b.textContent="Mengarahkan ke WhatsApp...";
 window.location.href=`https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(msg)}`;
 }catch(err){console.error(err);$("error").textContent=err.message||"Pengajuan gagal disimpan. Coba kembali."}
 finally{b.disabled=false;b.textContent="Pengajuan Booking via WhatsApp"}
});
$("year").textContent=new Date().getFullYear();showStep(1);
 loadConfigs().catch(e=>{console.error("Gagal memuat lokasi booking:",e);$("city").innerHTML='<option value="">Gagal memuat data kota</option>';$("error").textContent=`Data lokasi belum dapat dimuat: ${e.message}`;});
