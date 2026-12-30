/* ================================================================
   login.js — Firebase Authentication (Email/Password)
   ================================================================

   CORRECT FLOW:

   ── SIGN UP ──
   1. Fill form → validate → teacher secret code check
   2. Create Firebase Auth account
   3. Send verification email to Gmail
   4. Save profile temporarily in localStorage (NOT Firestore yet)
   5. Sign out immediately
   6. Show: "Check your Gmail and click Verify, then come back to Sign In"

   ── SIGN IN (after clicking Verify in Gmail) ──
   1. Enter email + password (+ teacher code if teacher)
   2. Firebase Auth signs in
   3. Check emailVerified:
      - FALSE  → resend email → sign out → show resend button
      - TRUE   → check Firestore:
          • Doc exists    → use saved role/name → redirect
          • Doc missing   → create Firestore doc from localStorage pending data
                            (this is the FIRST login after email verification)
                          → redirect

   This ensures Firestore account is created ONLY after email is verified.
   ================================================================ */

import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, setDoc, getDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ── Teacher Secret Code ─────────────────────────────────────── */
var TEACHER_SECRET_CODE = "";

/* ── localStorage keys ───────────────────────────────────────── */
var PENDING_KEY = "lms_pending_signup";  /* stores profile until email verified */
var SESSION_KEY = "lms_session";         /* stores session after full login     */

/* ================================================================
   DOMContentLoaded
   ================================================================ */
document.addEventListener("DOMContentLoaded", function () {

  /* ── Redirect already logged-in + verified users automatically ─ */
  onAuthStateChanged(auth, async function (user) {
    if (!user || !user.emailVerified) return;
    try {
      var snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists()) {
        var d = snap.data();
        _saveSession(user.uid, d.role, d.name, user.email);
        _go(d.role);
      }
    } catch (e) { /* Firestore not ready yet — stay on login */ }
  });

  /* ── Get DOM elements ─────────────────────────────────────────── */
  var modeLoginBtn  = document.getElementById("modeLoginBtn");
  var modeSignupBtn = document.getElementById("modeSignupBtn");
  var loginSection  = document.getElementById("loginSection");
  var signupSection = document.getElementById("signupSection");
  var errorBox      = document.getElementById("errorBox");
  var successBox    = document.getElementById("successBox");

  /* Sign In form elements */
  var loginForm  = document.getElementById("loginForm");
  var usernameIn = document.getElementById("username");
  var passwordIn = document.getElementById("password");
  var pwToggle   = document.getElementById("pwToggle");
  var submitBtn  = document.getElementById("submitBtn");

  /* Sign In role buttons */
  var studentBtn = document.getElementById("studentBtn");
  var teacherBtn = document.getElementById("teacherBtn");

  /* Teacher code fields (both sign in and sign up) */
  var loginTeacherCodeGroup  = document.getElementById("loginTeacherCodeGroup");
  var loginTeacherCode       = document.getElementById("loginTeacherCode");
  var signupTeacherCodeGroup = document.getElementById("signupTeacherCodeGroup");
  var signupTeacherCode      = document.getElementById("signupTeacherCode");

  /* Sign Up form elements */
  var signupForm          = document.getElementById("signupForm");
  var signupName          = document.getElementById("signupName");
  var signupUsername      = document.getElementById("signupUsername");
  var signupPassword      = document.getElementById("signupPassword");
  var signupConfirm       = document.getElementById("signupConfirm");
  var signupCourse        = document.getElementById("signupCourse");
  var signupPwToggle      = document.getElementById("signupPwToggle");
  var signupConfirmToggle = document.getElementById("signupConfirmToggle");
  var signupBtn2          = document.getElementById("signupBtn");
  var strengthBar         = document.getElementById("strengthBar");
  var strengthLabel       = document.getElementById("strengthLabel");
  var goToSignupLink      = document.getElementById("goToSignupLink");
  var goToLoginLink       = document.getElementById("goToLoginLink");

  /* Sign Up role buttons */
  var signupStudentBtn = document.getElementById("signupStudentBtn");
  var signupTeacherBtn = document.getElementById("signupTeacherBtn");

  /* Safety guard */
  if (!loginForm || !errorBox) {
    console.error("EduPortal: login.html elements missing.");
    return;
  }

  /* ================================================================
     HELPER FUNCTIONS
     ================================================================ */

  /* Show red error box */
  function showErr(msg) {
    errorBox.innerHTML     = "⚠ " + msg;
    errorBox.style.display = "block";
    if (successBox) successBox.style.display = "none";
  }

  /* Show green success box */
  function showOk(msg) {
    if (!successBox) return;
    successBox.innerHTML     = "✅ " + msg;
    successBox.style.display = "block";
    errorBox.style.display   = "none";
  }

  /* Hide both message boxes */
  function clearMsg() {
    errorBox.style.display = "none";
    if (successBox) successBox.style.display = "none";
  }

  /* Validate basic email format */
  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  /* Redirect based on role */
  function _go(role) {
    if (role === "teacher" || role === "admin") {
      window.location.href = "teacher.html";
    } else {
      window.location.href = "dashboard.html";
    }
  }

  /* Save logged-in session to localStorage */
  function _saveSession(uid, role, name, email) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ uid, role, name, email }));
  }

  /* Save pending signup profile to localStorage (before email verified) */
  function _savePending(uid, name, role, course, email) {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ uid, name, role, course, email }));
  }

  /* Read pending signup profile from localStorage */
  function _loadPending(uid) {
    try {
      var raw = localStorage.getItem(PENDING_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      /* Only return if it matches this user's uid */
      if (data.uid === uid) return data;
      return null;
    } catch (e) { return null; }
  }

  /* Clear pending profile once Firestore doc is created */
  function _clearPending() {
    localStorage.removeItem(PENDING_KEY);
  }

  /* Map Firebase error codes to friendly messages */
  function _authErr(err) {
    var c = err.code || "";
    if (c.includes("user-not-found") || c.includes("invalid-credential"))
      return "No account found with this email. Please Sign Up first.";
    if (c.includes("wrong-password"))    return "Incorrect password. Try again.";
    if (c.includes("invalid-email"))     return "Please enter a valid email address.";
    if (c.includes("email-already"))     return "Email already registered. Please Sign In instead.";
    if (c.includes("weak-password"))     return "Password must be at least 6 characters.";
    if (c.includes("too-many-requests")) return "Too many attempts. Please wait a few minutes.";
    if (c.includes("network"))           return "Network error. Check your internet connection.";
    return err.message || "Something went wrong. Please try again.";
  }

  /* Show the "email not verified" error box with a Resend button */
  function _showUnverifiedMsg(email, password) {
    errorBox.innerHTML =
      "<strong>⚠ Email not verified yet!</strong>" +
      "<br><br>" +
      "📧 A verification link has been sent to:<br>" +
      "<strong>" + email + "</strong>" +
      "<br><br>" +
      "👉 Open your Gmail inbox (or <strong>Spam / Junk</strong> folder).<br>" +
      "👉 Click the <strong>\"Verify email\"</strong> link in the email from Firebase.<br>" +
      "👉 Then come back here and <strong>Sign In</strong> again." +
      "<br><br>" +
      "Didn't receive it? " +
      "<button id='resendBtn' style='" +
        "padding:8px 18px;border-radius:8px;" +
        "background:#6366f1;color:white;" +
        "font-weight:600;font-size:0.85rem;" +
        "cursor:pointer;border:none;'" +
      ">🔄 Resend Email</button>";
    errorBox.style.display = "block";
    if (successBox) successBox.style.display = "none";

    /* Resend button handler */
    document.getElementById("resendBtn").addEventListener("click", async function () {
      var btn = this;
      btn.disabled    = true;
      btn.textContent = "Sending…";

      try {
        /* Sign in again temporarily just to resend */
        var c2 = await signInWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(c2.user);
        await signOut(auth);
        btn.textContent      = "✅ Sent! Check inbox + Spam folder.";
        btn.style.background = "#22c55e";
      } catch (err) {
        if ((err.code || "").includes("too-many-requests")) {
          btn.textContent      = "⏳ Please wait 1 minute, then try again.";
          btn.style.background = "#f59e0b";
        } else {
          btn.textContent      = "❌ " + (err.message || "Error sending. Try again.");
          btn.style.background = "#ef4444";
        }
        btn.disabled = false;
      }
    });
  }

  /* ================================================================
     MODE SWITCH: Sign In ↔ Sign Up
     ================================================================ */
  function showLogin() {
    if (loginSection)  loginSection.style.display  = "block";
    if (signupSection) signupSection.style.display = "none";
    if (modeLoginBtn)  modeLoginBtn.classList.add("active");
    if (modeSignupBtn) modeSignupBtn.classList.remove("active");
    clearMsg();
  }
  function showSignup() {
    if (loginSection)  loginSection.style.display  = "none";
    if (signupSection) signupSection.style.display = "block";
    if (modeSignupBtn) modeSignupBtn.classList.add("active");
    if (modeLoginBtn)  modeLoginBtn.classList.remove("active");
    clearMsg();
  }
  if (modeLoginBtn)   modeLoginBtn.addEventListener("click",  showLogin);
  if (modeSignupBtn)  modeSignupBtn.addEventListener("click", showSignup);
  if (goToSignupLink) goToSignupLink.addEventListener("click", showSignup);
  if (goToLoginLink)  goToLoginLink.addEventListener("click",  showLogin);

  /* ================================================================
     SIGN IN — Role toggle (Student / Teacher)
     Shows/hides the Teacher Secret Code field
     ================================================================ */
  var loginRole = "student";

  if (studentBtn) {
    studentBtn.addEventListener("click", function () {
      loginRole = "student";
      studentBtn.classList.add("active");
      if (teacherBtn) teacherBtn.classList.remove("active");
      if (loginTeacherCodeGroup) loginTeacherCodeGroup.style.display = "none";
      if (loginTeacherCode)      loginTeacherCode.value = "";
      clearMsg();
    });
  }
  if (teacherBtn) {
    teacherBtn.addEventListener("click", function () {
      loginRole = "teacher";
      teacherBtn.classList.add("active");
      if (studentBtn) studentBtn.classList.remove("active");
      /* Show teacher code field */
      if (loginTeacherCodeGroup) loginTeacherCodeGroup.style.display = "block";
      clearMsg();
    });
  }

  /* ================================================================
     PASSWORD SHOW/HIDE TOGGLES
     ================================================================ */
  if (pwToggle && passwordIn) {
    pwToggle.addEventListener("click", function () {
      passwordIn.type      = passwordIn.type === "password" ? "text" : "password";
      pwToggle.textContent = passwordIn.type === "password" ? "👁" : "🙈";
    });
  }
  if (signupPwToggle && signupPassword) {
    signupPwToggle.addEventListener("click", function () {
      signupPassword.type        = signupPassword.type === "password" ? "text" : "password";
      signupPwToggle.textContent = signupPassword.type === "password" ? "👁" : "🙈";
    });
  }
  if (signupConfirmToggle && signupConfirm) {
    signupConfirmToggle.addEventListener("click", function () {
      signupConfirm.type              = signupConfirm.type === "password" ? "text" : "password";
      signupConfirmToggle.textContent = signupConfirm.type === "password" ? "👁" : "🙈";
    });
  }

  /* ================================================================
     PASSWORD STRENGTH METER
     ================================================================ */
  if (signupPassword && strengthBar && strengthLabel) {
    signupPassword.addEventListener("input", function () {
      var pw = signupPassword.value;
      var score = 0;
      if (pw.length >= 6)          score++;
      if (pw.length >= 10)         score++;
      if (/[A-Z]/.test(pw))        score++;
      if (/[0-9]/.test(pw))        score++;
      if (/[^A-Za-z0-9]/.test(pw)) score++;
      var levels = [
        { pct: "0%",   color: "transparent", label: "" },
        { pct: "25%",  color: "#ef4444",     label: "Weak" },
        { pct: "50%",  color: "#f97316",     label: "Fair" },
        { pct: "75%",  color: "#eab308",     label: "Good" },
        { pct: "100%", color: "#22c55e",     label: "Strong" }
      ];
      var lvl = levels[Math.min(score, 4)];
      strengthBar.style.width      = pw.length ? lvl.pct   : "0%";
      strengthBar.style.background = pw.length ? lvl.color : "transparent";
      strengthLabel.textContent    = pw.length ? lvl.label : "";
    });
  }

  /* ================================================================
     ╔══════════════════════════════╗
     ║         SIGN IN FLOW         ║
     ╚══════════════════════════════╝

     Step 1  — Validate fields (email format, teacher code)
     Step 2  — Firebase signInWithEmailAndPassword()
     Step 3  — Check emailVerified
               FALSE  → resend email → sign out → show message + button
               TRUE   → go to Step 4
     Step 4  — Read Firestore user doc
               EXISTS  → use stored role/name
               MISSING → read from localStorage pending data
                         → create Firestore doc NOW (first login after verify)
     Step 5  — Save session → redirect
     ================================================================ */
  loginForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    clearMsg();

    var email    = usernameIn.value.trim();
    var password = passwordIn.value;

    /* ── Validation ──────────────────────────────────────────────── */
    if (!email || !password) {
      showErr("Please enter your email and password.");
      return;
    }
    if (!isValidEmail(email)) {
      showErr("Please enter a valid email address.");
      return;
    }

    /* Teacher secret code check */
    if (loginRole === "teacher") {
      var enteredCode = loginTeacherCode ? loginTeacherCode.value.trim() : "";
      if (enteredCode !== TEACHER_SECRET_CODE) {
        showErr("Invalid Teacher Secret Code. Please try again.");
        return;
      }
    }

    submitBtn.disabled    = true;
    submitBtn.textContent = "Signing in…";

    try {
      /* ── Step 2: Sign in with Firebase ──────────────────────────── */
      var cred = await signInWithEmailAndPassword(auth, email, password);
      var user = cred.user;

      /* ── Step 3: Check email verification ───────────────────────── */
      if (!user.emailVerified) {
        /*
         * Email not verified.
         * Resend the verification email (user must be signed in for this).
         * Then sign them out — they cannot access the app yet.
         */
        try {
          await sendEmailVerification(user);
          console.log("Verification email resent to:", email);
        } catch (resendErr) {
          /* Firebase rate-limits resending — ignore, show button anyway */
          console.warn("Resend rate limited:", resendErr.code);
        }

        await signOut(auth);

        /* Show message with Resend button */
        _showUnverifiedMsg(email, password);
        submitBtn.disabled    = false;
        submitBtn.textContent = "Sign In";
        return;
      }

      /* ── Step 4: Email is verified — handle Firestore ─────────────
         Check if Firestore user document already exists.
         If NOT: this is the FIRST login after email verification.
                 Create the Firestore document now from pending localStorage data.
         ─────────────────────────────────────────────────────────────── */
      var uid  = user.uid;
      var role = "student";
      var name = email.split("@")[0];

      try {
        var snap = await getDoc(doc(db, "users", uid));

        if (snap.exists()) {
          /* ── Returning user — doc already exists ── */
          var d = snap.data();
          role = d.role || "student";
          name = d.name || name;

        } else {
          /* ── FIRST login after email verification ──
             Firestore doc does not exist yet.
             Try to get the pending profile saved during signup.
          */
          var pending = _loadPending(uid);

          if (pending) {
            /* Use the profile saved during signup */
            role = pending.role   || loginRole;
            name = pending.name   || name;
            var course = pending.course || "";

            /* NOW create the Firestore document */
            await setDoc(doc(db, "users", uid), {
              name:       name,
              email:      email,
              role:       role,
              course:     course,
              createdAt:  new Date().toISOString(),
              emailVerifiedAt: new Date().toISOString()
            });

            /* Clear the pending data from localStorage */
            _clearPending();

            console.log("Firestore account created for:", email, "role:", role);

          } else {
            /* No pending data found (e.g. user cleared localStorage or
               signed up on a different device).
               Create a basic document using the role they selected on the login form. */
            role = loginRole;

            await setDoc(doc(db, "users", uid), {
              name:      name,
              email:     email,
              role:      role,
              course:    "",
              createdAt: new Date().toISOString()
            });
          }
        }

      } catch (fsErr) {
        /* Firestore not enabled yet in Firebase Console */
        console.warn("Firestore error:", fsErr.code, fsErr.message);
        role = loginRole;
        showErr(
          "Firestore Database is not set up yet.<br>" +
          "Go to <strong>Firebase Console → Firestore Database → Create database</strong> " +
          "and choose <em>Start in test mode</em>."
        );
        submitBtn.disabled    = false;
        submitBtn.textContent = "Sign In";
        await signOut(auth);
        return;
      }

      /* ── Step 5: Save session and redirect ──────────────────────── */
      _saveSession(uid, role, name, email);
      showOk("Login successful! Redirecting…");
      setTimeout(function () { _go(role); }, 700);

    } catch (err) {
      showErr(_authErr(err));
      submitBtn.disabled    = false;
      submitBtn.textContent = "Sign In";
    }
  });

  /* ================================================================
     ╔══════════════════════════════╗
     ║        SIGN UP FLOW          ║
     ╚══════════════════════════════╝

     Step 1  — Validate all fields + teacher secret code
     Step 2  — createUserWithEmailAndPassword()
     Step 3  — sendEmailVerification()   ← sends Gmail link
     Step 4  — Save pending profile to localStorage (NOT Firestore)
     Step 5  — signOut() immediately
     Step 6  — Show: "Check Gmail → click Verify → come back to Sign In"

     Firestore account is created ONLY in the Sign In flow above,
     when the user logs in for the first time with a verified email.
     ================================================================ */

  /* Sign Up role selector */
  var signupRole = "student";

  if (signupStudentBtn) {
    signupStudentBtn.addEventListener("click", function () {
      signupRole = "student";
      signupStudentBtn.classList.add("active");
      if (signupTeacherBtn) signupTeacherBtn.classList.remove("active");
      if (signupTeacherCodeGroup) signupTeacherCodeGroup.style.display = "none";
      if (signupTeacherCode)      signupTeacherCode.value = "";
    });
  }
  if (signupTeacherBtn) {
    signupTeacherBtn.addEventListener("click", function () {
      signupRole = "teacher";
      signupTeacherBtn.classList.add("active");
      if (signupStudentBtn) signupStudentBtn.classList.remove("active");
      if (signupTeacherCodeGroup) signupTeacherCodeGroup.style.display = "block";
    });
  }

  if (signupForm) {
    signupForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      clearMsg();

      /* Read form values */
      var name     = signupName     ? signupName.value.trim()    : "";
      var email    = signupUsername ? signupUsername.value.trim() : "";
      var password = signupPassword ? signupPassword.value        : "";
      var confirm  = signupConfirm  ? signupConfirm.value         : "";
      var course   = signupCourse   ? signupCourse.value          : "";

      /* ── Validation ──────────────────────────────────────────────── */
      if (!name)              { showErr("Please enter your full name.");             return; }
      if (!email)             { showErr("Please enter your email.");                 return; }
      if (!isValidEmail(email)) { showErr("Please enter a valid email address.");    return; }
      if (password.length < 6){ showErr("Password must be at least 6 characters."); return; }
      if (password !== confirm){ showErr("Passwords do not match. Please check.");  return; }

      /* Teacher secret code check */
      if (signupRole === "teacher") {
        var enteredCode2 = signupTeacherCode ? signupTeacherCode.value.trim() : "";
        if (enteredCode2 !== TEACHER_SECRET_CODE) {
          showErr("Invalid Teacher Secret Code. Contact your administrator.");
          return;
        }
      }

      /* Disable button while processing */
      if (signupBtn2) { signupBtn2.disabled = true; signupBtn2.textContent = "Creating account…"; }

      try {
        /* ── Step 2: Create Firebase Auth account ────────────────── */
        var cred2 = await createUserWithEmailAndPassword(auth, email, password);
        var uid2  = cred2.user.uid;

        /* ── Step 3: Send verification email ─────────────────────── */
        await sendEmailVerification(cred2.user);
        console.log("Verification email sent to:", email);

        /* ── Step 4: Save pending profile to localStorage ────────── 
           We do NOT save to Firestore yet.
           The Firestore doc will be created on first login after verification.
        ─────────────────────────────────────────────────────────── */
        _savePending(uid2, name, signupRole, course, email);

        /* ── Step 5: Sign out immediately ─────────────────────────── */
        await signOut(auth);
        localStorage.removeItem(SESSION_KEY);

        /* ── Step 6: Show clear instructions ─────────────────────── */
        signupForm.reset();
        strengthBar.style.width   = "0%";
        strengthLabel.textContent = "";
        if (signupBtn2) { signupBtn2.disabled = false; signupBtn2.textContent = "Create Account"; }

        showOk(
          "<strong>Account created! 🎉</strong><br><br>" +
          "📧 A verification email has been sent to:<br>" +
          "<strong>" + email + "</strong><br><br>" +
          "👉 Open your <strong>Gmail inbox</strong> (or check <strong>Spam / Junk</strong>).<br>" +
          "👉 Click the <strong>\"Verify email\"</strong> button in the email.<br>" +
          "👉 Then come back here and <strong>Sign In</strong> — " +
          "your account will be saved automatically!"
        );

        /* Switch to Sign In tab after 5 seconds */
        setTimeout(showLogin, 5000);

      } catch (err) {
        showErr(_authErr(err));
        if (signupBtn2) { signupBtn2.disabled = false; signupBtn2.textContent = "Create Account"; }
      }
    });
  }

});
