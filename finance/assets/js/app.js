import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase.js";

const $ = (id) => document.getElementById(id);
const loginView = $("loginView");
const appView = $("appView");
const loginMessage = $("loginMessage");
$("year").textContent = new Date().getFullYear();

const configReady = !Object.values(firebaseConfig).some(v => String(v).includes("REPLACE_WITH"));
if (!configReady) {
  $("loginButton").disabled = true;
  loginMessage.textContent = "Konfigurasi Firebase belum diisi. Ikuti README_SETUP.md.";
}

let auth;
let db;
let provider;

if (configReady) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
}

function showLogin(message = "") {
  loginView.classList.remove("hidden");
  appView.classList.add("hidden");
  $("roleBadge").classList.add("hidden");
  loginMessage.textContent = message;
}

function showApp(profile, authUser) {
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");
  $("roleBadge").classList.remove("hidden");
  $("roleBadge").textContent = profile.role.toUpperCase();
  $("userGreeting").textContent = `Halo, ${profile.displayName || authUser.displayName || "Pengguna"}`;
  $("profileName").textContent = profile.displayName || authUser.displayName || "Pengguna";
  $("profileEmail").textContent = authUser.email || profile.email || "";
  $("branchValue").textContent = "Finance Pusat";
  $("primaryCashLabel").textContent = profile.role === "admin" ? "Status Admin" : "Status Staff";
  $("primaryCashValue").textContent = "Akses terverifikasi";
  $("primaryCashNote").textContent = "Data kas akan tersedia pada BUILD 02";
  $("adminPanel").classList.toggle("hidden", profile.role !== "admin");
  $("staffPanel").classList.toggle("hidden", profile.role !== "staff");
  if (authUser.photoURL) {
    $("userPhoto").src = authUser.photoURL;
    $("userPhoto").classList.remove("hidden");
  } else {
    $("userPhoto").classList.add("hidden");
  }
}

async function verifyProfile(user) {
  const profileRef = doc(db, "users", user.uid);
  const profileSnap = await getDoc(profileRef);
  if (!profileSnap.exists()) {
    await signOut(auth);
    showLogin("Akun Google berhasil dikenali, tetapi belum didaftarkan Admin.");
    return;
  }
  const profile = profileSnap.data();
  const allowedRole = ["admin", "staff"].includes(profile.role);
  const emailMatches = (profile.email || "").toLowerCase() === (user.email || "").toLowerCase();
  if (!profile.active || !allowedRole || !emailMatches) {
    await signOut(auth);
    showLogin("Akses ditolak. Hubungi Admin Kostory Finance.");
    return;
  }
  showApp(profile, user);
}

if (configReady) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) return showLogin();
    try {
      await verifyProfile(user);
    } catch (error) {
      console.error(error);
      await signOut(auth);
      showLogin("Gagal memverifikasi akun. Periksa koneksi dan konfigurasi Firebase.");
    }
  });

  $("loginButton").addEventListener("click", async () => {
    loginMessage.textContent = "";
    $("loginButton").disabled = true;
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error(error);
      loginMessage.textContent = error.code === "auth/popup-closed-by-user"
        ? "Proses login dibatalkan."
        : "Login gagal. Periksa Google provider dan Authorized domains di Firebase.";
    } finally {
      $("loginButton").disabled = false;
    }
  });

  $("logoutButton").addEventListener("click", async () => {
    await signOut(auth);
  });
}

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(console.warn));
}
