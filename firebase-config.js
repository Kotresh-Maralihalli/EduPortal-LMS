/* ================================================================
   firebase-config.js — Firebase initialization
   ================================================================
   Works on the FREE Firebase Spark plan!
   We use only:
     - Firebase Authentication (free)
     - Firestore Database (free)
   Firebase Storage is NOT needed — we use Google Drive links instead.
   ================================================================ */

import { initializeApp }   from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth }         from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore }    from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ── Your Firebase project credentials ──────────────────────── */
const firebaseConfig = {
  apiKey:            "AIzaSyBqbZz-6Rb20RwjY1NYY-_HexuNridCKx8",
  authDomain:        "eduportal-lms-a5b40.firebaseapp.com",
  projectId:         "eduportal-lms-a5b40",
  storageBucket:     "eduportal-lms-a5b40.firebasestorage.app",
  messagingSenderId: "716947412048",
  appId:             "1:716947412048:web:1fb4eac8f978096f136d55"
};

/* ── Initialize Firebase ─────────────────────────────────────── */
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);       // Authentication
export const db   = getFirestore(app);  // Firestore Database
