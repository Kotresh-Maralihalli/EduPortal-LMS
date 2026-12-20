/* ================================================================
   auth-guard.js — Shared Firebase session guard
   ================================================================
   Import this in dashboard.html, teacher.html, student.html
   to protect pages from unauthenticated access.

   ROLE NOTES (backward compatible):
   - Old accounts have role: "admin" in Firestore
   - New accounts have role: "teacher" in Firestore
   - Both roles are treated as Teacher and can access teacher.html

   Usage (inside <script type="module"> on each page):
     import { requireAuth, requireTeacher, firebaseLogout } from "./js/auth-guard.js";
     const session = await requireAuth();
     // session = { uid, role, name, email }
   ================================================================ */

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc }                 from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ── requireAuth ─────────────────────────────────────────────────
   Returns the logged-in session, or redirects to login.html.
   ─────────────────────────────────────────────────────────────── */
export function requireAuth() {
  return new Promise(function (resolve) {
    onAuthStateChanged(auth, async function (firebaseUser) {
      if (!firebaseUser) {
        /* Not logged in — go to login page */
        window.location.href = "login.html";
        return;
      }

      /* Check if we have a cached session in localStorage */
      var session = _loadSession();

      if (!session || session.uid !== firebaseUser.uid) {
        /* Fetch fresh user data from Firestore */
        var snap = await getDoc(doc(db, "users", firebaseUser.uid));
        if (!snap.exists()) {
          window.location.href = "login.html";
          return;
        }
        var data = snap.data();
        session = {
          uid:   firebaseUser.uid,
          role:  data.role,
          name:  data.name,
          email: firebaseUser.email
        };
        _saveSession(session);
      }

      resolve(session);
    });
  });
}

/* ── requireTeacher ──────────────────────────────────────────────
   Like requireAuth but also checks teacher role.
   Non-teachers are sent to dashboard.html.

   Backward compatible: existing "admin" role is treated as teacher.
   ─────────────────────────────────────────────────────────────── */
export function requireTeacher() {
  return new Promise(function (resolve) {
    requireAuth().then(function (session) {
      /* Accept both "teacher" (new) and "admin" (old) roles */
      if (session.role !== "teacher" && session.role !== "admin") {
        window.location.href = "dashboard.html";
        return;
      }
      resolve(session);
    });
  });
}

/* ── requireAdmin (kept for backward compatibility) ──────────────
   Alias for requireTeacher — existing code using requireAdmin
   will still work correctly.
   ─────────────────────────────────────────────────────────────── */
export function requireAdmin() {
  return requireTeacher();
}

/* ── firebaseLogout ──────────────────────────────────────────────
   Signs out from Firebase and clears session cache.
   ─────────────────────────────────────────────────────────────── */
export async function firebaseLogout() {
  localStorage.removeItem("lms_session");
  await signOut(auth);
  window.location.href = "login.html";
}

/* ── Internal helpers ────────────────────────────────────────── */
function _loadSession() {
  try {
    var raw = localStorage.getItem("lms_session");
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function _saveSession(session) {
  localStorage.setItem("lms_session", JSON.stringify(session));
}
