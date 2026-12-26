import { signInWithGoogle } from "../firebase/auth.js";

const button = document.getElementById("googleLogin");
const message = document.getElementById("message");

button.addEventListener("click", async () => {
  button.disabled = true;
  message.textContent = "Menghubungkan ke Google...";
  try {
    const profile = await signInWithGoogle();
    message.style.color = "#28764b";
    message.textContent = `Login berhasil. Selamat datang, ${profile.fullName || profile.email}.`;
    window.location.replace("/dashboard/");
  } catch (error) {
    message.style.color = "#a33b35";
    message.textContent = error?.message || "Login gagal. Silakan coba kembali.";
    button.disabled = false;
  }
});
