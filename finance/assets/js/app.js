import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {getFirestore,doc,getDoc,setDoc,collection,getDocs,query,orderBy,limit,where,runTransaction,serverTimestamp,addDoc,updateDoc} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {firebaseConfig} from "./firebase.js";
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n||0));
const stamp=v=>v?.toDate?v.toDate().toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}):"Waktu belum tersedia";
$("year").textContent=new Date().getFullYear();
const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});
let user=null,profile=null,accounts={},transactionRows=[],masterItems=[],masterSuppliers=[];
function msg(id,text,ok=false){$(id).textContent=text;$(id).classList.toggle("success",ok)}
function label(id){return id==="kas_besar"?"Kas Besar":"Kas Kecil"}
function loginView(message=""){$("loginView").classList.remove("hidden");$("appView").classList.add("hidden");$("roleBadge").classList.add("hidden");$("logoutButton").classList.add("hidden");$("loginMessage").textContent=message}
async function seedAccounts(){
 if(profile.role!=="admin")return;
 for(const a of [{id:"kas_besar",name:"Kas Besar",managedBy:"admin"},{id:"kas_kecil",name:"Kas Kecil",managedBy:"staff"}]){
  const r=doc(db,"accounts",a.id),s=await getDoc(r);
  if(!s.exists())await setDoc(r,{name:a.name,managedBy:a.managedBy,balance:0,openingBalance:0,openingBalanceSet:false,currency:"IDR",active:true,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
 }
}
async function loadAccounts(){
 accounts={};
 if(profile.role==="admin"){const s=await getDocs(collection(db,"accounts"));s.forEach(d=>accounts[d.id]=d.data())}
 else{const s=await getDoc(doc(db,"accounts","kas_kecil"));if(s.exists())accounts.kas_kecil=s.data()}
}
function renderAccounts(){
 const admin=profile.role==="admin",big=accounts.kas_besar,small=accounts.kas_kecil;
 $("accessibleCashValue").closest(".card")?.classList.toggle("hidden",!admin);
 $("bigCashValue").closest(".card")?.classList.toggle("hidden",!admin);
 $("smallCashValue").closest(".card")?.classList.remove("hidden");
 const cards=$("smallCashValue").closest(".cards");
 if(cards)cards.style.gridTemplateColumns=admin?"":"1fr";
 $("bigCashValue").textContent=admin&&big?money(big.balance):"Khusus Admin";
 $("bigCashNote").textContent=admin?"Saldo Kas Besar Pusat":"Tidak termasuk akses Staff";
 $("smallCashValue").textContent=small?money(small.balance):"Belum disiapkan";
 $("accessibleCashValue").textContent=admin?money(Number(big?.balance||0)+Number(small?.balance||0)):money(small?.balance||0);
 $("accessibleCashNote").textContent=admin?"Total saldo Kas Besar dan Kas Kecil":"Saldo Kas Kecil operasional bersama";
 const needs=admin&&[big,small].some(a=>a&&a.openingBalanceSet!==true);
 $("openingPanel").classList.toggle("hidden",!needs);$("transferPanel").classList.toggle("hidden",!admin);
}
async function loadTransfers(){
 const box=$("transferList");box.innerHTML='<p class="muted">Memuat riwayat…</p>';
 try{
  const q=profile.role==="admin"?query(collection(db,"transfers"),orderBy("createdAt","desc"),limit(30)):query(collection(db,"transfers"),where("toAccountId","==","kas_kecil"),limit(30));
  const s=await getDocs(q),rows=[];s.forEach(d=>rows.push(d.data()));rows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
  if(!rows.length){box.innerHTML='<p class="muted">Belum ada transfer kas.</p>';return}
  box.innerHTML="";
  rows.forEach(r=>{const el=document.createElement("div");el.className="transfer-row";const l=document.createElement("div"),t=document.createElement("strong"),d=document.createElement("small"),a=document.createElement("div");t.textContent=label(r.fromAccountId)+" → "+label(r.toAccountId);d.textContent=(r.note||"Tanpa keterangan")+" · "+stamp(r.createdAt)+(profile.role==="admin"&&r.createdByEmail?" · "+r.createdByEmail:"");l.append(t,d);a.className="amount";a.textContent=money(r.amount);el.append(l,a);box.append(el)});
 }catch(e){console.error(e);box.innerHTML='<p class="muted">Riwayat belum dapat dimuat. Periksa Firestore Rules.</p>'}
}

function totalFromFields(){
 const q=Number($("transactionQuantity").value||0),p=Number($("transactionUnitPrice").value||0);
 $("transactionAmount").value=Number.isFinite(q*p)?String(Math.round(q*p)):"";
}

function bindMasterSearch(inputId,selectId,items,optional=false){
 const input=$(inputId),select=$(selectId);if(!input||!select)return;
 input.addEventListener("input",()=>{
  const term=input.value.trim().toLowerCase();
  const found=items.filter(x=>x.active!==false&&(x.name||"").toLowerCase().includes(term));
  select.innerHTML=optional?'<option value="">Pilih supplier/penerima (opsional)</option>':'<option value="">Pilih barang/jasa</option>';
  found.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.name;select.append(o)});
  select.value="";
  if(found.length===1&&found[0].name.toLowerCase()===term)select.value=found[0].id;
 });
 select.addEventListener("change",()=>{const x=items.find(v=>v.id===select.value);if(x)input.value=x.name;});
}

function fillMasterChoices(){
 const item=$("transactionItem"),supplier=$("transactionSupplier");
 const oldItem=item.value,oldSupplier=supplier.value;
 item.innerHTML='<option value="">Pilih barang/jasa</option>';
 masterItems.filter(x=>x.active!==false).forEach(x=>{
  const o=document.createElement("option");o.value=x.id;o.textContent=x.name;item.append(o);
 });
 supplier.innerHTML='<option value="">Pilih supplier/penerima (opsional)</option>';
 masterSuppliers.filter(x=>x.active!==false).forEach(x=>{
  const o=document.createElement("option");o.value=x.id;o.textContent=x.name;supplier.append(o);
 });
 if(masterItems.some(x=>x.id===oldItem))item.value=oldItem;
 if(masterSuppliers.some(x=>x.id===oldSupplier))supplier.value=oldSupplier;
 const si=masterItems.find(x=>x.id===item.value),ss=masterSuppliers.find(x=>x.id===supplier.value);
 if($("transactionItemSearch"))$("transactionItemSearch").value=si?.name||"";
 if($("transactionSupplierSearch"))$("transactionSupplierSearch").value=ss?.name||"";
 bindMasterSearch("transactionItemSearch","transactionItem",masterItems,false);
 bindMasterSearch("transactionSupplierSearch","transactionSupplier",masterSuppliers,true);
}
async function loadMasterData(){
 const admin=profile?.role==="admin";
 $("masterPanel").classList.toggle("hidden",!admin);
 if(admin){
  $("itemMasterList").innerHTML='<p class="muted">Memuat master barang…</p>';
  $("supplierMasterList").innerHTML='<p class="muted">Memuat master supplier…</p>';
 }
 const [is,ss]=await Promise.all([
  getDocs(query(collection(db,"masterItems"),orderBy("name"))),
  getDocs(query(collection(db,"masterSuppliers"),orderBy("name")))
 ]);
 masterItems=[];is.forEach(d=>masterItems.push({id:d.id,...d.data()}));
 masterSuppliers=[];ss.forEach(d=>masterSuppliers.push({id:d.id,...d.data()}));
 fillMasterChoices();renderMasterLists();
}
function renderMasterLists(){
 const admin=profile.role==="admin";
 $("masterPanel").classList.toggle("hidden",!admin);
 const itemBox=$("itemMasterList"),supplierBox=$("supplierMasterList");
 if(!admin)return;
 itemBox.innerHTML="";supplierBox.innerHTML="";
 masterItems.forEach(x=>{
  const row=document.createElement("div");row.className="master-row";
  const info=document.createElement("div");info.innerHTML="";
  const b=document.createElement("strong");b.textContent=x.name;
  const sm=document.createElement("small");sm.textContent=(x.unit||"satuan belum diisi")+" · "+money(x.defaultPrice||0)+(x.active===false?" · Nonaktif":"");
  info.append(b,sm);
  const btn=document.createElement("button");btn.type="button";btn.textContent=x.active===false?"Aktifkan":"Edit / Nonaktif";
  btn.addEventListener("click",()=>editMasterItem(x));
  row.append(info,btn);itemBox.append(row);
 });
 masterSuppliers.forEach(x=>{
  const row=document.createElement("div");row.className="master-row";
  const info=document.createElement("div"),b=document.createElement("strong"),sm=document.createElement("small");
  b.textContent=x.name;sm.textContent=(x.contact||"Tanpa kontak")+(x.active===false?" · Nonaktif":"");info.append(b,sm);
  const btn=document.createElement("button");btn.type="button";btn.textContent=x.active===false?"Aktifkan":"Edit / Nonaktif";
  btn.addEventListener("click",()=>editMasterSupplier(x));
  row.append(info,btn);supplierBox.append(row);
 });
}
async function editMasterItem(x){
 const name=prompt("Nama barang/jasa:",x.name);if(name===null)return;
 const unit=prompt("Satuan default:",x.unit||"");if(unit===null)return;
 const price=prompt("Harga referensi (Rp):",String(x.defaultPrice||0));if(price===null)return;
 const active=confirm("Pilih OK untuk data aktif. Pilih Batal untuk menonaktifkan.");
 const n=Number(price);
 if(!name.trim()||!unit.trim()||!Number.isSafeInteger(n)||n<0)return alert("Nama, satuan, atau harga tidak valid.");
 try{await updateDoc(doc(db,"masterItems",x.id),{name:name.trim(),unit:unit.trim(),defaultPrice:n,active,updatedAt:serverTimestamp(),updatedBy:user.uid});await loadMasterData();}
 catch(e){console.error(e);alert("Gagal mengubah master barang. Periksa Rules.");}
}
async function editMasterSupplier(x){
 const name=prompt("Nama supplier/penerima:",x.name);if(name===null)return;
 const contact=prompt("Kontak:",x.contact||"");if(contact===null)return;
 const active=confirm("Pilih OK untuk data aktif. Pilih Batal untuk menonaktifkan.");
 if(!name.trim())return alert("Nama wajib diisi.");
 try{await updateDoc(doc(db,"masterSuppliers",x.id),{name:name.trim(),contact:contact.trim(),active,updatedAt:serverTimestamp(),updatedBy:user.uid});await loadMasterData();}
 catch(e){console.error(e);alert("Gagal mengubah master supplier. Periksa Rules.");}
}
async function addMasterItem(){
 const name=$("masterItemName").value.trim(),unit=$("masterItemUnit").value.trim(),price=Number($("masterItemPrice").value||0);
 if(!name||!unit||!Number.isSafeInteger(price)||price<0)return msg("itemMasterMessage","Isi nama, satuan, dan harga referensi yang valid.");
 try{await addDoc(collection(db,"masterItems"),{name,unit,defaultPrice:price,active:true,createdAt:serverTimestamp(),createdBy:user.uid,updatedAt:serverTimestamp()});$("masterItemName").value="";$("masterItemUnit").value="";$("masterItemPrice").value="";msg("itemMasterMessage","Barang/jasa berhasil ditambahkan.",true);await loadMasterData();}
 catch(e){console.error(e);msg("itemMasterMessage","Gagal menyimpan master barang. Periksa Rules.");}
}
async function addMasterSupplier(){
 const name=$("masterSupplierName").value.trim(),contact=$("masterSupplierContact").value.trim();
 if(!name)return msg("supplierMasterMessage","Nama supplier/penerima wajib diisi.");
 try{await addDoc(collection(db,"masterSuppliers"),{name,contact,active:true,createdAt:serverTimestamp(),createdBy:user.uid,updatedAt:serverTimestamp()});$("masterSupplierName").value="";$("masterSupplierContact").value="";msg("supplierMasterMessage","Supplier/penerima berhasil ditambahkan.",true);await loadMasterData();}
 catch(e){console.error(e);msg("supplierMasterMessage","Gagal menyimpan master supplier. Periksa Rules.");}
}


function openExistingPanelModal(sectionId,title){
 const section=$(sectionId);if(!section)return;
 const originalParent=section.parentNode,originalNext=section.nextSibling;
 const restore=()=>{if(originalParent)originalParent.insertBefore(section,originalNext);section.classList.add("hidden");overlay.remove();document.body.classList.remove("modal-open")};
 const overlay=document.createElement("div");overlay.className="modal-overlay";
 const dialog=document.createElement("div");dialog.className="modal-dialog";
 const head=document.createElement("div");head.className="modal-head";
 const h=document.createElement("h2");h.textContent=title;
 const close=document.createElement("button");close.type="button";close.className="quiet";close.textContent="Tutup";
 close.onclick=restore;
 head.append(h,close);dialog.append(head,section);overlay.append(dialog);
 overlay.onclick=e=>{if(e.target===overlay)restore()};
 document.body.append(overlay);section.classList.remove("hidden");document.body.classList.add("modal-open");
}

function configureTransactionForm(){
 const account=$("transactionAccount"),type=$("transactionType"),filter=$("transactionFilter");
 const staff=profile.role==="staff";
 if(staff){
  account.innerHTML='<option value="kas_kecil">Kas Kecil</option>';
  account.value="kas_kecil";account.disabled=true;
  type.innerHTML='<option value="expense">Pengeluaran</option>';
  type.value="expense";type.disabled=true;
  type.closest("label")?.classList.add("hidden");
  account.closest("label")?.classList.add("hidden");
  $("transactionCategory").innerHTML='<option value="Operasional">Operasional</option><option value="Perawatan dan perbaikan">Perawatan dan perbaikan</option><option value="Gaji dan honor">Gaji dan honor</option><option value="Utilitas">Listrik / Air / Internet</option><option value="Pembelian barang">Pembelian barang</option><option value="Lain-lain">Lain-lain</option>';
  filter.innerHTML='<option value="all">Semua transaksi</option><option value="expense">Pengeluaran</option>';
  filter.value="all";
  $("permissionText").textContent="Staff Pusat: akses saldo Kas Kecil, melihat riwayat transfer masuk ke Kas Kecil, serta mencatat pengeluaran Kas Kecil. Tidak memiliki akses pemasukan atau transfer kas.";
  $("statusNotice").textContent="BUILD 03 · Kas Kecil dan pencatatan pengeluaran Staff";
  $("transferList").closest(".panel")?.querySelector("h2")?.replaceChildren(document.createTextNode("Riwayat Transfer Kas"));
  $("transactionPanel").querySelector("h2").textContent="Catat Pengeluaran";
  $("transactionPanel").querySelector(".muted").textContent="Catat pengeluaran operasional Kas Kecil. Saldo akan diperbarui otomatis.";
 }else{
  account.disabled=false;account.innerHTML='<option value="kas_besar">Kas Besar</option><option value="kas_kecil">Kas Kecil</option>';
  type.disabled=false;type.closest("label")?.classList.remove("hidden");
  account.closest("label")?.classList.remove("hidden");
  type.innerHTML='<option value="income">Pemasukan</option><option value="expense">Pengeluaran</option>';
  $("transactionCategory").innerHTML='<option value="Pendapatan sewa">Pendapatan sewa</option><option value="Pendapatan lain">Pendapatan lain</option><option value="Operasional">Operasional</option><option value="Perawatan dan perbaikan">Perawatan dan perbaikan</option><option value="Gaji dan honor">Gaji dan honor</option><option value="Utilitas">Listrik / Air / Internet</option><option value="Pembelian barang">Pembelian barang</option><option value="Lain-lain">Lain-lain</option>';
  filter.innerHTML='<option value="all">Semua transaksi</option><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option>';
  $("permissionText").textContent="Admin Pusat: akses Kas Besar dan Kas Kecil, saldo awal, transfer antarkas, serta seluruh transaksi.";
  $("statusNotice").textContent="BUILD 03 · Transaksi Pemasukan dan Pengeluaran Kostory Pusat";
  $("transferList").closest(".panel")?.querySelector("h2")?.replaceChildren(document.createTextNode("Riwayat Transfer"));
  $("transactionPanel").querySelector("h2").textContent="Catat Transaksi";
  $("transactionPanel").querySelector(".muted").textContent="Setiap pemasukan dan pengeluaran langsung memperbarui saldo kas dan tersimpan dalam riwayat.";
 }
 $("openTransferModal")?.classList.toggle("hidden",profile.role!=="admin");
 $("openMasterModal")?.classList.toggle("hidden",profile.role!=="admin");
 $("transferPanel").classList.add("hidden");$("masterPanel").classList.add("hidden");
 const today=new Date();$("transactionDate").value=[today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
}
function canManageTransaction(r){
 return profile?.role==="admin" || (profile?.role==="staff" && r.accountId==="kas_kecil" && r.createdBy===user?.uid);
}

function initReportYears(){
 const sel=$("reportYear");if(!sel||sel.dataset.ready)return;
 const y=new Date().getFullYear();
 for(let n=y;n>=y-10;n--){const o=document.createElement("option");o.value=String(n);o.textContent=String(n);sel.append(o)}
 sel.value=String(y);sel.dataset.ready="1";
}
function reportRows(){
 const preset=$("periodPreset")?.value||"month",now=new Date();
 let start=new Date(now.getFullYear(),now.getMonth(),1),end=new Date(now.getFullYear(),now.getMonth()+1,1);
 if(preset==="previous"){start.setMonth(start.getMonth()-1);end=new Date(now.getFullYear(),now.getMonth(),1)}
 if(preset==="3months")start.setMonth(start.getMonth()-2);
 if(preset==="6months")start.setMonth(start.getMonth()-5);
 if(preset==="year"){start.setFullYear(start.getFullYear()-1);const y=$("reportYear")?.value;if(y){start=new Date(Number(y),0,1);end=new Date(Number(y)+1,0,1)}}
 if(preset==="all"){start=new Date(2000,0,1);end=new Date(2100,0,1)}
 if(preset==="custom"){const a=$("dateFrom")?.value,b=$("dateTo")?.value;if(a)start=new Date(a+"T00:00:00");if(b)end=new Date(b+"T23:59:59");else end=new Date(2100,0,1)}
 return transactionRows.filter(r=>{
  if(r.voided)return false;
  if(profile.role==="staff"&&(r.type!=="expense"||r.accountId!=="kas_kecil"||r.createdBy!==user.uid))return false;
  const d=r.transactionDate?new Date(r.transactionDate+"T12:00:00"):r.createdAt?.toDate?.();
  return d&&d>=start&&d<end;
 });
}
function renderReportSummary(rows){
 const inc=rows.filter(r=>r.type==="income").reduce((s,r)=>s+Number(r.amount||0),0);
 const exp=rows.filter(r=>r.type==="expense").reduce((s,r)=>s+Number(r.amount||0),0);
 $("periodIncome").textContent=money(inc);$("periodExpense").textContent=money(exp);
 $("periodProfit").textContent=money(inc-exp);$("periodCount").textContent=rows.length+" transaksi";
}
function exportExcel(){
 const rows=reportRows().filter(r=>$("transactionFilter").value==="all"||r.type===$("transactionFilter").value);
 const cols=["Tanggal","Jenis","Akun","Kategori","Barang/Jasa","Supplier/Penerima","Volume","Satuan","Harga Satuan","Nominal","Keterangan"];
 const esc=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
 const csv="\\ufeff"+[cols,...rows.map(r=>[r.transactionDate,r.type,label(r.accountId),r.category,r.itemName,r.supplierName,r.quantity,r.unit,r.unitPrice,r.amount,r.note])].map(a=>a.map(esc).join(";")).join("\\r\\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="Kostory-Finance-Laporan.csv";a.click();URL.revokeObjectURL(url);
}
function exportPDF(){
 const rows=reportRows().filter(r=>$("transactionFilter").value==="all"||r.type===$("transactionFilter").value),w=window.open("","_blank");
 if(!w){alert("Izinkan pop-up browser untuk membuat PDF.");return}
 const body=rows.map(r=>`<tr><td>${r.transactionDate||""}</td><td>${r.type==="income"?"Pemasukan":"Pengeluaran"}</td><td>${r.category||""}</td><td>${r.itemName||""}</td><td>${r.note||""}</td><td>${money(r.amount)}</td></tr>`).join("");
 w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Laporan Kostory</title><style>body{font:12px Arial;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:7px;text-align:left}th{background:#eee}</style></head><body><h2>Laporan Kostory Finance</h2><p>${rows.length} transaksi</p><table><tr><th>Tanggal</th><th>Jenis</th><th>Kategori</th><th>Barang/Jasa</th><th>Keterangan</th><th>Nominal</th></tr>${body}</table><script>onload=()=>print()<\\/script></body></html>`);w.document.close();
}
function renderTransactions(){
 initReportYears();
 const report=reportRows();renderReportSummary(report);

 const box=$("transactionList"),filter=$("transactionFilter").value;
 const rows=report.filter(r=>!r.voided&&(profile.role!=="staff"||r.type==="expense")&&(filter==="all"||r.type===filter));
 if(!rows.length){box.innerHTML='<p class="muted">Belum ada transaksi pada filter ini.</p>';return;}
 box.innerHTML="";
 rows.forEach(r=>{
  const el=document.createElement("div");el.className="transfer-row";
  const left=document.createElement("div"),title=document.createElement("strong"),detail=document.createElement("small"),right=document.createElement("div");
  title.textContent=(r.type==="income"?"Pemasukan · ":"Pengeluaran · ")+(r.category||"Lain-lain")+" · "+label(r.accountId);
  detail.textContent=(r.itemName? r.itemName+" · "+(r.quantity??1)+" "+(r.unit||"")+" × "+money(r.unitPrice||0)+" · ":"")+(r.supplierName?r.supplierName+" · ":"")+(r.note||"")+(r.party?" · "+r.party:"")+" · "+(r.transactionDate||stamp(r.createdAt))+(profile.role==="admin"&&r.createdByEmail?" · "+r.createdByEmail:"");
  left.append(title,detail);
  right.style.display="flex";right.style.flexDirection="column";right.style.alignItems="flex-end";right.style.gap="8px";
  const amount=document.createElement("strong");amount.className="amount";amount.textContent=(r.type==="income"?"+ ":"− ")+money(r.amount);right.append(amount);
  if(canManageTransaction(r)){
   const actions=document.createElement("div");actions.style.display="flex";actions.style.gap="8px";
   const edit=document.createElement("button");edit.type="button";edit.textContent="Edit";edit.className="secondary-button";edit.style.padding="7px 12px";
   edit.addEventListener("click",()=>openTransactionEditor(r));
   const remove=document.createElement("button");remove.type="button";remove.textContent="Hapus";remove.className="secondary-button";remove.style.padding="7px 12px";remove.style.color="#a33";
   remove.addEventListener("click",()=>voidTransaction(r));
   actions.append(edit,remove);right.append(actions);
  }
  el.append(left,right);box.append(el);
 });
}
function openTransactionEditor(r){
 const overlay=document.createElement("div");
 overlay.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,.48);z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;";
 const panel=document.createElement("div");
 panel.style.cssText="background:#fff;color:#17251f;width:min(560px,100%);max-height:90vh;overflow:auto;border-radius:16px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.25);";
 const heading=document.createElement("h2");heading.textContent="Edit Transaksi";heading.style.marginTop="0";
 const info=document.createElement("p");info.className="muted";info.textContent=(r.type==="income"?"Pemasukan":"Pengeluaran")+" · "+label(r.accountId)+" (jenis dan akun tidak dapat diubah)";
 const form=document.createElement("form");form.style.cssText="display:grid;gap:12px;";
 function field(labelText,type,value){
  const wrap=document.createElement("label");wrap.style.cssText="display:grid;gap:6px;font-weight:600;";
  const caption=document.createElement("span");caption.textContent=labelText;
  const input=document.createElement("input");input.type=type;input.value=value??"";
  input.required=true;input.style.cssText="width:100%;box-sizing:border-box;padding:12px;border:1px solid #d8dedb;border-radius:10px;font:inherit;";
  wrap.append(caption,input);form.append(wrap);return input;
 }
 function selectField(labelText,choices,value,placeholder){
  const wrap=document.createElement("label");wrap.style.cssText="display:grid;gap:6px;font-weight:600;";
  const caption=document.createElement("span");caption.textContent=labelText;
  const select=document.createElement("select");
  select.style.cssText="width:100%;box-sizing:border-box;padding:12px;border:1px solid #d8dedb;border-radius:10px;font:inherit;background:#fff;";
  const first=document.createElement("option");first.value="";first.textContent=placeholder||"Pilih…";select.append(first);
  choices.forEach(x=>{const o=document.createElement("option");o.value=x.value;o.textContent=x.label;select.append(o);});
  if(value&&!choices.some(x=>x.value===value)){
   const o=document.createElement("option");o.value=value;o.textContent=value+" (data lama)";select.append(o);
  }
  select.value=value||"";select.required=true;wrap.append(caption,select);form.append(wrap);return select;
 }
 const categoryOptions=["Pendapatan sewa","Pendapatan lain","Operasional","Perawatan dan perbaikan","Gaji dan honor","Utilitas","Pembelian barang","Lain-lain"].map(x=>({value:x,label:x==="Utilitas"?"Listrik / Air / Internet":x}));
 const category=selectField("Kategori",categoryOptions,r.category||"","Pilih kategori");
 const itemChoices=masterItems.filter(x=>x.active!==false).map(x=>({value:x.id,label:x.name}));
 const supplierChoices=masterSuppliers.filter(x=>x.active!==false).map(x=>({value:x.id,label:x.name}));
 const matchedItem=masterItems.find(x=>x.id===r.itemId)||masterItems.find(x=>(x.name||"").trim().toLowerCase()===(r.itemName||"").trim().toLowerCase());
 const matchedSupplier=masterSuppliers.find(x=>x.id===r.supplierId)||masterSuppliers.find(x=>(x.name||"").trim().toLowerCase()===(r.supplierName||r.party||"").trim().toLowerCase());
 const hasItemDetails=!!(r.itemId||r.itemName||r.quantity!==undefined||r.unit||r.unitPrice!==undefined);
 let itemSelect=null,supplierSelect=null,quantity=null,unit=null,unitPrice=null,amount;
 if(hasItemDetails){
  const editItemChoices=[...itemChoices];
  if(matchedItem&&!editItemChoices.some(x=>x.value===matchedItem.id))editItemChoices.push({value:matchedItem.id,label:matchedItem.name});
  const itemSearch=field("Cari barang/jasa","search",matchedItem?.name||r.itemName||"");
  itemSelect=selectField("Barang/jasa (hasil pilihan)",editItemChoices,matchedItem?.id||"","Pilih barang/jasa");
  itemSearch.setAttribute("list","editItemOptions");
  const itemList=document.createElement("datalist");itemList.id="editItemOptions";
  masterItems.filter(x=>x.active!==false).forEach(x=>{const o=document.createElement("option");o.value=x.name;itemList.append(o)});form.append(itemList);
  itemSearch.addEventListener("input",()=>{const x=masterItems.find(v=>v.active!==false&&v.name.toLowerCase()===itemSearch.value.trim().toLowerCase());itemSelect.value=x?.id||"";});
  itemSelect.addEventListener("change",()=>{const x=masterItems.find(v=>v.id===itemSelect.value);if(x)itemSearch.value=x.name;});
  const editSupplierChoices=[...supplierChoices];
  if(matchedSupplier&&!editSupplierChoices.some(x=>x.value===matchedSupplier.id))editSupplierChoices.push({value:matchedSupplier.id,label:matchedSupplier.name});
  const supplierSearch=field("Cari supplier/penerima","search",matchedSupplier?.name||r.supplierName||r.party||"");
  supplierSelect=selectField("Supplier/penerima (hasil pilihan)",editSupplierChoices,matchedSupplier?.id||"","Pilih supplier/penerima (opsional)");
  supplierSelect.required=false;
  supplierSearch.setAttribute("list","editSupplierOptions");
  const supplierList=document.createElement("datalist");supplierList.id="editSupplierOptions";
  masterSuppliers.filter(x=>x.active!==false).forEach(x=>{const o=document.createElement("option");o.value=x.name;supplierList.append(o)});form.append(supplierList);
  supplierSearch.addEventListener("input",()=>{const x=masterSuppliers.find(v=>v.active!==false&&v.name.toLowerCase()===supplierSearch.value.trim().toLowerCase());supplierSelect.value=x?.id||"";});
  supplierSelect.addEventListener("change",()=>{const x=masterSuppliers.find(v=>v.id===supplierSelect.value);if(x)supplierSearch.value=x.name;});
  quantity=field("Volume","number",String(r.quantity??1));quantity.min="0.001";quantity.step="0.001";
  unit=field("Satuan","text",r.unit||"");
  unitPrice=field("Harga satuan aktual (Rp)","number",String(r.unitPrice??0));unitPrice.min="0";unitPrice.step="1";
  amount=field("Total transaksi (Rp)","number",String(r.amount||""));amount.readOnly=true;
  itemSelect.addEventListener("change",()=>{
   const selected=masterItems.find(x=>x.id===itemSelect.value);
   if(selected){unit.value=selected.unit||unit.value;unitPrice.value=String(selected.defaultPrice??0);recalc();}
  });
  const recalc=()=>{const q=Number(quantity.value||0),u=Number(unitPrice.value||0);amount.value=Number.isFinite(q*u)?String(Math.round(q*u)):"";};
  quantity.addEventListener("input",recalc);unitPrice.addEventListener("input",recalc);
 }else{
  amount=field("Nominal (Rp)","number",String(r.amount||""));amount.min="1";amount.step="1";
 }
 const date=field("Tanggal transaksi","date",r.transactionDate||"");
 const note=field("Keterangan","text",r.note||"");
 const buttons=document.createElement("div");buttons.style.cssText="display:flex;gap:10px;justify-content:flex-end;margin-top:8px;";
 const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Batal";cancel.className="secondary-button";
 const save=document.createElement("button");save.type="submit";save.textContent="Simpan perubahan";save.className="primary-button";
 cancel.addEventListener("click",()=>overlay.remove());
 buttons.append(cancel,save);form.append(buttons);panel.append(heading,info,form);overlay.append(panel);document.body.append(overlay);
 overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove()});
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  const next={category:category.value,party:r.party||"",amount:Number(amount.value),transactionDate:date.value,note:note.value.trim()};
  if(hasItemDetails){
   const selectedItem=masterItems.find(x=>x.id===itemSelect.value);
   const selectedSupplier=masterSuppliers.find(x=>x.id===supplierSelect.value);
   if(!selectedItem){alert("Pilih barang/jasa dari master data.");return;}
   next.itemId=selectedItem.id;next.itemName=selectedItem.name;
   next.supplierId=selectedSupplier?.id||"";next.supplierName=selectedSupplier?.name||"";
   next.party=selectedSupplier?.name||"";
   next.quantity=Number(quantity.value);next.unit=unit.value.trim();next.unitPrice=Number(unitPrice.value);
  }
  if(!next.category||!next.transactionDate||!next.note||!Number.isSafeInteger(next.amount)||next.amount<=0||
     (hasItemDetails&&(!Number.isFinite(next.quantity)||next.quantity<=0||!next.unit||!Number.isSafeInteger(next.unitPrice)||next.unitPrice<0||Math.round(next.quantity*next.unitPrice)!==next.amount))){
   alert("Lengkapi data transaksi. Volume × harga satuan harus sama dengan total transaksi.");return;
  }
  save.disabled=true;save.textContent="Menyimpan…";
  try{
   const transactionRef=doc(db,"transactions",r.id),accountRef=doc(db,"accounts",r.accountId),auditRef=doc(collection(db,"auditLogs"));
   await runTransaction(db,async tx=>{
    const [ts,as]=await Promise.all([tx.get(transactionRef),tx.get(accountRef)]);
    if(!ts.exists()||ts.data().voided===true)throw Error("Transaksi sudah tidak aktif atau tidak ditemukan.");
    const old=ts.data();
    if(profile.role==="staff"&&(old.createdBy!==user.uid||old.accountId!=="kas_kecil"))throw Error("Staff hanya dapat mengedit transaksi Kas Kecil miliknya.");
    if(!as.exists())throw Error("Akun kas tidak ditemukan.");
    const oldEffect=old.type==="income"?Number(old.amount):-Number(old.amount);
    const newEffect=old.type==="income"?next.amount:-next.amount;
    const newBalance=Number(as.data().balance||0)-oldEffect+newEffect;
    tx.update(accountRef,{balance:newBalance,updatedAt:serverTimestamp(),lastTransactionId:transactionRef.id});
    tx.update(transactionRef,{...next,updatedAt:serverTimestamp(),updatedBy:user.uid,updatedByEmail:user.email||""});
    tx.set(auditRef,{action:"transaction_edit",targetId:r.id,accountId:r.accountId,before:{category:old.category||"",party:old.party||"",amount:old.amount,quantity:old.quantity??null,unit:old.unit||"",unitPrice:old.unitPrice??null,transactionDate:old.transactionDate||"",note:old.note||""},after:next,actorUid:user.uid,actorEmail:user.email||"",createdAt:serverTimestamp()});
   });
   overlay.remove();msg("transactionMessage","Transaksi berhasil diperbarui dan saldo dikoreksi.",true);
   await loadAccounts();renderAccounts();await loadTransactions();
  }catch(err){console.error(err);alert(err.message||"Gagal mengubah transaksi.");save.disabled=false;save.textContent="Simpan perubahan";}
 });
}
async function voidTransaction(r){
 if(!canManageTransaction(r))return alert("Anda tidak memiliki izin menghapus transaksi ini.");
 if(!confirm("Hapus transaksi ini? Saldo kas akan dikoreksi dan transaksi tetap tersimpan dalam audit sebagai data pembukuan."))return;
 try{
  const transactionRef=doc(db,"transactions",r.id),accountRef=doc(db,"accounts",r.accountId),auditRef=doc(collection(db,"auditLogs"));
  await runTransaction(db,async tx=>{
   const [ts,as]=await Promise.all([tx.get(transactionRef),tx.get(accountRef)]);
   if(!ts.exists()||ts.data().voided===true)throw Error("Transaksi sudah dihapus atau tidak ditemukan.");
   const old=ts.data();
   if(profile.role==="staff"&&(old.createdBy!==user.uid||old.accountId!=="kas_kecil"))throw Error("Staff hanya dapat menghapus transaksi Kas Kecil miliknya.");
   if(!as.exists())throw Error("Akun kas tidak ditemukan.");
   const effect=old.type==="income"?Number(old.amount):-Number(old.amount);
   const newBalance=Number(as.data().balance||0)-effect;
   tx.update(accountRef,{balance:newBalance,updatedAt:serverTimestamp(),lastTransactionId:transactionRef.id});
   tx.update(transactionRef,{voided:true,voidedAt:serverTimestamp(),voidedBy:user.uid,voidedByEmail:user.email||"",updatedAt:serverTimestamp()});
   tx.set(auditRef,{action:"transaction_void",targetId:r.id,accountId:r.accountId,before:{type:old.type,category:old.category||"",amount:old.amount,transactionDate:old.transactionDate||"",note:old.note||""},actorUid:user.uid,actorEmail:user.email||"",createdAt:serverTimestamp()});
  });
  msg("transactionMessage","Transaksi dihapus dari riwayat aktif dan saldo dikoreksi.",true);
  await loadAccounts();renderAccounts();await loadTransactions();
 }catch(err){console.error(err);alert(err.message||"Gagal menghapus transaksi.");}
}
async function loadTransactions(){
 const box=$("transactionList");box.innerHTML='<p class="muted">Memuat transaksi…</p>';
 try{
  const q=profile.role==="admin"?query(collection(db,"transactions"),orderBy("createdAt","desc")):query(collection(db,"transactions"),where("accountId","==","kas_kecil"),where("createdBy","==",user.uid),limit(100));
  const snap=await getDocs(q);transactionRows=[];snap.forEach(d=>transactionRows.push({id:d.id,...d.data()}));
  transactionRows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));renderTransactions();
 }catch(e){console.error(e);box.innerHTML='<p class="muted">Riwayat transaksi gagal dimuat. Periksa Firestore Rules dan indeks.</p>';}
}
async function render(){
 $("loginView").classList.add("hidden");$("appView").classList.remove("hidden");$("roleBadge").classList.remove("hidden");$("logoutButton").classList.remove("hidden");
 $("roleBadge").textContent=profile.role.toUpperCase();const name=profile.displayName||user.displayName||"Pengguna";
 $("userGreeting").textContent="Halo, "+name;$("profileName").textContent=name;$("profileEmail").textContent=user.email||profile.email||"";
 $("permissionText").textContent=profile.role==="admin"?"Admin Pusat: akses Kas Besar dan Kas Kecil, saldo awal, dan transfer antarkas.":"Staff Pusat: akses saldo Kas Kecil dan transfer masuk. Kas Besar hanya dapat dilihat Admin.";
 try{
  configureTransactionForm();
  await seedAccounts();
  await loadAccounts();renderAccounts();
  await loadTransfers();
  if(profile.role==="admin")$("masterPanel").classList.remove("hidden");
  try{await loadMasterData();}
  catch(e){
   console.error("Master data gagal dimuat:",e);
   $("masterPanel").classList.toggle("hidden",profile.role!=="admin");
   $("itemMasterList").innerHTML='<p class="muted">Data master belum dapat dibaca. Periksa izin Firestore Rules untuk masterItems.</p>';
   $("supplierMasterList").innerHTML='<p class="muted">Data supplier belum dapat dibaca. Periksa izin Firestore Rules untuk masterSuppliers.</p>';
   msg("masterDataMessage","Panel master sudah aktif, tetapi pembacaan data ditolak/gagal. Rules belum diperbarui atau perlu diperiksa.");
  }
  await loadTransactions();
 }catch(e){console.error(e);$("statusNotice").textContent="Gagal memuat data kas. Periksa Firestore Rules."}
}
async function verify(u){
 const s=await getDoc(doc(db,"users",u.uid));if(!s.exists())throw Error("Akun Google belum didaftarkan Admin.");
 const p=s.data(),ok=["admin","staff"].includes(p.role)&&(p.email||"").toLowerCase()===(u.email||"").toLowerCase();
 if(p.active!==true||!ok)throw Error("Akses ditolak. Hubungi Admin Kostory Finance.");
 user=u;profile=p;await render();
}
$("loginButton").addEventListener("click",async()=>{ $("loginButton").disabled=true;try{await signInWithPopup(auth,provider)}catch(e){console.error(e);$("loginMessage").textContent=e.message||"Login gagal"}finally{$("loginButton").disabled=false}});
$("logoutButton").addEventListener("click",()=>signOut(auth));
$("refreshButton").addEventListener("click",async()=>{await loadAccounts();renderAccounts();await loadTransfers();});
$("openingForm").addEventListener("submit",async e=>{
 e.preventDefault();if(profile?.role!=="admin")return;
 const b=Number($("openingBig").value),k=Number($("openingSmall").value);
 if(!Number.isSafeInteger(b)||b<0||!Number.isSafeInteger(k)||k<0)return msg("openingMessage","Masukkan nominal rupiah bulat dan tidak negatif.");
 msg("openingMessage","Menyimpan saldo awal…");
 try{await runTransaction(db,async tx=>{const br=doc(db,"accounts","kas_besar"),kr=doc(db,"accounts","kas_kecil"),[bs,ks]=await Promise.all([tx.get(br),tx.get(kr)]);if(!bs.exists()||!ks.exists())throw Error("Akun kas belum tersedia.");if(bs.data().openingBalanceSet===true||ks.data().openingBalanceSet===true)throw Error("Saldo awal sudah pernah ditetapkan.");tx.update(br,{balance:b,openingBalance:b,openingBalanceSet:true,updatedAt:serverTimestamp()});tx.update(kr,{balance:k,openingBalance:k,openingBalanceSet:true,updatedAt:serverTimestamp()})});msg("openingMessage","Saldo awal berhasil disimpan.",true);await loadAccounts();renderAccounts()}catch(err){console.error(err);msg("openingMessage",err.message||"Gagal menyimpan saldo awal.")}
});
$("fromAccount").addEventListener("change",()=>{$("toAccount").value=$("fromAccount").value==="kas_besar"?"kas_kecil":"kas_besar"});
$("toAccount").addEventListener("change",()=>{if($("toAccount").value===$("fromAccount").value)$("toAccount").value=$("fromAccount").value==="kas_besar"?"kas_kecil":"kas_besar"});
$("transferForm").addEventListener("submit",async e=>{
 e.preventDefault();if(profile?.role!=="admin")return;
 const from=$("fromAccount").value,to=$("toAccount").value,amount=Number($("transferAmount").value),note=$("transferNote").value.trim();
 if(from===to)return msg("transferMessage","Kas asal dan tujuan harus berbeda.");
 if(!Number.isSafeInteger(amount)||amount<=0)return msg("transferMessage","Nominal harus angka rupiah bulat lebih dari nol.");
 if(!note)return msg("transferMessage","Keterangan wajib diisi.");
 $("transferButton").disabled=true;msg("transferMessage","Memproses transfer…");
 try{await runTransaction(db,async tx=>{const fr=doc(db,"accounts",from),tr=doc(db,"accounts",to),[fs,ts]=await Promise.all([tx.get(fr),tx.get(tr)]);if(!fs.exists()||!ts.exists())throw Error("Akun kas tidak ditemukan.");const fb=Number(fs.data().balance||0),tb=Number(ts.data().balance||0);if(fb<amount)throw Error("Saldo kas asal tidak mencukupi.");tx.update(fr,{balance:fb-amount,updatedAt:serverTimestamp()});tx.update(tr,{balance:tb+amount,updatedAt:serverTimestamp()});tx.set(doc(collection(db,"transfers")),{fromAccountId:from,toAccountId:to,amount,note,createdBy:user.uid,createdByEmail:user.email||"",createdAt:serverTimestamp()})});$("transferForm").reset();$("fromAccount").value="kas_besar";$("toAccount").value="kas_kecil";msg("transferMessage","Transfer berhasil dicatat.",true);await loadAccounts();renderAccounts();await loadTransfers()}catch(err){console.error(err);msg("transferMessage",err.message||"Transfer gagal")}finally{$("transferButton").disabled=false}
});
onAuthStateChanged(auth,async u=>{if(!u){user=null;profile=null;return loginView()}try{await verify(u)}catch(e){console.error(e);await signOut(auth);loginView(e.message)}});
if("serviceWorker"in navigator&&location.protocol.startsWith("http"))addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(console.warn));

$("transactionFilter").addEventListener("change",renderTransactions);
["periodPreset","dateFrom","dateTo","reportYear"].forEach(id=>$(id)?.addEventListener("change",renderTransactions));
$("exportExcelButton")?.addEventListener("click",exportExcel);
$("exportPdfButton")?.addEventListener("click",exportPDF);
$("refreshTransactionsButton").addEventListener("click",loadTransactions);
$("transactionForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!profile||!user)return;
 const type=profile.role==="staff"?"expense":$("transactionType").value,accountId=profile.role==="staff"?"kas_kecil":$("transactionAccount").value;
 const category=$("transactionCategory").value,party=$("transactionParty").value.trim(),amount=Number($("transactionAmount").value),transactionDate=$("transactionDate").value,note=$("transactionNote").value.trim();
  const item=masterItems.find(x=>x.id===$("transactionItem").value),supplier=masterSuppliers.find(x=>x.id===$("transactionSupplier").value);
  const quantity=Number($("transactionQuantity").value),unit=$("transactionUnit").value.trim(),unitPrice=Number($("transactionUnitPrice").value);
  if(!item)return msg("transactionMessage","Pilih barang/jasa dari master data.");
  if(!Number.isFinite(quantity)||quantity<=0||!unit||!Number.isSafeInteger(unitPrice)||unitPrice<0||Math.round(quantity*unitPrice)!==amount)return msg("transactionMessage","Volume, satuan, atau harga aktual tidak valid.");
 if(!["income","expense"].includes(type))return msg("transactionMessage","Jenis transaksi tidak valid.");
 if(!Number.isSafeInteger(amount)||amount<=0)return msg("transactionMessage","Nominal harus angka rupiah bulat lebih dari nol.");
 if(!transactionDate||!note)return msg("transactionMessage","Tanggal dan keterangan wajib diisi.");
 if(profile.role==="staff"&&accountId!=="kas_kecil")return msg("transactionMessage","Staff hanya dapat mencatat Kas Kecil.");
 const btn=$("transactionButton");btn.disabled=true;msg("transactionMessage","Menyimpan transaksi…");
 try{
  const accountRef=doc(db,"accounts",accountId),transactionRef=doc(collection(db,"transactions")),auditRef=doc(collection(db,"auditLogs"));
  await runTransaction(db,async tx=>{
   const snap=await tx.get(accountRef);if(!snap.exists())throw Error("Akun kas tidak ditemukan.");
   const current=Number(snap.data().balance||0),next=type==="income"?current+amount:current-amount;
   tx.update(accountRef,{balance:next,updatedAt:serverTimestamp(),lastTransactionId:transactionRef.id});
   tx.set(transactionRef,{type,accountId,category,party,amount,transactionDate,note,itemId:item.id,itemName:item.name,supplierId:supplier?.id||"",supplierName:supplier?.name||"",quantity,unit,unitPrice,createdBy:user.uid,createdByEmail:user.email||"",createdAt:serverTimestamp()});
   tx.set(auditRef,{action:type==="income"?"transaction_income":"transaction_expense",targetId:transactionRef.id,accountId,amount,actorUid:user.uid,actorEmail:user.email||"",createdAt:serverTimestamp()});
  });
  $("transactionForm").reset();configureTransactionForm();$("transactionQuantity").value="1";$("transactionAmount").value="";fillMasterChoices();msg("transactionMessage","Transaksi berhasil dicatat dan saldo kas diperbarui.",true);
  await loadAccounts();renderAccounts();await loadTransactions();
 }catch(err){console.error(err);msg("transactionMessage",err.message||"Transaksi gagal disimpan.");}
 finally{btn.disabled=false;}
});


$("transactionItem").addEventListener("change",()=>{
 const x=masterItems.find(v=>v.id===$("transactionItem").value);if(!x)return;
 $("transactionUnit").value=x.unit||"";$("transactionUnitPrice").value=String(x.defaultPrice||0);totalFromFields();
});
$("transactionQuantity").addEventListener("input",totalFromFields);
$("transactionUnitPrice").addEventListener("input",totalFromFields);
$("saveItemButton").addEventListener("click",addMasterItem);
$("saveSupplierButton").addEventListener("click",addMasterSupplier);
$("openTransferModal")?.addEventListener("click",()=>openExistingPanelModal("transferPanel","Transfer Antar Kas"));
$("openMasterModal")?.addEventListener("click",()=>openExistingPanelModal("masterPanel","Master Barang/Jasa & Supplier"));
