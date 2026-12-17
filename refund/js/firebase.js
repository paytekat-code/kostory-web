import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {getFirestore} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const config={apiKey:"AIzaSyD8mQp3YZmf-0C7do8e5B6lKOL6pHo40l0",authDomain:"kostory-booking.firebaseapp.com",projectId:"kostory-booking",storageBucket:"kostory-booking.firebasestorage.app",messagingSenderId:"963147125735",appId:"1:963147125735:web:033e2da4e366b38c076342"};
const app=initializeApp(config);
export const auth=getAuth(app);export const db=getFirestore(app);
export const ADMIN_WHATSAPP="628131566168";
export const ADMIN_EMAILS=["paytekat@gmail.com","bibitwasilah@gmail.com"];