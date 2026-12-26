import { auth } from "./firebase-config.js";
import { logout } from "./auth.js";

// UX inactivity guard only; not a server-enforced security boundary.
const MAX_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
let lastActivity = Date.now();
let intervalId;

const events = ["pointerdown", "keydown", "touchstart", "scroll"];
const record = () => { lastActivity = Date.now(); };

export function startIdleSessionGuard() {
  stopIdleSessionGuard();
  events.forEach(e => window.addEventListener(e, record, { passive: true }));
  intervalId = window.setInterval(async () => {
    if (auth.currentUser && Date.now() - lastActivity >= MAX_IDLE_MS) {
      await logout();
      window.location.replace("/login/");
    }
  }, 60_000);
}
export function stopIdleSessionGuard() {
  events.forEach(e => window.removeEventListener(e, record));
  if (intervalId) window.clearInterval(intervalId);
  intervalId = null;
}
