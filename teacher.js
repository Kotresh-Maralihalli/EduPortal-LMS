/* ================================================================
   teacher.js — Teacher Panel
   ================================================================
   Works on Firebase FREE (Spark) plan — no Storage needed!
   Teacher pastes Google Drive or OneDrive PDF links → saved to Firestore.

   FEATURES ADDED:
   - PDF link validation: only Google Drive and OneDrive links allowed
   - Any other website links are blocked with a clear error message
   ================================================================ */

import { auth, db } from "./firebase-config.js";
import { requireTeacher, firebaseLogout } from "./auth-guard.js";
import {
  collection, addDoc, getDocs, deleteDoc, doc,
  query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ================================================================
   PART 1 — TAB SWITCHING (runs immediately, no auth needed)
   ================================================================ */
document.addEventListener("DOMContentLoaded", function () {

  var tabBtns   = document.querySelectorAll(".tab-btn");
  var tabPanels = document.querySelectorAll(".tab-panel");

  tabBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      /* Remove active from all buttons and panels */
      tabBtns.forEach(function (b)   { b.classList.remove("active"); });
      tabPanels.forEach(function (p) { p.classList.remove("active"); });
      /* Activate the clicked button and its matching panel */
      btn.classList.add("active");
      var panelId = "panel-" + btn.dataset.tab;
      var panel   = document.getElementById(panelId);
      if (panel) panel.classList.add("active");
    });
  });

});

/* ================================================================
   ADDED: PDF Link Validation Helpers
   ================================================================

   isValidPDFLink() — checks if the link is from Google Drive or OneDrive
   Only these two sources are allowed.

   Returns true if the link is from:
     - drive.google.com  (Google Drive)
     - 1drv.ms           (OneDrive short link)
     - onedrive.live.com (OneDrive direct link)
   ================================================================ */
function isValidPDFLink(url) {
  return (
    url.includes("drive.google.com") ||
    url.includes("1drv.ms")          ||
    url.includes("onedrive.live.com")
  );
}

/* ================================================================
   PART 2 — ALL FIREBASE OPERATIONS (runs after auth check)
   ================================================================ */
document.addEventListener("DOMContentLoaded", async function () {

  /* ── Check teacher login ──────────────────────────────────────
     requireTeacher accepts both "teacher" role (new) and
     "admin" role (old accounts) — backward compatible.
     ─────────────────────────────────────────────────────────── */
  var session;
  try {
    session = await requireTeacher();
  } catch (e) {
    window.location.href = "login.html";
    return;
  }

  /* ── Show teacher info in sidebar ─────────────────────────── */
  document.getElementById("userName").textContent   = session.name;
  document.getElementById("userRole").textContent   = "Teacher";
  document.getElementById("userAvatar").textContent = session.name.charAt(0).toUpperCase();

  /* ── Logout ────────────────────────────────────────────────── */
  document.getElementById("logoutBtn").addEventListener("click", firebaseLogout);

  /* ── Mobile sidebar ─────────────────────────────────────────── */
  var sidebar  = document.getElementById("sidebar");
  var overlay  = document.getElementById("sidebarOverlay");
  document.getElementById("menuBtn").addEventListener("click",      function () { sidebar.classList.add("open");    overlay.classList.add("show"); });
  document.getElementById("sidebarClose").addEventListener("click", function () { sidebar.classList.remove("open"); overlay.classList.remove("show"); });
  overlay.addEventListener("click",                                 function () { sidebar.classList.remove("open"); overlay.classList.remove("show"); });

  /* ── Load all content ──────────────────────────────────────── */
  loadMaterials("notes");
  loadMaterials("syllabus");
  loadMaterials("papers");
  loadNotices();

  /* ================================================================
     SECTION A: ADD STUDY MATERIAL (paste Google Drive / OneDrive link)
     ================================================================ */

  var uploadForm   = document.getElementById("uploadForm");
  var uploadStatus = document.getElementById("uploadStatus");

  uploadForm.addEventListener("submit", async function (e) {
    e.preventDefault();

    var title    = document.getElementById("uploadTitle").value.trim();
    var course   = document.getElementById("uploadCourse").value;
    var subject  = document.getElementById("uploadSubject").value.trim();
    var type     = document.getElementById("uploadType").value;
    var rawLink  = document.getElementById("uploadLink").value.trim();
    var semester = document.getElementById("uploadSemester").value;

    /* ── Validation ────────────────────────────────────────────── */
    if (!title)    { showStatus(uploadStatus, "Please enter a title.",        "error"); return; }
    if (!subject)  { showStatus(uploadStatus, "Please enter a subject name.", "error"); return; }
    if (!rawLink)  { showStatus(uploadStatus, "Please paste a Google Drive or OneDrive link.", "error"); return; }
    if (!semester) { showStatus(uploadStatus, "Please select a semester.",    "error"); return; }

    /* ADDED: Validate that the link is from Google Drive or OneDrive only */
    if (!isValidPDFLink(rawLink)) {
      showStatus(
        uploadStatus,
        "❌ Only Google Drive or OneDrive PDF links are allowed. Please paste a valid link.",
        "error"
      );
      return;
    }

    var submitBtn = uploadForm.querySelector(".upload-submit-btn");
    submitBtn.disabled    = true;
    submitBtn.textContent = "Saving…";
    showStatus(uploadStatus, "Saving to database…", "info");

    try {
      /* Convert Google Drive share link → direct preview URL */
      var fileUrl = convertGoogleDriveLink(rawLink);

      /* Save to Firestore */
      await addDoc(collection(db, "materials"), {
        title:       title,
        course:      course,
        subject:     subject,
        type:        type,       /* "notes" | "syllabus" | "papers" */
        semester:    semester,   /* "Semester 1" … "Semester 6" */
        fileUrl:     fileUrl,
        fileName:    title + ".pdf",
        uploadedBy:  session.name,
        uploadedAt:  serverTimestamp()
      });

      showStatus(uploadStatus, "✅ Material saved! Students can now see it.", "success");
      uploadForm.reset();
      loadMaterials(type);

    } catch (err) {
      showStatus(uploadStatus, "❌ Error saving: " + err.message, "error");
      console.error(err);
    }

    submitBtn.disabled    = false;
    submitBtn.textContent = "💾 Save Material";
  });

  /* ── Load and display materials for one type ─────────────────── */
  async function loadMaterials(type) {
    var listIds  = { notes: "notesList",    syllabus: "syllabusList", papers: "papersList"  };
    var countIds = { notes: "notesCount",   syllabus: "syllabusCount", papers: "papersCount" };

    var container = document.getElementById(listIds[type]);
    var countEl   = document.getElementById(countIds[type]);

    container.innerHTML = '<div class="list-loading">Loading…</div>';

    try {
      var q        = query(collection(db, "materials"), orderBy("uploadedAt", "desc"));
      var snapshot = await getDocs(q);

      var items = [];
      snapshot.forEach(function (docSnap) {
        var data = docSnap.data();
        if (data.type === type) {
          items.push({ id: docSnap.id, ...data });
        }
      });

      countEl.textContent = items.length + " item" + (items.length !== 1 ? "s" : "");

      if (items.length === 0) {
        container.innerHTML =
          '<div class="empty-state">' +
          '  <div class="empty-icon">📂</div>' +
          '  <p>No ' + type + ' added yet. Use the "Add Material" tab.</p>' +
          '</div>';
        return;
      }

      container.innerHTML = "";
      items.forEach(function (item) {
        /* Show semester next to the course badge */
        var semLabel = item.semester ? " · " + item.semester : "";

        var div = document.createElement("div");
        div.className = "admin-row";
        div.innerHTML =
          '<div class="admin-row-info">' +
          '  <span class="admin-badge">' + item.course + '</span>' +
          '  <div class="admin-row-title">' + item.title + '</div>' +
          '  <div class="admin-row-sub">📘 ' + item.subject + semLabel + ' &bull; 👤 ' + (item.uploadedBy || "Teacher") + '</div>' +
          '</div>' +
          '<div class="admin-row-actions">' +
          '  <a href="' + item.fileUrl + '" target="_blank" class="btn-view-sm">👁 View</a>' +
          '  <button class="btn-del" data-id="' + item.id + '">🗑️</button>' +
          '</div>';

        /* Delete button — requires double-click confirmation */
        div.querySelector(".btn-del").addEventListener("click", function () {
          if (!this.classList.contains("confirming")) {
            this.classList.add("confirming");
            this.textContent = "Confirm?";
            var self = this;
            setTimeout(function () {
              self.classList.remove("confirming");
              self.textContent = "🗑️";
            }, 4000);
            return;
          }
          deleteMaterial(item.id, type);
        });

        container.appendChild(div);
      });

    } catch (err) {
      container.innerHTML = '<div class="error-state">❌ Error loading: ' + err.message + '</div>';
    }
  }

  async function deleteMaterial(docId, type) {
    try {
      await deleteDoc(doc(db, "materials", docId));
      loadMaterials(type);
    } catch (err) {
      alert("Delete failed: " + err.message);
    }
  }

  /* ================================================================
     SECTION B: NOTICE BOARD
     ================================================================ */

  var noticeForm   = document.getElementById("noticeForm");
  var noticeStatus = document.getElementById("noticeStatus");

  if (!noticeForm) {
    console.error("Notice form not found in HTML. Make sure teacher.html is the latest version.");
    return;
  }

  noticeForm.addEventListener("submit", async function (e) {
    e.preventDefault();

    var title         = document.getElementById("noticeTitle").value.trim();
    var description   = document.getElementById("noticeDesc").value.trim();
    var noticeLinkEl  = document.getElementById("noticeLink");
    var rawLink       = noticeLinkEl ? noticeLinkEl.value.trim() : "";

    if (!title)       { showStatus(noticeStatus, "Please enter a notice title.",       "error"); return; }
    if (!description) { showStatus(noticeStatus, "Please enter a notice description.", "error"); return; }

    /* ADDED: If a link is provided, validate it (Google Drive or OneDrive only) */
    if (rawLink && !isValidPDFLink(rawLink)) {
      showStatus(
        noticeStatus,
        "❌ Only Google Drive or OneDrive links are allowed for attachments.",
        "error"
      );
      return;
    }

    var noticeSubmitBtn = noticeForm.querySelector(".upload-submit-btn");
    noticeSubmitBtn.disabled    = true;
    noticeSubmitBtn.textContent = "Posting…";
    showStatus(noticeStatus, "Posting notice…", "info");

    try {
      var fileUrl  = rawLink ? convertGoogleDriveLink(rawLink) : null;
      var fileName = rawLink ? "Attachment" : null;

      await addDoc(collection(db, "notices"), {
        title:       title,
        description: description,
        fileUrl:     fileUrl,
        fileName:    fileName,
        postedBy:    session.name,
        postedAt:    serverTimestamp()
      });

      showStatus(noticeStatus, "✅ Notice posted! Students can see it now.", "success");
      noticeForm.reset();
      loadNotices();

    } catch (err) {
      showStatus(noticeStatus, "❌ Error posting: " + err.message, "error");
      console.error(err);
    }

    noticeSubmitBtn.disabled    = false;
    noticeSubmitBtn.textContent = "📢 Post Notice";
  });

  /* ── Load and display posted notices ────────────────────────── */
  async function loadNotices() {
    var container = document.getElementById("noticesList");
    var countEl   = document.getElementById("noticesCount");

    if (!container) return;
    container.innerHTML = '<div class="list-loading">Loading notices…</div>';

    try {
      var q        = query(collection(db, "notices"), orderBy("postedAt", "desc"));
      var snapshot = await getDocs(q);

      var notices = [];
      snapshot.forEach(function (docSnap) {
        notices.push({ id: docSnap.id, ...docSnap.data() });
      });

      countEl.textContent = notices.length + " notice" + (notices.length !== 1 ? "s" : "");

      if (notices.length === 0) {
        container.innerHTML =
          '<div class="empty-state">' +
          '  <div class="empty-icon">📢</div>' +
          '  <p>No notices posted yet. Use the form above to post one.</p>' +
          '</div>';
        return;
      }

      container.innerHTML = "";
      notices.forEach(function (notice) {
        var dateStr = notice.postedAt
          ? new Date(notice.postedAt.toDate()).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
          : "Just now";

        var attachHtml = "";
        if (notice.fileUrl) {
          attachHtml = ' &bull; 📎 <a href="' + notice.fileUrl + '" target="_blank" style="color:var(--primary)">View Attachment</a>';
        }

        var div = document.createElement("div");
        div.className = "admin-row";
        div.innerHTML =
          '<div class="admin-row-info">' +
          '  <span class="admin-badge" style="background:rgba(245,158,11,0.15);color:#f59e0b">📢 Notice</span>' +
          '  <div class="admin-row-title">' + notice.title + '</div>' +
          '  <div class="admin-row-sub">' + (notice.description || "").substring(0, 80) + ((notice.description || "").length > 80 ? "…" : "") + '</div>' +
          '  <div class="admin-row-sub">📅 ' + dateStr + ' &bull; 👤 ' + (notice.postedBy || "Teacher") + attachHtml + '</div>' +
          '</div>' +
          '<div class="admin-row-actions">' +
          (notice.fileUrl ? '<a href="' + notice.fileUrl + '" target="_blank" class="btn-view-sm">👁</a>' : "") +
          '  <button class="btn-del" data-id="' + notice.id + '">🗑️</button>' +
          '</div>';

        div.querySelector(".btn-del").addEventListener("click", function () {
          if (!this.classList.contains("confirming")) {
            this.classList.add("confirming");
            this.textContent = "Confirm?";
            var self = this;
            setTimeout(function () {
              self.classList.remove("confirming");
              self.textContent = "🗑️";
            }, 4000);
            return;
          }
          deleteNotice(notice.id);
        });

        container.appendChild(div);
      });

    } catch (err) {
      container.innerHTML = '<div class="error-state">❌ Error loading notices: ' + err.message + '</div>';
    }
  }

  async function deleteNotice(docId) {
    try {
      await deleteDoc(doc(db, "notices", docId));
      loadNotices();
    } catch (err) {
      alert("Delete failed: " + err.message);
    }
  }

});

/* ================================================================
   HELPER: Convert Google Drive share link → direct preview URL
   Input:  https://drive.google.com/file/d/FILE_ID/view?usp=sharing
   Output: https://drive.google.com/file/d/FILE_ID/preview
   OneDrive and non-Google-Drive links are returned unchanged.
   ================================================================ */
function convertGoogleDriveLink(url) {
  var match = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return "https://drive.google.com/file/d/" + match[1] + "/preview";
  }
  return url;
}

/* ── Shared status message helper ────────────────────────────── */
function showStatus(el, msg, type) {
  if (!el) return;
  el.textContent   = msg;
  el.style.display = "block";
  el.className     = "upload-status " + type; /* success | error | info */
}
