import { collection, doc, getDocs, getDoc, query, where, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "../../firebase/firebase-config.js";

const ADMIN_WA = "628xxxxxxxxxx"; // Ganti dengan WhatsApp admin Kostory.
const $ = (id) => document.getElementById(id);
const form = $("booking-form");
const steps = [...document.querySelectorAll(".step")];
let current=1, configs=[], selectedConfig=null, selectedRoomType=null, selectedCity=null;

function showStep(n){current=n;steps.forEach(s=>{const on=Number(s.dataset.step)===n;s.hidden=!on;s.classList.toggle("active",on)});$("step-label").textContent=`LANGKAH 0${n}`;$("step-title").textContent=["","Identitas","Pilihan Kost dan Kamar","Kontak Keluarga","Persetujuan"][n];$("step-count").textContent=`${n} / 4`;$("progress").style.width=`${n*25}%`;$("back").hidden=n===1;$("next").hidden=n===4;$("submit").hidden=n!==4;$("error").textContent=""}
function validStep(){const active=steps[current-1];for(const el of active.querySelectorAll("input,select,textarea")){if(el.disabled||el.type==="checkbox"&&el.closest("[hidden]"))continue;if(!el.checkValidity()){el.reportValidity();return false}}return true}
function rupiah(v){return Number(v||0).toLocaleString("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0})}
function normalizePhone(v){let p=String(v||"").replace(/\D/g,"");if(p.startsWith("0"))p="62"+p.slice(1);return p}
function toggleConditional(selectId,wrapId,fieldIds,required){const on=$(selectId).value==="Iya"||$(selectId).value==="Ada";$(wrapId).hidden=!on;fieldIds.forEach(id=>$(id).required=on)}
$("critical-illness").addEventListener("change",()=>{const on=$("critical-illness").value==="Ada";$("illness-detail-wrap").hidden=!on;$("illness-detail").required=on});
$("has-partner").addEventListener("change",()=>{const on=$("has-partner").value==="Iya";$("partner-fields").hidden=!on;["partner-name","partner-relation","partner-phone"].forEach(id=>$(id).required=on)});
$("brings-equipment").addEventListener("change",()=>{const on=$("brings-equipment").value==="Iya";$("equipment-wrap").hidden=!on;$("equipment-detail").required=on});

async function loadConfigs(){
 const snap=await getDocs(query(collection(db,"bookingPublicConfig"),where("active","==",true)));
 configs=snap.docs.map(d=>({id:d.id,...d.data()}));
 const cities=[...new Map(configs.map(c=>[c.cityId||c.cityName,{id:c.cityId||c.cityName,name:c.cityName||c.city||"Kota belum diberi nama"}])).values()];
 $("city").innerHTML='<option value="">Pilih kota</option>'+cities.map(c=>`<option value="${c.id}">${c.name}</option>`).join("");
 if(!cities.length)throw new Error("Belum ada konfigurasi booking aktif yang dipublikasikan untuk kota/cabang.");
}
$("city").addEventListener("change",()=>{
 selectedCity=$("city").value;
 const branches=configs.filter(c=>(c.cityId||c.cityName)===selectedCity);
 $("branch").disabled=false;$("branch").innerHTML='<option value="">Pilih cabang Kostory</option>'+branches.map(c=>`<option value="${c.branchId||c.id}">${c.branchName}</option>`).join("");
 $("room-type").disabled=true;$("room-type").innerHTML='<option value="">Pilih cabang terlebih dahulu</option>';
 selectedConfig=null;selectedRoomType=null;$("rate-preview").textContent="Pilih cabang dan tipe kamar untuk melihat harga serta ketersediaan.";
 $("account").hidden=true;
});
$("branch").addEventListener("change",()=>{
 selectedConfig=configs.find(c=>(c.branchId||c.id)===$("branch").value)||null;
 const types=selectedConfig?.roomTypes||[];
 $("room-type").disabled=!selectedConfig;$("room-type").innerHTML='<option value="">Pilih tipe kamar</option>'+types.filter(t=>t.status!=="inactive").map(t=>`<option value="${t.roomTypeId}">${t.name}</option>`).join("");
 selectedRoomType=null;$("rate-preview").textContent="Pilih tipe kamar untuk melihat harga dan ketersediaan.";
 const a=selectedConfig?.paymentAccount;$("account").hidden=!a;
 if(a)$("account").textContent=`REKENING PEMBAYARAN\n${a.bankName||""}\n${a.accountNumber||""}\na.n. ${a.accountHolder||""}\n\nBooking fee: ${rupiah(300000)}`;
});
function updateRoomPreview(){
 selectedRoomType=(selectedConfig?.roomTypes||[]).find(t=>t.roomTypeId===$("room-type").value)||null;
 if(!selectedRoomType){$("rate-preview").textContent="Pilih tipe kamar untuk melihat harga dan ketersediaan.";return}
 const duration=$("duration").value,rate=selectedRoomType.rates?.[duration];
 const available=selectedRoomType.availableRooms??selectedRoomType.availableCount??null;
 const rateText=rate==null?"Tarif untuk durasi ini belum tersedia.":`Harga ${$("duration").selectedOptions[0].text}: ${rupiah(rate)}`;
 const availability=available==null?"Ketersediaan belum dipublikasikan.":`Kamar tersedia: ${available}`;
 $("rate-preview").textContent=`${selectedRoomType.name}\n${rateText}\n${availability}`;
}
$("room-type").addEventListener("change",updateRoomPreview);
$("duration").addEventListener("change",updateRoomPreview);
$("next").addEventListener("click",()=>{if(!validStep())return;if(current===2&&(!selectedConfig||!selectedRoomType)){ $("error").textContent="Pilih kota, cabang, dan tipe kamar.";return;}if(current===2&&!$("duration").value){$("error").textContent="Pilih durasi sewa.";return;}showStep(Math.min(4,current+1))});
$("back").addEventListener("click",()=>showStep(Math.max(1,current-1)));
function makeId(){const d=new Date(),yy=String(d.getFullYear()).slice(-2),mm=String(d.getMonth()+1).padStart(2,"0"),chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";let s="";for(let i=0;i<4;i++)s+=chars[Math.floor(Math.random()*chars.length)];return `BK-${yy}${mm}-${s}`}
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!validStep())return;const b=$("submit");b.disabled=true;b.textContent="Menyimpan...";
 try{
 const f=Object.fromEntries(new FormData(form).entries()),bookingId=makeId(),rates=selectedRoomType.rates||{},account=selectedConfig.paymentAccount||{};
 const payload={bookingId,applicant:{name:f.name,phone:normalizePhone(f.phone),gender:f.gender,birthDate:f.birthDate,maritalStatus:f.maritalStatus,address:f.address,occupation:f.occupation,company:f.company,smoking:f.smoking,criticalIllness:f.criticalIllness,illnessDetail:f.criticalIllness==="Ada"?f.illnessDetail:""},stay:{cityId:selectedConfig.cityId||selectedCity,cityName:selectedConfig.cityName||selectedConfig.city||"",branchId:selectedConfig.branchId||selectedConfig.id,branchName:selectedConfig.branchName,roomTypeId:selectedRoomType.roomTypeId,roomTypeName:selectedRoomType.name,duration:f.duration,checkIn:f.checkIn,roomPrice:Number(rates[f.duration]||0),ratesSnapshot:rates,availableRoomsSnapshot:selectedRoomType.availableRooms??selectedRoomType.availableCount??null,hasPartner:f.hasPartner,partner:f.hasPartner==="Iya"?{name:f.partnerName,relation:f.partnerRelation,phone:normalizePhone(f.partnerPhone)}:null,bringsEquipment:f.bringsEquipment,equipmentDetail:f.bringsEquipment==="Iya"?f.equipmentDetail:""},familyContact:{name:f.familyName,relation:f.familyRelation,phone:normalizePhone(f.familyPhone),address:f.familyAddress||""},consents:{bookingTermsAccepted:true,residenceRulesAccepted:true},payment:{bookingFee:300000,status:"unverified",accountSnapshot:{bankName:account.bankName||"",accountNumber:account.accountNumber||"",accountHolder:account.accountHolder||""}},bookingStatus:"pending_payment",createdAt:serverTimestamp(),source:"public_web"};
 const ref=doc(db,"bookingRequests",bookingId);if((await getDoc(ref)).exists())throw new Error("ID booking bentrok. Silakan kirim ulang.");await setDoc(ref,payload);
 const msg=`Halo Admin Kostory, saya sudah mengirim pengajuan booking.\n\nID Booking: ${bookingId}\nNama: ${f.name}\nCabang: ${selectedConfig.branchName}\nTipe kamar: ${selectedRoomType.name}\nDurasi: ${$("duration").selectedOptions[0].text}\nRencana check-in: ${f.checkIn}\nHarga kamar: ${rupiah(rates[f.duration])}\n\nMohon konfirmasi booking fee Rp300.000 dan rekening pembayaran.`;
 window.location.href=`https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(msg)}`;form.reset();
 }catch(err){$("error").textContent=err.message||"Pengajuan gagal disimpan. Coba kembali."}finally{b.disabled=false;b.textContent="Kirim Pengajuan"}
});
$("year").textContent=new Date().getFullYear();showStep(1);
loadConfigs().catch(e=>{$("city").innerHTML='<option value="">Data kota/cabang belum tersedia</option>';$("error").textContent=`Konfigurasi booking belum tersedia: ${e.message}`});
