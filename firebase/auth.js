import { signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { auth, db, googleProvider, configureAuthPersistence } from "./firebase-config.js";

const OWNER_EMAIL = "paytekat@gmail.com";

export async function signInWithGoogle() {
  await configureAuthPersistence();
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  const email = (user.email || "").toLowerCase();
  const profileRef = doc(db, "users", user.uid);
  let profileSnap = await getDoc(profileRef);

  // First Owner profile bootstrap: restricted again by Firestore Rules.
  if (!profileSnap.exists() && email === OWNER_EMAIL && user.emailVerified) {
    await setDoc(profileRef, {
      uid: user.uid,
      email,
      fullName: user.displayName || "Owner Kostory",
      role: "owner",
      status: "active",
      assignedBranches: [],
      createdAt: serverTimestamp(),
      createdBy: "owner-bootstrap"
    });
    profileSnap = await getDoc(profileRef);
  }

  if (!profileSnap.exists() || profileSnap.data().status !== "active") {
    await signOut(auth);
    throw new Error("Akun belum terdaftar atau telah dinonaktifkan. Hubungi Owner Kostory.");
  }

  // A pre-existing profile must not gain Owner privileges merely by email.
  if (email === OWNER_EMAIL && profileSnap.data().role !== "owner") {
    await signOut(auth);
    throw new Error("Profil Owner tidak sesuai. Hubungi administrator sistem.");
  }

  return profileSnap.data();
}

export async function logout() {
  await signOut(auth);
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}
