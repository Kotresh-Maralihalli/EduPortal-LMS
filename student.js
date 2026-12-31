/* ================================================================
   student.js — Student content browser
   ================================================================
   Students can:
     - View all uploaded PDFs (Notes, Syllabus, Question Papers)
     - Filter by Course AND Semester
     - Search by title or subject
     - View PDF in browser (new tab)
     - Download PDF

   Also loads the Notice Board from Firestore.
   ================================================================ */

import { db } from "./firebase-config.js";
import { requireAuth, firebaseLogout } from "./auth-guard.js";
import {
  collection, getDocs, query, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

document.addEventListener("DOMContentLoaded", async function () {

  /* ── Step 1: Verify user is logged in ───────────────────────── */
  var session = await requireAuth();

  /* ── Step 2: Show user info in sidebar ─────────────────────── */
  document.getElementById("userName").textContent   = session.name;
  document.getElementById("userRole").textContent   = session.role;
  document.getElementById("userAvatar").textContent = session.name.charAt(0).toUpperCase();

  /* Show "Teacher Panel" nav link if user is teacher or admin */
  var teacherNav = document.getElementById("teacherNavItem");
  if (teacherNav && (session.role === "teacher" || session.role === "admin")) {
    teacherNav.style.display = "flex";
  }

  /* ── Step 3: Logout button ──────────────────────────────────── */
  document.getElementById("logoutBtn").addEventListener("click", firebaseLogout);

  /* ── Step 4: Mobile sidebar ─────────────────────────────────── */
  var sidebar  = document.getElementById("sidebar");
  var overlay  = document.getElementById("sidebarOverlay");
  var menuBtn  = document.getElementById("menuBtn");
  var closeBtn = document.getElementById("sidebarClose");

  menuBtn.addEventListener("click",  function () { sidebar.classList.add("open");    overlay.classList.add("show"); });
  closeBtn.addEventListener("click", function () { sidebar.classList.remove("open"); overlay.classList.remove("show"); });
  overlay.addEventListener("click",  function () { sidebar.classList.remove("open"); overlay.classList.remove("show"); });

  /* ── Step 5: Tab switching ──────────────────────────────────── */
  var tabBtns   = document.querySelectorAll(".tab-btn");
  var tabPanels = document.querySelectorAll(".tab-panel");

  tabBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      tabBtns.forEach(function (b)   { b.classList.remove("active"); });
      tabPanels.forEach(function (p) { p.classList.remove("active"); });
      btn.classList.add("active");
      var panel = document.getElementById("panel-" + btn.dataset.tab);
      if (panel) panel.classList.add("active");
    });
  });

  /* ── Step 6: Load all materials from Firestore ──────────────── */
  var allMaterials = [];

  async function loadAllMaterials() {
    try {
      var q        = query(collection(db, "materials"), orderBy("uploadedAt", "desc"));
      var snapshot = await getDocs(q);
      allMaterials = [];
      snapshot.forEach(function (docSnap) {
        allMaterials.push({ id: docSnap.id, ...docSnap.data() });
      });

      /* Render all three content types */
      renderMaterials("notes");
      renderMaterials("syllabus");
      renderMaterials("papers");

    } catch (err) {
      console.error("Error loading materials:", err);
      ["notesList", "syllabusList", "papersList"].forEach(function (id) {
        document.getElementById(id).innerHTML =
          '<div class="error-state">Error loading content. Please refresh the page.</div>';
      });
    }
  }

  /* ── Render materials for a specific type ──────────────────── */
  function renderMaterials(type) {
    var listIds = {
      notes:    "notesList",
      syllabus: "syllabusList",
      papers:   "papersList"
    };

    var container = document.getElementById(listIds[type]);
    container.innerHTML = "";

    /* Get current filter values */
    var selectedCourse   = document.getElementById("courseFilter").value;
    var selectedSemester = document.getElementById("semesterFilter").value;
    var searchQuery      = document.getElementById("searchInput").value.toLowerCase().trim();

    /* Start with all items of this type */
    var items = allMaterials.filter(function (item) {
      return item.type === type;
    });

    /* Filter by course if one is selected */
    if (selectedCourse) {
      items = items.filter(function (item) {
        return item.course === selectedCourse;
      });
    }

    /* Filter by semester if one is selected */
    if (selectedSemester) {
      items = items.filter(function (item) {
        return item.semester === selectedSemester;
      });
    }

    /* Filter by search query (title or subject) */
    if (searchQuery) {
      items = items.filter(function (item) {
        return (item.title  || "").toLowerCase().includes(searchQuery) ||
               (item.subject || "").toLowerCase().includes(searchQuery);
      });
    }

    /* ── Empty state ─────────────────────────────────────────── */
    if (items.length === 0) {
      var filterDesc = "";
      if (selectedCourse && selectedSemester) {
        filterDesc = " for " + selectedCourse + " — " + selectedSemester;
      } else if (selectedCourse) {
        filterDesc = " for " + selectedCourse;
      } else if (selectedSemester) {
        filterDesc = " for " + selectedSemester;
      }

      container.innerHTML =
        '<div class="empty-state">' +
        '  <div class="empty-icon">📂</div>' +
        '  <p>No ' + type + ' found' + filterDesc + '.</p>' +
        (selectedSemester
          ? '<p style="font-size:0.8rem;margin-top:8px;color:var(--text3)">Try selecting a different semester or "All Semesters".</p>'
          : "") +
        '</div>';
      return;
    }

    /* ── Build PDF cards ─────────────────────────────────────── */
    items.forEach(function (item) {
      /* Show semester badge if it exists on the item */
      var semesterBadge = "";
      if (item.semester) {
        semesterBadge =
          '<span style="' +
          'display:inline-block;padding:2px 8px;border-radius:6px;' +
          'font-size:0.72rem;font-weight:700;' +
          'background:rgba(34,197,94,0.15);color:#22c55e;' +
          '">' + item.semester + '</span>';
      }

      var card = document.createElement("div");
      card.className = "pdf-card";
      card.innerHTML =
        '<div class="pdf-card-icon">📄</div>' +
        '<div class="pdf-card-info">' +
        '  <div class="pdf-card-title">' + item.title + '</div>' +
        '  <div class="pdf-card-meta">' +
        '    <span class="admin-badge">' + item.course + '</span>' +
             semesterBadge +
        '    <span class="pdf-subject">📘 ' + (item.subject || "") + '</span>' +
        '  </div>' +
        '  <div class="pdf-card-date">Added by ' + (item.uploadedBy || "Teacher") + '</div>' +
        '</div>' +
        '<div class="pdf-card-actions">' +
        '  <a href="' + item.fileUrl + '" target="_blank" class="btn-view">👁 View PDF</a>' +
        '  <a href="' + item.fileUrl + '" target="_blank" class="btn-download-pdf">⬇ Open / Download</a>' +
        '</div>';

      container.appendChild(card);
    });
  }

  /* ── Filter controls ──────────────────────────────────────────
     Re-render all types whenever any filter changes.
     ─────────────────────────────────────────────────────────── */
  var courseFilter   = document.getElementById("courseFilter");
  var semesterFilter = document.getElementById("semesterFilter");
  var searchInput    = document.getElementById("searchInput");

  courseFilter.addEventListener("change", function () {
    renderMaterials("notes");
    renderMaterials("syllabus");
    renderMaterials("papers");
  });

  semesterFilter.addEventListener("change", function () {
    renderMaterials("notes");
    renderMaterials("syllabus");
    renderMaterials("papers");
  });

  searchInput.addEventListener("input", function () {
    renderMaterials("notes");
    renderMaterials("syllabus");
    renderMaterials("papers");
  });

  /* ── Step 7: Load notice board ────────────────────────────────── */
  async function loadNotices() {
    var container = document.getElementById("noticeBoard");
    container.innerHTML = '<div class="list-loading">Loading notices…</div>';

    try {
      var q        = query(collection(db, "notices"), orderBy("postedAt", "desc"));
      var snapshot = await getDocs(q);

      var notices = [];
      snapshot.forEach(function (docSnap) {
        notices.push({ id: docSnap.id, ...docSnap.data() });
      });

      if (notices.length === 0) {
        container.innerHTML =
          '<div class="empty-state">' +
          '  <div class="empty-icon">📢</div>' +
          '  <p>No notices posted yet. Check back later.</p>' +
          '</div>';
        return;
      }

      container.innerHTML = "";
      notices.forEach(function (notice) {
        /* Format date */
        var dateStr = notice.postedAt
          ? new Date(notice.postedAt.toDate()).toLocaleDateString("en-IN", {
              day: "2-digit", month: "short", year: "numeric"
            })
          : "Recently";

        /* Build attachment buttons if a file is attached */
        var attachmentHtml = "";
        if (notice.fileUrl) {
          attachmentHtml =
            '<div class="notice-attachment">' +
            '  <a href="' + notice.fileUrl + '" target="_blank" class="btn-view" style="display:inline-flex;gap:6px">📎 View Attachment</a>' +
            '  <a href="' + notice.fileUrl + '" download="' + (notice.fileName || "attachment") + '" class="btn-download-pdf" style="display:inline-flex;gap:6px">⬇ Download</a>' +
            '</div>';
        }

        var div = document.createElement("div");
        div.className = "notice-card";
        div.innerHTML =
          '<div class="notice-header">' +
          '  <div class="notice-icon">📢</div>' +
          '  <div class="notice-title-wrap">' +
          '    <div class="notice-title">' + notice.title + '</div>' +
          '    <div class="notice-date">📅 ' + dateStr + ' &bull; Posted by ' + (notice.postedBy || "Teacher") + '</div>' +
          '  </div>' +
          '</div>' +
          '<div class="notice-desc">' + (notice.description || "") + '</div>' +
          attachmentHtml;

        container.appendChild(div);
      });

    } catch (err) {
      container.innerHTML = '<div class="error-state">Error loading notices. Please refresh.</div>';
    }
  }

  /* ── Initial load ────────────────────────────────────────────── */
  loadAllMaterials();
  loadNotices();

});
