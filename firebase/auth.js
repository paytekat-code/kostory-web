import { signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, getDoc, setDoc, updateDoc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { auth, db, googleProvider, configureAuthPersistence } from './firebase-config.js';

const OWNER_EMAIL='paytekat@gmail.com';

export async function signInWithGoogle(){
  await configureAuthPersistence();
  const result=await signInWithPopup(auth,googleProvider);
  const user=result.user;
  const email=(user.email||'').trim().toLowerCase();
  if(!user.emailVerified){await signOut(auth);throw new Error('Email Google harus terverifikasi.');}
  const profileRef=doc(db,'users',user.uid);
  let profileSnap=await getDoc(profileRef);

  // Bootstrap Owner lama tetap tersedia dan dibatasi ketat oleh Firestore Rules.
  if(!profileSnap.exists()&&email===OWNER_EMAIL){
    await setDoc(profileRef,{uid:user.uid,email,fullName:user.displayName||'Owner Kostory',whatsapp:'',role:'owner',status:'active',assignedBranches:[],createdAt:serverTimestamp(),createdBy:'owner-bootstrap'});
    profileSnap=await getDoc(profileRef);
  }

  // Klaim undangan staf: profil dan status undangan diperbarui dalam satu batch atomik.
  if(!profileSnap.exists()&&email!==OWNER_EMAIL){
    const invitationRef=doc(db,'userInvitations',email);
    const invitationSnap=await getDoc(invitationRef);
    if(invitationSnap.exists()&&invitationSnap.data().status==='active'){
      const invitation=invitationSnap.data();
      const batch=writeBatch(db);
      batch.set(profileRef,{uid:user.uid,email,fullName:invitation.fullName,whatsapp:invitation.whatsapp||'',role:invitation.role,status:'active',assignedBranches:invitation.assignedBranches||[],createdAt:serverTimestamp(),createdBy:invitation.createdBy,invitationId:email});
      batch.update(invitationRef,{status:'claimed',uid:user.uid,claimedAt:serverTimestamp()});
      await batch.commit();
      profileSnap=await getDoc(profileRef);
    }
  }

  if(!profileSnap.exists()||profileSnap.data().status!=='active'){
    await signOut(auth);
    throw new Error('Akun belum terdaftar atau telah dinonaktifkan. Hubungi Owner Kostory.');
  }
  if(email===OWNER_EMAIL&&profileSnap.data().role!=='owner'){
    await signOut(auth);
    throw new Error('Profil Owner tidak sesuai. Hubungi administrator sistem.');
  }
  if((profileSnap.data().email||'').toLowerCase()!==email){
    await signOut(auth);
    throw new Error('Email akun Google tidak sesuai dengan profil Kostory.');
  }
  return profileSnap.data();
}
export async function logout(){await signOut(auth);}
export function watchAuth(callback){return onAuthStateChanged(auth,callback);}
