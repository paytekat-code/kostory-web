import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBNvav-E74_lJJt5FzydHdWN2ayGYZR0aA",
  authDomain: "kostory-pms.firebaseapp.com",
  projectId: "kostory-pms",
  storageBucket: "kostory-pms.firebasestorage.app",
  messagingSenderId: "168308570207",
  appId: "1:168308570207:web:cd514dbb045cdf168f83ea"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function configureAuthPersistence() {
  await setPersistence(auth, browserLocalPersistence);
}
