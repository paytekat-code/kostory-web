import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {getFirestore,doc,getDoc,setDoc,collection,getDocs,query,orderBy,limit,where,runTransaction,serverTimestamp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {firebaseConfig} from "./firebase.js";
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n||0));
const stamp=v=>v?.toDate?v.toDate().toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}):"Waktu belum tersedia";
$("year").textContent=new Date().getFullYear();
const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});
let user=null,profile=null,accounts={},transactionRows=[];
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
 const today=new Date();$("transactionDate").value=[today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
}
function canManageTransaction(r){
 return profile?.role==="admin" || (profile?.role==="staff" && r.accountId==="kas_kecil" && r.createdBy===user?.uid);
}
function renderTransactions(){
 const box=$("transactionList"),filter=$("transactionFilter").value;
 const rows=transactionRows.filter(r=>!r.voided&&(profile.role!=="staff"||r.type==="expense")&&(filter==="all"||r.type===filter));
 if(!rows.length){box.innerHTML='<p class="muted">Belum ada transaksi pada filter ini.</p>';return;}
 box.innerHTML="";
 rows.forEach(r=>{
  const el=document.createElement("div");el.className="transfer-row";
  const left=document.createElement("div"),title=document.createElement("strong"),detail=document.createElement("small"),right=document.createElement("div");
  title.textContent=(r.type==="income"?"Pemasukan · ":"Pengeluaran · ")+(r.category||"Lain-lain")+" · "+label(r.accountId);
  detail.textContent=(r.note||"")+(r.party?" · "+r.party:"")+" · "+(r.transactionDate||stamp(r.createdAt))+(profile.role==="admin"&&r.createdByEmail?" · "+r.createdByEmail:"");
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
 const category=field("Kategori","text",r.category||"");
 const party=field("Nama pihak terkait","text",r.party||"");
 const amount=field("Nominal (Rp)","number",String(r.amount||""));amount.min="1";amount.step="1";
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
  const next={category:category.value.trim(),party:party.value.trim(),amount:Number(amount.value),transactionDate:date.value,note:note.value.trim()};
  if(!next.category||!next.transactionDate||!next.note||!Number.isSafeInteger(next.amount)||next.amount<=0){alert("Lengkapi kategori, tanggal, keterangan, dan nominal rupiah bulat yang valid.");return;}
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
    if(newBalance<0)throw Error("Saldo kas tidak mencukupi setelah perubahan.");
    tx.update(accountRef,{balance:newBalance,updatedAt:serverTimestamp(),lastTransactionId:transactionRef.id});
    tx.update(transactionRef,{...next,updatedAt:serverTimestamp(),updatedBy:user.uid,updatedByEmail:user.email||""});
    tx.set(auditRef,{action:"transaction_edit",targetId:r.id,accountId:r.accountId,before:{category:old.category||"",party:old.party||"",amount:old.amount,transactionDate:old.transactionDate||"",note:old.note||""},after:next,actorUid:user.uid,actorEmail:user.email||"",createdAt:serverTimestamp()});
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
   if(newBalance<0)throw Error("Saldo kas tidak valid. Penghapusan dibatalkan.");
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
  const q=profile.role==="admin"?query(collection(db,"transactions"),orderBy("createdAt","desc"),limit(100)):query(collection(db,"transactions"),where("accountId","==","kas_kecil"),limit(100));
  const snap=await getDocs(q);transactionRows=[];snap.forEach(d=>transactionRows.push({id:d.id,...d.data()}));
  transactionRows.sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));renderTransactions();
 }catch(e){console.error(e);box.innerHTML='<p class="muted">Riwayat transaksi gagal dimuat. Periksa Firestore Rules dan indeks.</p>';}
}
async function render(){
 $("loginView").classList.add("hidden");$("appView").classList.remove("hidden");$("roleBadge").classList.remove("hidden");$("logoutButton").classList.remove("hidden");
 $("roleBadge").textContent=profile.role.toUpperCase();const name=profile.displayName||user.displayName||"Pengguna";
 $("userGreeting").textContent="Halo, "+name;$("profileName").textContent=name;$("profileEmail").textContent=user.email||profile.email||"";
 $("permissionText").textContent=profile.role==="admin"?"Admin Pusat: akses Kas Besar dan Kas Kecil, saldo awal, dan transfer antarkas.":"Staff Pusat: akses saldo Kas Kecil dan transfer masuk. Kas Besar hanya dapat dilihat Admin.";
 try{configureTransactionForm();await seedAccounts();await loadAccounts();renderAccounts();await loadTransfers();await loadTransactions()}catch(e){console.error(e);$("statusNotice").textContent="Gagal memuat data kas. Periksa Firestore Rules."}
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
$("refreshTransactionsButton").addEventListener("click",loadTransactions);
$("transactionForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!profile||!user)return;
 const type=profile.role==="staff"?"expense":$("transactionType").value,accountId=profile.role==="staff"?"kas_kecil":$("transactionAccount").value;
 const category=$("transactionCategory").value,party=$("transactionParty").value.trim(),amount=Number($("transactionAmount").value),transactionDate=$("transactionDate").value,note=$("transactionNote").value.trim();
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
   if(type==="expense"&&current<amount)throw Error("Saldo kas tidak mencukupi.");
   tx.update(accountRef,{balance:next,updatedAt:serverTimestamp(),lastTransactionId:transactionRef.id});
   tx.set(transactionRef,{type,accountId,category,party,amount,transactionDate,note,createdBy:user.uid,createdByEmail:user.email||"",createdAt:serverTimestamp()});
   tx.set(auditRef,{action:type==="income"?"transaction_income":"transaction_expense",targetId:transactionRef.id,accountId,amount,actorUid:user.uid,actorEmail:user.email||"",createdAt:serverTimestamp()});
  });
  $("transactionForm").reset();configureTransactionForm();msg("transactionMessage","Pengeluaran berhasil dicatat dan saldo Kas Kecil diperbarui.",true);
  await loadAccounts();renderAccounts();await loadTransactions();
 }catch(err){console.error(err);msg("transactionMessage",err.message||"Transaksi gagal disimpan.");}
 finally{btn.disabled=false;}
});
