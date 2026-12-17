import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const allowedEmails = ["paytekat@gmail.com", "bibitwasilah@gmail.com"];
const bookingId = new URLSearchParams(location.search).get("id");
let booking = null;
const $ = id => document.getElementById(id);
const todayISO = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const parseISO = value => { const [y,m,d] = value.split("-").map(Number); return new Date(y,m-1,d,12); };
const addPeriod = (date, unit, amount) => {
  const d = new Date(date);
  if (unit === "harian") d.setDate(d.getDate()+amount);
  if (unit === "mingguan") d.setDate(d.getDate()+7*amount);
  if (unit === "bulanan") { const day=d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+amount); const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate(); d.setDate(Math.min(day,last)); }
  if (unit === "tahunan") { const month=d.getMonth(), day=d.getDate(); d.setDate(1); d.setFullYear(d.getFullYear()+amount); d.setMonth(month); const last=new Date(d.getFullYear(),month+1,0).getDate(); d.setDate(Math.min(day,last)); }
  return d;
};
const addDays = (date, days) => { const d=new Date(date); d.setDate(d.getDate()+days); return d; };
const dateLong = date => new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"long",year:"numeric"}).format(date);
const money = value => new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(value);
const unitLabel = {harian:"Hari",mingguan:"Minggu",bulanan:"Bulan",tahunan:"Tahun"};
let currentUser = null;
onAuthStateChanged(auth, async user => {
  if (!user || !allowedEmails.includes(user.email?.toLowerCase())) { $("guest-info").textContent="Akses admin diperlukan. Silakan login dari halaman Admin Booking."; $("make-pdf").disabled=true; return; }
  currentUser=user;
  if (!bookingId) { $("guest-info").textContent="Nomor booking tidak ditemukan."; return; }
  try {
    const snap=await getDoc(doc(db,"bookings",bookingId));
    if (!snap.exists()) { $("guest-info").textContent="Data booking tidak ditemukan."; return; }
    booking={id:snap.id,...snap.data()};
    const p=booking.personalInfo||{}, k=booking.kostInfo||{};
    $("guest-info").innerHTML=`<strong>${escapeHtml(p.name||"-")}</strong> · ${escapeHtml(k.branch||"- ")} · ${escapeHtml(k.roomType||"- ")}<br>${escapeHtml(p.address||"")} · ${escapeHtml(p.phone||"")}`;
    $("checkin").value=k.checkIn||todayISO(new Date());
    const dur=String(k.duration||"bulanan").toLowerCase();
    $("duration").value=dur.includes("hari")?"harian":dur.includes("minggu")?"mingguan":dur.includes("tahun")?"tahunan":"bulanan";
    $("invoice-date").value=todayISO(new Date());
    updatePreview();
  } catch(e) { console.error(e); $("guest-info").textContent="Gagal memuat data booking."; }
});
["checkin","duration","volume","price","invoice-date"].forEach(id=>$(id).addEventListener("input",updatePreview));
function invoiceValues(){
  const checkin=$("checkin").value, volume=Number($("volume").value), price=Number($("price").value), invoiceDate=$("invoice-date").value;
  if(!checkin||!invoiceDate||!Number.isInteger(volume)||volume<1||!Number.isFinite(price)||price<0) return null;
  const start=parseISO(checkin), checkout=addPeriod(start,$("duration").value,volume), due=addDays(parseISO(invoiceDate),3);
  return {start,checkout,due,volume,price,total:volume*price,invoiceDate:parseISO(invoiceDate),unit:$("duration").value,room:$("room").value.trim()};
}
function updatePreview(){
  const v=invoiceValues();
  $("checkout-preview").textContent=v?dateLong(v.checkout):"—";
  $("due-preview").textContent=v?dateLong(v.due):"—";
  $("total-preview").textContent=v?money(v.total):"Rp0";
}
$("back").addEventListener("click",()=>location.href="admin.html");
$("make-pdf").addEventListener("click",createInvoicePdf);
async function createInvoicePdf(){
  $("error").textContent="";
  const v=invoiceValues();
  if(!booking||!v){$("error").textContent="Lengkapi tanggal, volume angka minimal 1, dan harga terlebih dahulu.";return;}
  if(!window.jspdf?.jsPDF){$("error").textContent="Library PDF belum termuat. Muat ulang halaman.";return;}
  const p=booking.personalInfo||{},k=booking.kostInfo||{};
  const invoiceNo=`KST-${todayISO(new Date()).replaceAll("-","")}-${booking.id.slice(0,5).toUpperCase()}`;
  const {jsPDF}=window.jspdf; const pdf=new jsPDF({unit:"mm",format:"a4"});
  const L=15,R=195,W=180;
  pdf.setTextColor(0,0,0);pdf.setFont("helvetica","bold");pdf.setFontSize(24);
  pdf.setFillColor(235,177,55);pdf.circle(44,26,12,"F");pdf.setTextColor(0,0,0);pdf.text("Kostory",L+2,32);
  pdf.setFont("helvetica","normal");pdf.setFontSize(8);pdf.text("WHERE STORIES FIND HOME",L+2,39);
  pdf.setFontSize(9);pdf.text(["Kostory Palembang","Jl. H Sanusi Lr. Mekar 1 No.888","Sukabangun - Sukarami","Kota Palembang","0813-8321-0009","kostory888@gmail.com"],R,12,{align:"right"});
  pdf.setDrawColor(0);pdf.setLineWidth(.35);pdf.line(L,48,R,48);
  pdf.rect(128,54,67,18);pdf.setFontSize(10);pdf.setFont("helvetica","bold");pdf.text(`Faktur # ${invoiceNo}`,132,60);pdf.text("Tanggal Faktur",132,66);pdf.text("Jatuh Tempo",132,71);pdf.setFont("helvetica","normal");pdf.text(dateLong(v.invoiceDate),159,66);pdf.text(dateLong(v.due),159,71);
  pdf.rect(L,82,W,25);pdf.setFont("helvetica","bold");pdf.setFontSize(11);pdf.text("DITAGIH KEPADA",L+4,89);pdf.setFont("helvetica","normal");pdf.setFontSize(10);
  const customerLines=[p.company,p.name,p.address,p.phone].filter(Boolean);pdf.text(customerLines.length?customerLines:["-"] ,L+4,95);
  const y=118;pdf.setFillColor(35,35,35);pdf.rect(L,y,W,11,"F");pdf.setTextColor(255,255,255);pdf.setFont("helvetica","bold");pdf.setFontSize(9);
  pdf.text("Keterangan",L+3,y+7);pdf.text("Vol",103,y+7,{align:"center"});pdf.text("Harga",148,y+7,{align:"right"});pdf.text("Jumlah",192,y+7,{align:"right"});
  pdf.setTextColor(0,0,0);pdf.setDrawColor(0);pdf.rect(L,y+11,W,22);pdf.line(96,y,96,y+33);pdf.line(115,y,115,y+33);pdf.line(150,y,150,y+33);
  pdf.setFont("helvetica","normal");pdf.setFontSize(9);
  const desc=[`Biaya Kost (${k.roomType||"Kamar Kost"})`,`${String(k.branch||"KOSTORY").toUpperCase()}${v.room?" "+v.room:""}`,`${dateLong(v.start)} s/d ${dateLong(v.checkout)}`];
  pdf.text(desc,L+3,y+17);pdf.text(String(v.volume),105,y+23,{align:"center"});pdf.text(money(v.price),147,y+23,{align:"right"});pdf.text(money(v.total),192,y+23,{align:"right"});
  pdf.setFontSize(10);pdf.text("Subtotal",145,177,{align:"right"});pdf.text(money(v.total),192,177,{align:"right"});pdf.setFont("helvetica","bold");pdf.setFontSize(12);pdf.text("Total Tagihan",145,190,{align:"right"});pdf.text(money(v.total),192,190,{align:"right"});
  pdf.setFont("helvetica","normal");pdf.setFontSize(9);pdf.setTextColor(90,90,90);pdf.text("Terima kasih telah memilih Kostory sebagai tempat tinggal Anda.",L,220);
  const blob=pdf.output("blob");const safe=(p.name||"penghuni").replace(/[^a-z0-9-_]/gi,"-");const filename=`Invoice-${invoiceNo}-${safe}.pdf`;
  pdf.save(filename);
  try{
    await updateDoc(doc(db,"bookings",booking.id),{invoice:{number:invoiceNo,invoiceDate:todayISO(v.invoiceDate),dueDate:todayISO(v.due),checkIn:todayISO(v.start),checkOut:todayISO(v.checkout),duration:v.unit,volume:v.volume,unitPrice:v.price,total:v.total,room:v.room,createdAt:serverTimestamp()},updatedAt:serverTimestamp()});
    $("error").textContent="Invoice PDF berhasil dibuat dan diunduh. Ringkasan invoice juga tersimpan pada data booking.";
  }catch(e){console.error(e);$("error").textContent="PDF berhasil diunduh, tetapi ringkasan invoice gagal disimpan ke Firestore.";}
}
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
