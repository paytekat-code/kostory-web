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
 const account=$("transactionAccount");
 if(profile.role==="staff"){
  account.innerHTML='<option value="kas_kecil">Kas Kecil</option>';
  account.disabled=true;
 }else{account.disabled=false;account.innerHTML='<option value="kas_besar">Kas Besar</option><option value="kas_kecil">Kas Kecil</option>';}
 const today=new Date();$("transactionDate").value=[today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
}
function renderTransactions(){
 const box=$("transactionList"),filter=$("transactionFilter").value;
 const rows=transactionRows.filter(r=>filter==="all"||r.type===filter);
 if(!rows.length){box.innerHTML='<p class="muted">Belum ada transaksi pada filter ini.</p>';return;}
 box.innerHTML="";
 rows.forEach(r=>{
  const el=document.createElement("div");el.className="transfer-row";
  const left=document.createElement("div"),title=document.createElement("strong"),detail=document.createElement("small"),right=document.createElement("div");
  title.textContent=(r.type==="income"?"Pemasukan · ":"Pengeluaran · ")+(r.category||"Lain-lain")+" · "+label(r.accountId);
  detail.textContent=(r.note||"")+(r.party?" · "+r.party:"")+" · "+(r.transactionDate||stamp(r.createdAt))+(profile.role==="admin"&&r.createdByEmail?" · "+r.createdByEmail:"");
  right.className="amount";right.textContent=(r.type==="income"?"+ ":"− ")+money(r.amount);left.append(title,detail);el.append(left,right);box.append(el);
 });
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
$("refreshButton").addEventListener("click",async()=>{await loadAccounts();renderAccounts();await loadTransfers()});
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
 const type=$("transactionType").value,accountId=profile.role==="staff"?"kas_kecil":$("transactionAccount").value;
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
  $("transactionForm").reset();configureTransactionForm();msg("transactionMessage","Transaksi berhasil disimpan dan saldo diperbarui.",true);
  await loadAccounts();renderAccounts();await loadTransactions();
 }catch(err){console.error(err);msg("transactionMessage",err.message||"Transaksi gagal disimpan.");}
 finally{btn.disabled=false;}
});
