import { auth } from "./firebase-config.js";
import { logout } from "./auth.js";

// Client-side inactivity UX only; not a server-enforced session expiration.
const MAX_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
let lastActivity = Date.now();
let intervalId = null;

const events = ["pointerdown", "keydown", "touchstart", "scroll"];
const recordActivity = () => { lastActivity = Date.now(); };

export function startIdleSessionGuard() {
  stopIdleSessionGuard();
  events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }));
  intervalId = window.setInterval(async () => {
    if (auth.currentUser && Date.now() - lastActivity >= MAX_IDLE_MS) {
      await logout();
      window.location.replace("/login/");
    }
  }, 60_000);
}

export function stopIdleSessionGuard() {
  events.forEach(event => window.removeEventListener(event, recordActivity));
  if (intervalId !== null) window.clearInterval(intervalId);
  intervalId = null;
}
