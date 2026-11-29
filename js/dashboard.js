import { auth, db } from "./firebase.js";

import {
  uploadFileToStorage,
  downloadFileFromStorage,
  deleteFileFromStorage,
  getPublicFileShareUrl,
  downloadPdfFromStorage,
  deletePdfFromStorage,
  getPublicPdfUrl,
} from "./drive.js";

import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// ======================================
// LIVE DATE AND TIME (INDIA)
// ======================================

let mdlClockInterval = null;

function showLiveDateTime() {
  const userEmailElement = document.getElementById("userEmail");

  if (!userEmailElement) return;

  let dateTimeBox = document.getElementById("mdlLiveDateTime");

  if (!dateTimeBox) {
    dateTimeBox = document.createElement("div");
    dateTimeBox.id = "mdlLiveDateTime";

    dateTimeBox.style.cssText = `
      font-size:16px;
      font-weight:700;
      color:#493477;
      background:#f1efff;
      padding:12px 16px;
      border-radius:12px;
      margin-bottom:12px;
      display:inline-block;
      line-height:1.6;
    `;

    userEmailElement.parentNode.insertBefore(dateTimeBox, userEmailElement);
  }

  function updateClock() {
    const now = new Date();

    const date = new Intl.DateTimeFormat("hi-IN", {
      timeZone: "Asia/Kolkata",
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(now);

    const time = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(now);

    dateTimeBox.textContent = `📅 ${date} | 🕒 ${time}`;
  }

  updateClock();

  if (mdlClockInterval === null) {
    mdlClockInterval = setInterval(updateClock, 1000);
  }
}

// ======================================
// SHOW LIVE CLOCK
// ======================================

showLiveDateTime();
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  doc,
  deleteDoc,
  writeBatch,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ==========================================
// 1. HTML ELEMENTS
// ==========================================

const dashboardContent = document.getElementById("dashboardContent");
const userEmail = document.getElementById("userEmail");
const logoutButton = document.getElementById("logoutButton");

const originalBtn = document.getElementById("originalBtn");
const subjectBtn = document.getElementById("subjectBtn");

const folderHeading = document.getElementById("folderHeading");
const folderList = document.getElementById("folderList");
const newFolderName = document.getElementById("newFolderName");
const createFolderBtn = document.getElementById("createFolderBtn");
const folderMessage = document.getElementById("folderMessage");

const uploadPdfBtn = document.getElementById("uploadPdfBtn");
const pdfFileInput = document.getElementById("pdfFile");
const uploadMessage = document.getElementById("uploadMessage");
const pdfList = document.getElementById("pdfList");

// ==========================================
// 2. GLOBAL VARIABLES
// ==========================================

let currentUser = null;
let currentLibrary = "original";

let selectedFolderId = null;
let currentParentFolderId = null;
let currentFolderPath = [];

let libraryFoldersCache = [];

let currentPdfDocument = null;
let currentPdfScale = 1;
let pdfResizeHandler = null;
let pdfRenderTasks = [];
let pdfRenderVersion = 0;
let isPdfRendering = false;

// ==========================================
// 3. BREADCRUMB NAVIGATION
// ==========================================

const breadcrumbNav = document.createElement("nav");

breadcrumbNav.id = "mdlBreadcrumb";
breadcrumbNav.setAttribute("aria-label", "Folder navigation");

breadcrumbNav.style.cssText = `
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:8px;
  margin:14px 0;
  padding:12px 15px;
  background:#eef2ff;
  border:1px solid #c7d2fe;
  border-radius:12px;
  font-size:14px;
`;

if (folderHeading) {
  folderHeading.insertAdjacentElement("afterend", breadcrumbNav);
}

// ==========================================
// 4. PDF VIEWER CONTAINER
// ==========================================

const pdfViewer = document.createElement("div");

pdfViewer.id = "pdfViewer";
pdfViewer.style.display = "none";
pdfViewer.style.width = "100%";

if (pdfList) {
  pdfList.insertAdjacentElement("afterend", pdfViewer);
}

// ==========================================
// FILE EXPLORER - SINGLE CLEAN VERSION
// ==========================================

// Main Explorer
const folderExplorer = document.createElement("section");
folderExplorer.id = "mdlFolderExplorer";
folderExplorer.style.display = "none";

// Toolbar
const explorerToolbar = document.createElement("div");
explorerToolbar.className = "mdl-explorer-toolbar";

// Back button
const explorerBackButton = document.createElement("button");
explorerBackButton.type = "button";
explorerBackButton.className = "mdl-explorer-back";
explorerBackButton.textContent = "← Back";

// Title
const explorerTitle = document.createElement("h2");
explorerTitle.className = "mdl-explorer-title";
explorerTitle.textContent = "File Explorer";

// Home button
const explorerHomeButton = document.createElement("button");
explorerHomeButton.type = "button";
explorerHomeButton.className = "mdl-explorer-home";
explorerHomeButton.textContent = "🏠 Home";

// Mobile three-dot button
const explorerMoreButton = document.createElement("button");
explorerMoreButton.type = "button";
explorerMoreButton.className = "mdl-explorer-more";
explorerMoreButton.textContent = "⋮";
explorerMoreButton.title = "More Options";

// ==========================================
// EXPLORER CONTEXT MENU
// ==========================================

folderExplorer.style.position = "relative";

const explorerContextMenu = document.createElement("div");
explorerContextMenu.className = "mdl-explorer-context-menu";
explorerContextMenu.hidden = true;

const addFilesOption = document.createElement("button");
addFilesOption.type = "button";
addFilesOption.textContent = "📤 Add Files";

const newFolderOption = document.createElement("button");
newFolderOption.type = "button";
newFolderOption.textContent = "📁 New Folder";

explorerContextMenu.append(addFilesOption, newFolderOption);
// Explorer content - initialize BEFORE using it
const explorerContent = document.createElement("div");
explorerContent.id = "mdlExplorerContent";
explorerContent.className = "mdl-explorer-content";

// ==========================================
// EXPLORER SEARCH BAR
// ==========================================

let explorerSearchTerm = "";

const explorerSearchInput = document.createElement("input");

explorerSearchInput.type = "search";
explorerSearchInput.className = "mdl-explorer-search";
explorerSearchInput.placeholder = "🔍 Search files and folders...";
explorerSearchInput.setAttribute("aria-label", "Search files and folders");

explorerSearchInput.addEventListener("input", async () => {
  explorerSearchTerm = explorerSearchInput.value.trim().toLowerCase();

  await loadFolders();

  if (selectedFolderId) {
    await loadPdfs();
  }
});

explorerContent.appendChild(explorerSearchInput);

// Section headings
const explorerFoldersHeading = document.createElement("h3");
explorerFoldersHeading.className = "mdl-explorer-section-title";
explorerFoldersHeading.textContent = "📁 Folders";

const explorerFilesHeading = document.createElement("h3");
explorerFilesHeading.className = "mdl-explorer-section-title";
explorerFilesHeading.textContent = "📄 Files";

// Assemble Explorer
explorerToolbar.append(
  explorerBackButton,
  explorerTitle,
  explorerHomeButton,
  explorerMoreButton,
);

folderExplorer.append(explorerToolbar, explorerContextMenu, explorerContent);

// Elements to display inside Explorer
const explorerElements = [breadcrumbNav, folderList, pdfList, pdfViewer].filter(
  Boolean,
);

// Original element positions
const explorerPlaceholders = new Map();
let dashboardDisplayStates = new Map();

// ==========================================
// MOVE ELEMENTS INTO EXPLORER
// ==========================================

function moveIntoExplorer(element) {
  if (!element || explorerPlaceholders.has(element)) return;

  const parent = element.parentNode;
  if (!parent) return;

  const placeholder = document.createComment(
    "Original position of " + (element.id || element.tagName),
  );

  parent.insertBefore(placeholder, element);

  explorerPlaceholders.set(element, {
    parent,
    placeholder,
  });

  explorerContent.appendChild(element);
}

// ==========================================
// OPEN EXPLORER
// ==========================================

function openFolderExplorer() {
  if (!dashboardContent) return;

  if (!folderExplorer.isConnected) {
    dashboardDisplayStates = new Map();

    Array.from(dashboardContent.children).forEach((element) => {
      dashboardDisplayStates.set(element, element.style.display);
      element.style.display = "none";
    });

    dashboardContent.appendChild(folderExplorer);
  }

  folderExplorer.style.display = "block";

  // Move existing elements into Explorer
  explorerElements.forEach(moveIntoExplorer);

  // Add headings
  if (
    folderList &&
    folderList.parentNode === explorerContent &&
    !explorerFoldersHeading.isConnected
  ) {
    explorerContent.insertBefore(explorerFoldersHeading, folderList);
  }

  if (
    pdfList &&
    pdfList.parentNode === explorerContent &&
    !explorerFilesHeading.isConnected
  ) {
    explorerContent.insertBefore(explorerFilesHeading, pdfList);
  }

  // Current folder title
  const currentFolder = libraryFoldersCache.find(
    (folder) => folder.id === currentParentFolderId,
  );

  explorerTitle.textContent = currentFolder
    ? "📁 " + currentFolder.name
    : "File Explorer";

  explorerContextMenu.hidden = true;

  document.body.classList.add("mdl-explorer-active");
}

// ==========================================
// CLOSE EXPLORER
// ==========================================

function closeFolderExplorer() {
  if (!folderExplorer.isConnected) return;

  closePdfViewer();

  // Restore elements to original positions
  explorerElements.forEach((element) => {
    const saved = explorerPlaceholders.get(element);

    if (!saved || !saved.placeholder.parentNode) return;

    saved.parent.insertBefore(element, saved.placeholder.nextSibling);

    saved.placeholder.remove();
    explorerPlaceholders.delete(element);
  });

  explorerFoldersHeading.remove();
  explorerFilesHeading.remove();

  folderExplorer.remove();

  // Restore dashboard visibility
  dashboardDisplayStates.forEach((display, element) => {
    element.style.display = display;
  });

  dashboardDisplayStates.clear();

  explorerContextMenu.hidden = true;

  document.body.classList.remove("mdl-explorer-active");
}

// ==========================================
// CREATE SUBFOLDER
// ==========================================

async function createExplorerFolder() {
  explorerContextMenu.hidden = true;

  if (!isOwner()) {
    alert("केवल Owner नया Folder बना सकता है।");
    return;
  }

  if (!currentUser || !currentParentFolderId) {
    alert("पहले कोई Parent Folder खोलें।");
    return;
  }

  const folderName = prompt("नए Subfolder का नाम लिखें:");

  if (folderName === null) return;

  const name = folderName.trim().replace(/\s+/g, " ");

  if (!name) {
    alert("Folder का नाम खाली नहीं हो सकता।");
    return;
  }

  try {
    const existingQuery = query(
      folderCollection(),
      where("library", "==", currentLibrary),
    );

    const snapshot = await getDocs(existingQuery);

    const duplicate = snapshot.docs.some((item) => {
      const data = item.data();

      return (
        (data.parentId || null) === currentParentFolderId &&
        normalizeFolderName(data.name) === normalizeFolderName(name)
      );
    });

    if (duplicate) {
      alert("इस नाम का Folder पहले से मौजूद है।");
      return;
    }

    await addDoc(folderCollection(), {
      name,
      library: currentLibrary,
      parentId: currentParentFolderId,
      createdAt: serverTimestamp(),
    });

    await loadFolders();

    alert("✓ नया Subfolder बन गया: " + name);
  } catch (error) {
    console.error("New Folder Error:", error);
    alert("Folder नहीं बना: " + error.message);
  }
}

// ==========================================
// EXPLORER MENU - MOBILE + PC
// ==========================================

// Close Explorer menu
function closeExplorerMenu() {
  explorerContextMenu.hidden = true;
}

// Open / Close Mobile Three Dot Menu
explorerMoreButton.addEventListener("click", (event) => {
  event.stopPropagation();

  const willOpen = explorerContextMenu.hidden;

  closeExplorerMenu();

  if (willOpen) {
    explorerContextMenu.style.left = "auto";
    explorerContextMenu.style.top = "auto";
    explorerContextMenu.style.right = "10px";
    explorerContextMenu.style.position = "absolute";

    explorerContextMenu.hidden = false;
  }
});

// New Folder
newFolderOption.addEventListener("click", async (event) => {
  event.stopPropagation();

  closeExplorerMenu();

  await createExplorerFolder();
});

// Add Files
addFilesOption.addEventListener("click", async (event) => {
  event.stopPropagation();

  closeExplorerMenu();

  if (!currentParentFolderId) {
    alert("पहले कोई Folder खोलें।");
    return;
  }

  await addFilesToFolder(currentParentFolderId);
});

// ==========================================
// PC RIGHT CLICK MENU
// ==========================================

explorerContent.addEventListener("contextmenu", (event) => {
  if (!folderExplorer.isConnected) return;

  const target = event.target;

  // Folder और File पर अपना Right Click Menu न दिखाएँ
  if (target.closest(".mdl-folder-card") || target.closest("#pdfList .item")) {
    return;
  }

  event.preventDefault();

  const rect = folderExplorer.getBoundingClientRect();

  const menuWidth = 200;
  const menuHeight = 110;

  const left = Math.max(
    5,
    Math.min(
      event.clientX - rect.left,
      folderExplorer.clientWidth - menuWidth - 5,
    ),
  );

  const top = Math.max(
    5,
    Math.min(
      event.clientY - rect.top,
      folderExplorer.clientHeight - menuHeight - 5,
    ),
  );

  explorerContextMenu.style.position = "absolute";
  explorerContextMenu.style.left = left + "px";
  explorerContextMenu.style.top = top + "px";
  explorerContextMenu.style.right = "auto";

  explorerContextMenu.hidden = false;
});

// ==========================================
// CLOSE MENU ON OUTSIDE CLICK
// ==========================================

document.addEventListener("click", (event) => {
  if (
    !explorerContextMenu.contains(event.target) &&
    event.target !== explorerMoreButton
  ) {
    closeExplorerMenu();
  }
});

// ==========================================
// CLOSE MENU ON ESCAPE
// ==========================================

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeExplorerMenu();
  }
});
// ==========================================
// BACK BUTTON
// ==========================================

explorerBackButton.addEventListener("click", async () => {
  const currentFolder = libraryFoldersCache.find(
    (folder) => folder.id === currentParentFolderId,
  );

  if (!currentFolder) {
    closeFolderExplorer();

    currentParentFolderId = null;
    selectedFolderId = null;
    currentFolderPath = [];

    await loadFolders();
    return;
  }

  await navigateToFolder(currentFolder.parentId || null);
});

// ==========================================
// HOME BUTTON
// ==========================================

explorerHomeButton.addEventListener("click", async () => {
  closeFolderExplorer();

  currentParentFolderId = null;
  selectedFolderId = null;
  currentFolderPath = [];

  await closePdfViewer();
  renderFolderBreadcrumb();
  await loadFolders();

  if (pdfList) {
    pdfList.innerHTML = "";
  }
});

const uploadProgress = document.createElement("progress");

uploadProgress.id = "mdlUploadProgress";
uploadProgress.max = 100;
uploadProgress.value = 0;

uploadProgress.style.cssText = `
  width:100%;
  height:12px;
  margin-top:12px;
  accent-color:#493477;
  display:none;
`;

const uploadProgressText = document.createElement("div");

uploadProgressText.id = "mdlUploadProgressText";

uploadProgressText.style.cssText = `
  font-size:13px;
  margin-top:6px;
  color:#64748b;
`;

if (uploadMessage) {
  uploadMessage.insertAdjacentElement("afterend", uploadProgress);
  uploadProgress.insertAdjacentElement("afterend", uploadProgressText);
}

// ==========================================
// 6. PDF.JS WORKER SETUP
// ==========================================

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// ==========================================
// 7. DEFAULT FOLDERS
// ==========================================

const originalFolders = [
  "ankit grewal",
  "crazy gk",
  "English Sanjeev thakur",
  "hindi",
  "math",
  "New folder",
  "parmar ssc",
  "print",
  "reasoning",
  "ssc english",
];

const subjectFolders = [
  "SSC CGL",
  "Haryana GK",
  "Maths",
  "Reasoning",
  "English",
  "General Awareness",
  "Hindi",
  "Previous Year Papers",
  "Handwritten Notes",
  "Other Subjects",
];

// ==========================================
// 8. FIRESTORE COLLECTIONS
// ==========================================

function folderCollection() {
  return collection(db, "libraryFolders");
}

function filesCollection() {
  return collection(db, "libraryFiles");
}

// ==========================================
// 9. OWNER PERMISSION
// ==========================================

const OWNER_UID = "FC413nhtBwPXVy9HDToqntLbCsg2";

function isOwner() {
  return currentUser?.uid === OWNER_UID;
}

// ==========================================
// 10. FOLDER NAME NORMALIZATION
// ==========================================

function normalizeFolderName(name) {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// ==========================================
// 11. FILE SIZE
// ==========================================

function formatFileSize(bytes) {
  const size = Number(bytes) || 0;

  if (size < 1024) return size + " B";

  if (size < 1024 * 1024) {
    return (size / 1024).toFixed(1) + " KB";
  }

  if (size < 1024 * 1024 * 1024) {
    return (size / (1024 * 1024)).toFixed(1) + " MB";
  }

  return (size / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

// ==========================================
// 12. PDF UPLOAD DATE
// ==========================================

function getUploadDate(file) {
  const value = file.createdAt;

  if (!value) return "Date unavailable";

  try {
    const date =
      typeof value.toDate === "function" ? value.toDate() : new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Date unavailable";
    }

    return date.toLocaleString("en-IN");
  } catch {
    return "Date unavailable";
  }
}

// ==========================================
// 13. PDF DETAILS
// ==========================================

function showPdfDetails(file) {
  const folder = libraryFoldersCache.find((item) => item.id === file.folderId);

  alert(
    "PDF DETAILS\n\n" +
      "Name: " +
      (file.name || "Unnamed PDF") +
      "\n" +
      "Size: " +
      formatFileSize(file.size) +
      "\n" +
      "Upload Date: " +
      getUploadDate(file) +
      "\n" +
      "Folder: " +
      (folder?.name || "Unknown") +
      "\n" +
      "Library: " +
      (folder?.library || file.library || "Unknown") +
      "\n" +
      "PDF ID: " +
      file.id,
  );
}

// ==========================================
// 14. FOLDER BREADCRUMB
// ==========================================

function renderFolderBreadcrumb() {
  if (!breadcrumbNav) return;

  breadcrumbNav.innerHTML = "";

  function addCrumb(label, folderId, isLast = false) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;

    button.style.cssText = `
      border:0;
      background:transparent;
      color:${isLast ? "#1e293b" : "#4f46e5"};
      font-weight:${isLast ? "700" : "600"};
      padding:3px;
      cursor:${isLast ? "default" : "pointer"};
      box-shadow:none;
    `;

    button.disabled = isLast;

    if (!isLast) {
      button.addEventListener("click", async () => {
        await navigateToFolder(folderId);
      });
    }

    breadcrumbNav.appendChild(button);
  }

  addCrumb("🏠 Home", null, currentParentFolderId === null);

  const path = [];

  const folderMap = new Map(
    libraryFoldersCache.map((folder) => [folder.id, folder]),
  );

  let id = currentParentFolderId;
  let safety = 0;

  while (id && safety < 100) {
    const folder = folderMap.get(id);

    if (!folder) break;

    path.unshift(folder);

    id = folder.parentId || null;
    safety++;
  }

  currentFolderPath = path.map((folder) => folder.id);

  path.forEach((folder, index) => {
    const separator = document.createElement("span");

    separator.textContent = "/";
    separator.style.color = "#94a3b8";

    breadcrumbNav.appendChild(separator);

    addCrumb(folder.name, folder.id, index === path.length - 1);
  });
}

// ==========================================
// 15. NAVIGATE BETWEEN FOLDERS
// ==========================================

async function navigateToFolder(folderId) {
  currentParentFolderId = folderId || null;
  selectedFolderId = folderId || null;

  if (currentParentFolderId) {
    openFolderExplorer();
  } else {
    closeFolderExplorer();
  }

  await closePdfViewer();

  renderFolderBreadcrumb();

  await loadFolders();

  if (selectedFolderId) {
    await loadPdfs();
  } else {
    pdfList.innerHTML = "<p>PDF देखने के लिए कोई Folder खोलें।</p>";
  }

  if (folderMessage) {
    folderMessage.textContent = "";
  }
}

// ==========================================
// 16. SUBJECT-WISE FOLDER IMAGES
// ==========================================

function getFolderImage(folderName) {
  const name = normalizeFolderName(folderName);

  const images = [
    {
      keys: ["math", "mathematics"],
      url: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=700",
    },
    {
      keys: ["reasoning"],
      url: "https://images.unsplash.com/photo-1509228468518-180dd4864904?w=700",
    },
    {
      keys: ["english"],
      url: "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=700",
    },
    {
      keys: ["hindi"],
      url: "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=700",
    },
    {
      keys: ["gk", "general awareness", "current affairs"],
      url: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=700",
    },
    {
      keys: ["haryana"],
      url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=700",
    },
    {
      keys: ["ssc", "previous year", "parmar", "crazy"],
      url: "https://images.unsplash.com/photo-1513258496099-48168024aec0?w=700",
    },
    {
      keys: ["handwritten", "notes", "print"],
      url: "https://images.unsplash.com/photo-1517842645767-c639042777db?w=700",
    },
    {
      keys: ["folder", "new folder"],
      url: "https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=700",
    },
  ];

  const match = images.find((item) =>
    item.keys.some((key) => name.includes(key)),
  );

  return match
    ? match.url
    : "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=700";
}

// ==========================================
// 17. REMOVE DUPLICATE FOLDERS SAFELY
// ==========================================

async function removeDuplicateFolders() {
  const foldersSnapshot = await getDocs(folderCollection());

  const allFolders = foldersSnapshot.docs.map((folderDoc) => ({
    id: folderDoc.id,
    ...folderDoc.data(),
  }));

  const groups = new Map();

  allFolders.forEach((folder) => {
    if (!folder.name || !["original", "subject"].includes(folder.library)) {
      return;
    }

    const key =
      folder.library +
      "|" +
      (folder.parentId || "ROOT") +
      "|" +
      normalizeFolderName(folder.name);

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(folder);
  });

  for (const [key, folders] of groups) {
    if (folders.length <= 1) continue;

    console.log("DUPLICATE GROUP:", key);

    const folderDetails = await Promise.all(
      folders.map(async (folder) => {
        const filesQuery = query(
          filesCollection(),
          where("folderId", "==", folder.id),
        );

        const childQuery = query(
          folderCollection(),
          where("parentId", "==", folder.id),
        );

        const [filesSnapshot, childrenSnapshot] = await Promise.all([
          getDocs(filesQuery),
          getDocs(childQuery),
        ]);

        return {
          ...folder,
          filesSnapshot,
          childrenSnapshot,
          fileCount: filesSnapshot.size,
          childCount: childrenSnapshot.size,
        };
      }),
    );

    // सबसे अधिक PDFs और Subfolders वाला Folder मुख्य बनेगा
    folderDetails.sort(
      (a, b) => b.fileCount + b.childCount - (a.fileCount + a.childCount),
    );

    const mainFolder = folderDetails[0];

    for (const duplicate of folderDetails.slice(1)) {
      // PDFs और Subfolders दोनों को सुरक्षित रखें
      const fileDocs = duplicate.filesSnapshot.docs;
      const childDocs = duplicate.childrenSnapshot.docs;

      const operations = [
        ...fileDocs.map((item) => ({
          ref: item.ref,
          data: {
            folderId: mainFolder.id,
            library: mainFolder.library,
            updatedAt: serverTimestamp(),
          },
        })),

        ...childDocs.map((item) => ({
          ref: item.ref,
          data: {
            parentId: mainFolder.id,
            library: mainFolder.library,
            updatedAt: serverTimestamp(),
          },
        })),
      ];

      for (let i = 0; i < operations.length; i += 450) {
        const batch = writeBatch(db);

        operations.slice(i, i + 450).forEach((operation) => {
          batch.update(operation.ref, operation.data);
        });

        await batch.commit();
      }

      // Data move होने के बाद ही duplicate folder delete होगा
      await deleteDoc(doc(db, "libraryFolders", duplicate.id));

      console.log("DUPLICATE REMOVED:", duplicate.id);
    }
  }

  console.log("DUPLICATE FOLDER CLEANUP COMPLETE");
}

// ==========================================
// 18. CREATE DEFAULT FOLDERS
// ==========================================

async function createDefaultFolders() {
  const snapshot = await getDocs(folderCollection());

  const existingFolders = new Set();

  snapshot.forEach((folderDoc) => {
    const folder = folderDoc.data();

    if (folder.name && folder.library && !folder.parentId) {
      existingFolders.add(
        folder.library + "|" + normalizeFolderName(folder.name),
      );
    }
  });

  const defaults = [
    ...originalFolders.map((name) => ({
      name,
      library: "original",
    })),

    ...subjectFolders.map((name) => ({
      name,
      library: "subject",
    })),
  ];

  for (const folder of defaults) {
    const key = folder.library + "|" + normalizeFolderName(folder.name);

    if (existingFolders.has(key)) continue;

    await addDoc(folderCollection(), {
      ...folder,
      parentId: null,
      createdAt: serverTimestamp(),
    });

    existingFolders.add(key);
  }
}

// ==========================================
// 19. RENAME FOLDER
// ==========================================

async function renameLibraryFolder(folderId, oldName) {
  if (!isOwner()) {
    alert("केवल Owner Folder Rename कर सकता है।");
    return;
  }

  const newName = prompt("नया Folder Name लिखें:", oldName);

  if (newName === null) return;

  const cleanName = newName.trim().replace(/\s+/g, " ");

  if (!cleanName) {
    alert("Folder का नाम खाली नहीं हो सकता।");
    return;
  }

  const targetFolder = libraryFoldersCache.find(
    (folder) => folder.id === folderId,
  );

  if (!targetFolder) {
    alert("Folder उपलब्ध नहीं है।");
    return;
  }

  const duplicate = libraryFoldersCache.some(
    (folder) =>
      folder.id !== folderId &&
      folder.library === targetFolder.library &&
      (folder.parentId || null) === (targetFolder.parentId || null) &&
      normalizeFolderName(folder.name) === normalizeFolderName(cleanName),
  );

  if (duplicate) {
    alert("इस नाम का Folder पहले से मौजूद है।");
    return;
  }

  try {
    await updateDoc(doc(db, "libraryFolders", folderId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });

    await loadFolders();

    if (folderMessage) {
      folderMessage.textContent = "Folder Rename हो गया: " + cleanName;
    }
  } catch (error) {
    console.error("Folder Rename Error:", error);
    alert("Rename Error: " + error.message);
  }
}

// ==========================================
// 20. DELETE EMPTY FOLDER
// ==========================================

async function deleteEmptyLibraryFolder(folderId, folderName) {
  if (!isOwner()) {
    alert("केवल Owner Folder Delete कर सकता है।");
    return;
  }

  const confirmed = confirm(
    `"${folderName}" Folder Delete करना चाहते हैं?\n\nकेवल खाली Folder Delete होगा।`,
  );

  if (!confirmed) return;

  try {
    // पहले PDF records जाँचें
    const filesQuery = query(
      filesCollection(),
      where("folderId", "==", folderId),
    );

    const filesSnapshot = await getDocs(filesQuery);

    if (!filesSnapshot.empty) {
      alert(
        "यह Folder खाली नहीं है।\n\n" +
          filesSnapshot.size +
          " PDFs मौजूद हैं।\n\nपहले PDFs को दूसरे Folder में Move करें।",
      );
      return;
    }

    // Subfolders जाँचें
    const childFoldersQuery = query(
      folderCollection(),
      where("parentId", "==", folderId),
    );

    const childFoldersSnapshot = await getDocs(childFoldersQuery);

    if (!childFoldersSnapshot.empty) {
      alert(
        "इस Folder में " +
          childFoldersSnapshot.size +
          " Subfolders मौजूद हैं।\nपहले Subfolders हटाएँ या खाली करें।",
      );
      return;
    }

    // अब Folder Delete करें
    await deleteDoc(doc(db, "libraryFolders", folderId));

    if (selectedFolderId === folderId) {
      selectedFolderId = null;
      currentParentFolderId = null;

      pdfList.innerHTML = "<p>PDF देखने के लिए कोई Folder खोलें।</p>";

      await closePdfViewer();
    }

    await loadFolders();

    if (folderMessage) {
      folderMessage.textContent = "✓ Empty Folder Delete हो गया।";
    }

    alert("✓ खाली Folder सफलतापूर्वक Delete हो गया।");
  } catch (error) {
    console.error("Folder Delete Error:", error);
    alert("Folder Delete Error:\n" + error.message);
  }
}

// ======================================
// UPLOAD ANY FILE TYPE TO ANY FOLDER
// ======================================

// ==========================================
// ADD ANY FILE TO CURRENT FOLDER
// ==========================================

async function addFilesToFolder(folderId) {
  if (!folderId) {
    alert("Folder select नहीं है।");
    return;
  }

  if (!isOwner()) {
    alert("केवल Owner files upload कर सकता है।");
    return;
  }

  const input = document.createElement("input");

  input.type = "file";
  input.multiple = true;
  input.accept = "*/*";

  input.addEventListener("change", async () => {
    const files = Array.from(input.files || []);

    if (!files.length) return;

    let successCount = 0;
    let failedCount = 0;

    for (const file of files) {
      try {
        const result = await uploadFileToStorage(file, folderId, (progress) => {
          console.log(`${file.name}: ${progress}%`);
        });

        await addDoc(filesCollection(), {
          name: file.name,
          fileName: file.name,
          folderId,

          storagePath: result.storagePath,
          publicId: result.publicId,

          size: file.size,
          type: file.type || "application/octet-stream",
          mimeType: result.mimeType,

          resourceType: result.resourceType,
          format: result.format || "",
          extension: result.extension || "",

          library: currentLibrary,
          createdAt: serverTimestamp(),
          uploadedAt: serverTimestamp(),
        });

        successCount++;
      } catch (error) {
        console.error("File Upload Error:", error);

        failedCount++;

        alert(`${file.name} Upload नहीं हुई:\n${error.message}`);
      }
    }

    alert(`Upload पूरी हुई!\n\nसफल: ${successCount}\nअसफल: ${failedCount}`);

    await loadFolders();

    if (selectedFolderId === folderId) {
      await loadPdfs();
    }
  });

  input.click();
}

async function loadFolders() {
  if (!folderList) return;

  folderList.innerHTML = "<p>Loading folders...</p>";

  if (folderMessage) {
    folderMessage.textContent = "";
  }

  try {
    const folderQuery = query(
      folderCollection(),
      where("library", "==", currentLibrary),
    );

    const snapshot = await getDocs(folderQuery);

    libraryFoldersCache = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    }));

    renderFolderBreadcrumb();

    const visibleFolders = libraryFoldersCache.filter((folder) => {
      const parentId = folder.parentId || null;

      const isCurrentFolder = parentId === currentParentFolderId;

      const folderName = (folder.name || "").toLowerCase();

      const matchesSearch =
        !explorerSearchTerm || folderName.includes(explorerSearchTerm);

      return isCurrentFolder && matchesSearch;
    });

    folderList.innerHTML = "";

    if (visibleFolders.length === 0) {
      folderList.innerHTML =
        currentParentFolderId === null
          ? "<p>अभी कोई Folder नहीं है।</p>"
          : "<p>इस Folder के अंदर कोई Subfolder नहीं है।</p>";
    }

    visibleFolders.forEach((folder) => {
      const folderId = folder.id;

      const card = document.createElement("div");
      card.className = "item mdl-folder-card";

      const image = document.createElement("img");
      image.className = "mdl-folder-image";
      image.src = getFolderImage(folder.name);
      image.alt = folder.name + " folder";
      image.loading = "lazy";

      image.onerror = () => {
        image.src =
          "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=700";
      };

      const info = document.createElement("div");
      info.className = "mdl-folder-info";

      const heading = document.createElement("h3");
      heading.className = "mdl-folder-name";
      heading.textContent = folder.name;

      const subtitle = document.createElement("p");
      subtitle.className = "mdl-folder-subtitle";
      subtitle.textContent = "📁 Open Folder";

      info.append(heading, subtitle);
      card.append(image, info);

      // Folder Options - Owner Only
      if (isOwner()) {
        const menuWrapper = document.createElement("div");
        menuWrapper.className = "mdl-folder-menu-wrap";

        const menuButton = document.createElement("button");
        menuButton.type = "button";
        menuButton.className = "mdl-folder-dots";
        menuButton.textContent = "⋮";
        menuButton.title = "Folder Options";
        menuButton.setAttribute("aria-label", "Folder Options");

        const menu = document.createElement("div");
        menu.className = "mdl-folder-menu";
        menu.hidden = true;

        menuButton.addEventListener("click", (event) => {
          event.stopPropagation();

          document.querySelectorAll(".mdl-folder-menu").forEach((other) => {
            if (other !== menu) other.hidden = true;
          });

          menu.hidden = !menu.hidden;
          menuButton.setAttribute("aria-expanded", String(!menu.hidden));
        });

        menu.addEventListener("click", (event) => {
          event.stopPropagation();
        });

        // ADD FILES
        const addFilesButton = document.createElement("button");
        addFilesButton.type = "button";
        addFilesButton.textContent = "📤 Add Files";

        addFilesButton.addEventListener("click", async () => {
          menu.hidden = true;
          await addFilesToFolder(folderId);
        });

        // RENAME
        const renameButton = document.createElement("button");
        renameButton.type = "button";
        renameButton.textContent = "✏️ Rename";

        renameButton.addEventListener("click", async () => {
          menu.hidden = true;
          await renameLibraryFolder(folderId, folder.name);
        });

        // DELETE
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "mdl-folder-delete";
        deleteButton.textContent = "🗑 Delete Empty Folder";

        deleteButton.addEventListener("click", async () => {
          menu.hidden = true;
          await deleteEmptyLibraryFolder(folderId, folder.name);
        });

        menu.append(addFilesButton, renameButton, deleteButton);
        menuWrapper.append(menuButton, menu);
        card.appendChild(menuWrapper);
      }

      // Open Folder
      card.addEventListener("click", async () => {
        await navigateToFolder(folderId);

        if (folderMessage) {
          folderMessage.textContent = "Opened: " + folder.name;
        }
      });

      folderList.appendChild(card);
    });

    // Home पर PDF List नहीं दिखेगी
    if (!currentParentFolderId) {
      selectedFolderId = null;

      pdfList.innerHTML = "";

      await closePdfViewer();
    }
  } catch (error) {
    console.error("Folder Loading Error:", error);
    folderList.textContent = "Folder Loading Error: " + error.message;
  }
}

// ==========================================
// 22. CLOSE FOLDER MENUS
// ==========================================

document.addEventListener("click", () => {
  document.querySelectorAll(".mdl-folder-menu").forEach((menu) => {
    menu.hidden = true;
  });

  document.querySelectorAll(".mdl-folder-dots").forEach((button) => {
    button.setAttribute("aria-expanded", "false");
  });
});

// ==========================================
// 23. ORIGINAL / SUBJECT LIBRARY BUTTONS
// ==========================================

if (originalBtn) {
  originalBtn.addEventListener("click", async () => {
    currentLibrary = "original";
    currentParentFolderId = null;
    selectedFolderId = null;

    folderHeading.textContent = "Original Folders";

    await closePdfViewer();

    pdfList.innerHTML = "<p>PDF देखने के लिए कोई Folder खोलें।</p>";

    await loadFolders();
  });
}

if (subjectBtn) {
  subjectBtn.addEventListener("click", async () => {
    currentLibrary = "subject";
    currentParentFolderId = null;
    selectedFolderId = null;

    folderHeading.textContent = "Subject Library";

    await closePdfViewer();

    pdfList.innerHTML = "<p>PDF देखने के लिए कोई Folder खोलें।</p>";

    await loadFolders();
  });
}

// ==========================================
// 24. CREATE NEW FOLDER
// ==========================================

if (createFolderBtn) {
  createFolderBtn.addEventListener("click", async () => {
    if (!isOwner()) {
      folderMessage.textContent = "केवल Owner नया Folder बना सकता है.";
      return;
    }

    const name = newFolderName.value.trim();

    if (!name) {
      folderMessage.textContent = "पहले Folder का नाम लिखें।";
      return;
    }

    createFolderBtn.disabled = true;

    try {
      folderMessage.textContent = "Folder चेक किया जा रहा है...";

      const existingQuery = query(
        folderCollection(),
        where("library", "==", currentLibrary),
      );

      const snapshot = await getDocs(existingQuery);

      const duplicateExists = snapshot.docs.some((folderDoc) => {
        const existingFolder = folderDoc.data();

        return (
          (existingFolder.parentId || null) === currentParentFolderId &&
          normalizeFolderName(existingFolder.name) === normalizeFolderName(name)
        );
      });

      if (duplicateExists) {
        folderMessage.textContent =
          "इस Folder में इसी नाम का Folder पहले से मौजूद है।";
        return;
      }

      await addDoc(folderCollection(), {
        name,
        library: currentLibrary,
        parentId: currentParentFolderId,
        createdAt: serverTimestamp(),
      });

      newFolderName.value = "";

      folderMessage.textContent = "Folder सफलतापूर्वक बन गया।";

      await loadFolders();
    } catch (error) {
      console.error("Create Folder Error:", error);

      folderMessage.textContent = "Folder नहीं बन पाया: " + error.message;
    } finally {
      createFolderBtn.disabled = false;
    }
  });
}

// ==========================================
// 25. LOGOUT
// ==========================================

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    await closePdfViewer();

    await signOut(auth);

    window.location.replace("index.html");
  });
}

// ==========================================
// 26. PDF VIEWER CLEANUP
// ==========================================

async function closePdfViewer() {
  pdfRenderVersion++;

  pdfRenderTasks.forEach((task) => {
    try {
      task.cancel();
    } catch (error) {
      // पुराने render task को ignore करें
    }
  });

  pdfRenderTasks = [];
  isPdfRendering = false;

  if (pdfResizeHandler) {
    window.removeEventListener("resize", pdfResizeHandler);
    pdfResizeHandler = null;
  }

  if (currentPdfDocument) {
    try {
      await currentPdfDocument.destroy();
    } catch (error) {
      console.log("PDF Destroy:", error.message);
    }

    currentPdfDocument = null;
  }

  pdfViewer.style.display = "none";
  pdfViewer.innerHTML = "";
}

// ======================================
// FULL SCREEN EXPLORER FILE VIEWER
// ======================================

let mdlExplorerPreviewState = null;
let mdlActivePreviewUrl = null;

function enterExplorerPreview() {
  if (!mdlExplorerPreviewState) {
    const elements = [breadcrumbNav, folderList, pdfList];

    mdlExplorerPreviewState = elements.map((element) => ({
      element,
      hidden: element.hidden,
      display: element.style.display,
    }));
  }

  [breadcrumbNav, folderList, pdfList].forEach((element) => {
    element.hidden = true;
  });

  pdfViewer.classList.add("mdl-pdf-popup");
  pdfViewer.style.display = "flex";

  document.body.classList.add("mdl-pdf-popup-open");
}

async function leaveExplorerPreview() {
  try {
    await closePdfViewer();
  } catch (error) {
    console.warn("Viewer cleanup:", error);
  }

  if (mdlActivePreviewUrl) {
    URL.revokeObjectURL(mdlActivePreviewUrl);
    mdlActivePreviewUrl = null;
  }

  pdfViewer.innerHTML = "";
  pdfViewer.style.display = "none";
  pdfViewer.classList.remove("mdl-pdf-popup");

  document.body.classList.remove("mdl-pdf-popup-open");

  if (mdlExplorerPreviewState) {
    mdlExplorerPreviewState.forEach(({ element, hidden, display }) => {
      element.hidden = hidden;
      element.style.display = display;
    });

    mdlExplorerPreviewState = null;
  }
}

// ======================================
// CREATE FULL SCREEN FILE VIEWER
// ======================================

async function showInlineMediaViewer(file, resourceType, mimeType) {
  const publicId = file.publicId || file.storagePath;

  if (!publicId) {
    throw new Error("File ID उपलब्ध नहीं है।");
  }

  await leaveExplorerPreview();
  enterExplorerPreview();

  const wrapper = document.createElement("div");
  wrapper.className = "mdl-inline-file-viewer";

  const header = document.createElement("div");
  header.className = "mdl-inline-file-header";

  const backButton = document.createElement("button");
  backButton.type = "button";
  backButton.className = "mdl-inline-back-button";
  backButton.textContent = "← Back";

  const title = document.createElement("strong");
  title.className = "mdl-inline-file-title";
  title.textContent = file.name || file.fileName || "File Preview";

  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.className = "mdl-inline-download-button";
  downloadButton.textContent = "⬇ Download";

  header.append(backButton, title, downloadButton);

  const content = document.createElement("div");
  content.className = "mdl-inline-file-content";

  wrapper.append(header, content);
  pdfViewer.innerHTML = "";
  pdfViewer.appendChild(wrapper);

  let mediaElement = null;
  let objectUrl = null;
  let zoomCleanup = null;
  let isClosed = false;

  function downloadCurrentFile() {
    if (!objectUrl) return;

    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = file.name || file.fileName || "download";

    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function closeViewer() {
    if (isClosed) return;
    isClosed = true;

    if (zoomCleanup) {
      zoomCleanup();
      zoomCleanup = null;
    }

    if (mediaElement) {
      mediaElement.pause?.();
      mediaElement.removeAttribute("src");
      mediaElement.load?.();
    }

    await leaveExplorerPreview();

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }

    if (mdlActivePreviewUrl) {
      mdlActivePreviewUrl = null;
    }
  }

  backButton.addEventListener("click", closeViewer);
  downloadButton.addEventListener("click", downloadCurrentFile);

  try {
    const bytes = await downloadFileFromStorage(
      publicId,
      resourceType,
      file.format || "",
    );

    if (isClosed || !pdfViewer.contains(wrapper)) return;

    const blob = new Blob([bytes], {
      type: mimeType || "application/octet-stream",
    });

    objectUrl = URL.createObjectURL(blob);
    mdlActivePreviewUrl = objectUrl;

    // =====================================
    // IMAGE VIEWER WITH MOUSE + TOUCH ZOOM
    // =====================================

    if (mimeType.startsWith("image/")) {
      content.classList.add("mdl-inline-image-content");

      const stage = document.createElement("div");
      stage.className = "mdl-image-zoom-stage";

      const image = document.createElement("img");
      image.alt = file.name || "Image";
      image.src = objectUrl;
      image.className = "mdl-inline-media mdl-zoomable-image";
      image.draggable = false;

      const controls = document.createElement("div");
      controls.className = "mdl-image-zoom-controls";

      const zoomOut = document.createElement("button");
      zoomOut.type = "button";
      zoomOut.textContent = "−";
      zoomOut.title = "Zoom Out";

      const zoomLabel = document.createElement("span");
      zoomLabel.textContent = "100%";

      const zoomIn = document.createElement("button");
      zoomIn.type = "button";
      zoomIn.textContent = "+";
      zoomIn.title = "Zoom In";

      const resetZoom = document.createElement("button");
      resetZoom.type = "button";
      resetZoom.textContent = "⟲";
      resetZoom.title = "Reset Zoom";

      controls.append(zoomOut, zoomLabel, zoomIn, resetZoom);
      stage.appendChild(image);
      content.append(stage, controls);

      let scale = 1;
      let translateX = 0;
      let translateY = 0;

      const MIN_ZOOM = 1;
      const MAX_ZOOM = 6;

      const pointers = new Map();

      let lastPinchDistance = 0;
      let pinchStartScale = 1;
      let lastPointerX = 0;
      let lastPointerY = 0;
      let lastTapTime = 0;
      let suppressClick = false;

      function updateZoom() {
        image.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;

        zoomLabel.textContent = Math.round(scale * 100) + "%";

        stage.classList.toggle("is-zoomed", scale > 1.01);
      }

      function clampZoom(value) {
        return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
      }

      function resetImageZoom() {
        scale = 1;
        translateX = 0;
        translateY = 0;
        updateZoom();
      }

      function zoomAtPoint(newScale, clientX, clientY) {
        const oldScale = scale;
        newScale = clampZoom(newScale);

        if (newScale === oldScale) return;

        const rect = stage.getBoundingClientRect();

        const pointX = clientX - (rect.left + rect.width / 2);
        const pointY = clientY - (rect.top + rect.height / 2);

        const ratio = newScale / oldScale;

        translateX = pointX - (pointX - translateX) * ratio;
        translateY = pointY - (pointY - translateY) * ratio;

        scale = newScale;
        updateZoom();
      }

      function zoomBy(amount) {
        const rect = stage.getBoundingClientRect();

        zoomAtPoint(
          scale + amount,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
      }

      // Mouse Wheel Zoom
      function handleWheel(event) {
        event.preventDefault();

        const direction = event.deltaY < 0 ? 1 : -1;
        const factor = direction > 0 ? 1.15 : 1 / 1.15;

        zoomAtPoint(scale * factor, event.clientX, event.clientY);
      }

      // Pointer Down: Mouse Drag / Touch Pinch
      function handlePointerDown(event) {
        if (event.pointerType === "mouse" && event.button !== 0) {
          return;
        }

        event.preventDefault();

        stage.setPointerCapture?.(event.pointerId);

        pointers.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });

        if (pointers.size === 2) {
          const points = [...pointers.values()];

          lastPinchDistance = Math.hypot(
            points[1].x - points[0].x,
            points[1].y - points[0].y,
          );

          pinchStartScale = scale;
          suppressClick = true;
        } else {
          lastPointerX = event.clientX;
          lastPointerY = event.clientY;

          if (event.pointerType === "touch") {
            const now = Date.now();

            if (now - lastTapTime < 300) {
              scale > 1
                ? resetImageZoom()
                : zoomAtPoint(2, event.clientX, event.clientY);

              lastTapTime = 0;
              suppressClick = true;
            } else {
              lastTapTime = now;
            }
          }
        }
      }

      // Pointer Move: Pinch Zoom / Drag
      function handlePointerMove(event) {
        if (!pointers.has(event.pointerId)) return;

        event.preventDefault();

        pointers.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });

        if (pointers.size >= 2) {
          const points = [...pointers.values()];

          const distance = Math.hypot(
            points[1].x - points[0].x,
            points[1].y - points[0].y,
          );

          if (lastPinchDistance > 0) {
            scale = clampZoom(scale * (distance / lastPinchDistance));

            updateZoom();
          }

          lastPinchDistance = distance;
          return;
        }

        if (scale > 1) {
          const deltaX = event.clientX - lastPointerX;
          const deltaY = event.clientY - lastPointerY;

          translateX += deltaX;
          translateY += deltaY;

          updateZoom();
        }

        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
      }

      function handlePointerUp(event) {
        pointers.delete(event.pointerId);

        if (pointers.size < 2) {
          lastPinchDistance = 0;
        }

        if (pointers.size === 0) {
          setTimeout(() => {
            suppressClick = false;
          }, 100);
        }
      }

      // Double Click Zoom
      function handleDoubleClick(event) {
        event.preventDefault();

        if (scale > 1) {
          resetImageZoom();
        } else {
          zoomAtPoint(2, event.clientX, event.clientY);
        }
      }

      zoomIn.addEventListener("click", () => zoomBy(0.5));
      zoomOut.addEventListener("click", () => zoomBy(-0.5));
      resetZoom.addEventListener("click", resetImageZoom);

      stage.addEventListener("wheel", handleWheel, {
        passive: false,
      });

      stage.addEventListener("pointerdown", handlePointerDown);
      stage.addEventListener("pointermove", handlePointerMove);
      stage.addEventListener("pointerup", handlePointerUp);
      stage.addEventListener("pointercancel", handlePointerUp);
      stage.addEventListener("dblclick", handleDoubleClick);

      image.addEventListener("click", (event) => {
        if (suppressClick) {
          event.preventDefault();
          event.stopPropagation();
        }
      });

      zoomCleanup = () => {
        stage.removeEventListener("wheel", handleWheel);
        stage.removeEventListener("pointerdown", handlePointerDown);
        stage.removeEventListener("pointermove", handlePointerMove);
        stage.removeEventListener("pointerup", handlePointerUp);
        stage.removeEventListener("pointercancel", handlePointerUp);
        stage.removeEventListener("dblclick", handleDoubleClick);

        zoomIn.removeEventListener("click", () => zoomBy(0.5));
        zoomOut.removeEventListener("click", () => zoomBy(-0.5));
        resetZoom.removeEventListener("click", resetImageZoom);

        pointers.clear();
      };

      updateZoom();
    } else if (mimeType.startsWith("video/")) {
      mediaElement = document.createElement("video");
      mediaElement.controls = true;
      mediaElement.playsInline = true;
      mediaElement.preload = "metadata";
      mediaElement.src = objectUrl;
      mediaElement.className = "mdl-inline-media";
      content.appendChild(mediaElement);
    } else if (mimeType.startsWith("audio/")) {
      mediaElement = document.createElement("audio");
      mediaElement.controls = true;
      mediaElement.preload = "metadata";
      mediaElement.src = objectUrl;
      mediaElement.className = "mdl-inline-media";
      content.appendChild(mediaElement);
    } else if (
      mimeType.startsWith("text/") ||
      ["json", "xml", "javascript"].includes(
        mimeType.split("/").pop().split(";")[0],
      )
    ) {
      const textContent = document.createElement("pre");

      textContent.style.cssText =
        "width:100%;height:100%;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;color:#e5e7eb;";

      textContent.textContent = await blob.text();

      if (isClosed || !pdfViewer.contains(wrapper)) return;

      content.appendChild(textContent);
    } else {
      const message = document.createElement("div");
      message.className = "mdl-inline-file-message";

      const heading = document.createElement("h2");
      heading.textContent = "📄 " + (file.name || "File");

      const description = document.createElement("p");
      description.textContent =
        "इस File का Direct Preview इस Browser में उपलब्ध नहीं है। आप इसे यहाँ से Download कर सकते हैं।";

      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "⬇ Download File";
      button.addEventListener("click", downloadCurrentFile);

      message.append(heading, description, button);
      content.appendChild(message);
    }
  } catch (error) {
    if (!isClosed && pdfViewer.contains(wrapper)) {
      const message = document.createElement("div");
      message.className = "mdl-inline-file-message";
      message.textContent = "File खोलने में समस्या हुई: " + error.message;
      content.appendChild(message);
    }
  }
}

// ==========================================
// 27. OPEN PDF VIEWER
// ==========================================

async function showPdfViewer(file) {
  const pdfId = file.publicId || file.storagePath;

  if (!pdfId) {
    await closePdfViewer();
    pdfViewer.style.display = "block";
    pdfViewer.textContent = "PDF Storage Path उपलब्ध नहीं है।";
    return;
  }

  if (!window.pdfjsLib) {
    alert("PDF.js Load नहीं हुई। Page Refresh करें।");
    return;
  }

  await leaveExplorerPreview();
  enterExplorerPreview();

  let currentPage = 1;
  let currentRotation = 0;
  let searchMatches = [];
  let searchIndex = -1;
  let pdfBlobUrl = null;
  let isClosing = false;
  let resizeTimeout = null;

  let keyboardHandler = null;
  let resizeHandler = null;
  let outsideClickHandler = null;

  const app = document.createElement("div");
  app.id = "pdfApp";
  app.className = "mdl-pdf-app";

  app.innerHTML = `
    <header class="mdl-pdf-header">
      <div class="mdl-pdf-title">
        <span>📄</span>
        <strong id="pdfTitle"></strong>
      </div>

      <div class="mdl-pdf-header-actions">
        <span id="pdfPageInfo">1 / 1</span>

        <button id="pdfMoreButton" title="More options">⋮</button>
        <button id="pdfClose" title="Back to Folder">← Back</button>
      </div>

      <div id="pdfMoreMenu" class="mdl-pdf-more-menu" hidden>
        <button data-action="search">🔍 Search in PDF</button>
        <button data-action="zoom-in">➕ Zoom In</button>
        <button data-action="zoom-out">➖ Zoom Out</button>
        <button data-action="fit">↔ Fit to Width</button>
        <button data-action="rotate">↻ Rotate</button>
        <button data-action="print">🖨 Print</button>
        <button data-action="download">⬇ Download</button>
        <button data-action="share">📤 Share PDF</button>
        <button data-action="new-tab">↗ Open in Browser</button>
        <button data-action="fullscreen">⛶ Full Screen</button>
      </div>
    </header>

    <div id="pdfSearchPanel" class="mdl-pdf-search-panel" hidden>
      <input id="pdfSearchInput" placeholder="Search in this PDF...">
      <button id="pdfSearchPrev">↑</button>
      <button id="pdfSearchNext">↓</button>
      <span id="pdfSearchStatus"></span>
      <button id="pdfSearchClose">✕</button>
    </div>

    <main id="pdfCanvasArea" class="mdl-pdf-canvas-area">
      <div id="pdfPages"></div>
    </main>

    <footer class="mdl-pdf-footer">
      <button id="pdfPrevious">‹</button>
      <input id="pdfPageNumber" type="number" min="1" value="1">
      <span id="pdfPageCount">/ 1</span>
      <button id="pdfNext">›</button>
    </footer>
  `;

  pdfViewer.appendChild(app);

  const $ = (selector) => app.querySelector(selector);

  const canvasArea = $("#pdfCanvasArea");
  const pagesContainer = $("#pdfPages");
  const pageInput = $("#pdfPageNumber");
  const pageCount = $("#pdfPageCount");
  const pageInfo = $("#pdfPageInfo");
  const menu = $("#pdfMoreMenu");

  $("#pdfTitle").textContent = file.name || "PDF Document";

  function closePopup() {
    if (isClosing) return;

    isClosing = true;

    if (keyboardHandler) {
      document.removeEventListener("keydown", keyboardHandler);
      keyboardHandler = null;
    }

    if (resizeHandler) {
      window.removeEventListener("resize", resizeHandler);
      resizeHandler = null;
    }

    if (outsideClickHandler) {
      document.removeEventListener("click", outsideClickHandler);
      outsideClickHandler = null;
    }

    clearTimeout(resizeTimeout);

    if (pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      pdfBlobUrl = null;
    }
    leaveExplorerPreview();
  }

  $("#pdfClose").addEventListener("click", closePopup);

  // =================================
  // LOAD PDF
  // =================================

  let pdfData;

  try {
    pdfData = await downloadPdfFromStorage(pdfId);

    currentPdfDocument = await window.pdfjsLib.getDocument({
      data: pdfData,
    }).promise;

    currentPdfScale = 1;

    const totalPages = currentPdfDocument.numPages;

    pageCount.textContent = "/ " + totalPages;

    function updatePageInfo(page) {
      currentPage = Math.max(1, Math.min(page, totalPages));

      pageInput.value = currentPage;
      pageInfo.textContent = currentPage + " / " + totalPages;
    }

    function goToPage(page) {
      const target = Math.max(1, Math.min(Number(page) || 1, totalPages));

      const wrapper = pagesContainer.querySelector(
        `[data-page-number="${target}"]`,
      );

      if (wrapper) {
        wrapper.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });

        updatePageInfo(target);
      }
    }

    // =================================
    // RENDER PDF PAGES
    // =================================

    async function renderAllPages() {
      if (!currentPdfDocument) return;

      const version = ++pdfRenderVersion;

      pdfRenderTasks.forEach((task) => {
        try {
          task.cancel();
        } catch (error) {}
      });

      pdfRenderTasks = [];
      isPdfRendering = true;
      pagesContainer.innerHTML = "";

      try {
        for (let number = 1; number <= totalPages; number++) {
          if (version !== pdfRenderVersion) return;

          const page = await currentPdfDocument.getPage(number);

          if (version !== pdfRenderVersion) return;

          const rotation = (page.rotate + currentRotation) % 360;

          const originalViewport = page.getViewport({
            scale: 1,
            rotation,
          });

          const availableWidth = Math.max(200, canvasArea.clientWidth - 24);

          const fitScale = availableWidth / originalViewport.width;

          const scale = Math.min(fitScale * currentPdfScale, 4);

          const viewport = page.getViewport({
            scale,
            rotation,
          });

          const ratio = Math.min(window.devicePixelRatio || 1, 2);

          const wrapper = document.createElement("div");
          wrapper.className = "pdf-page-wrapper";
          wrapper.dataset.pageNumber = number;

          const canvas = document.createElement("canvas");
          canvas.className = "pdf-page-canvas";

          canvas.width = Math.floor(viewport.width * ratio);
          canvas.height = Math.floor(viewport.height * ratio);

          canvas.style.width = viewport.width + "px";
          canvas.style.height = viewport.height + "px";

          wrapper.appendChild(canvas);
          pagesContainer.appendChild(wrapper);

          const context = canvas.getContext("2d");

          context.setTransform(ratio, 0, 0, ratio, 0, 0);

          const task = page.render({
            canvasContext: context,
            viewport,
          });

          pdfRenderTasks.push(task);

          await task.promise;

          if (version !== pdfRenderVersion) return;
        }

        goToPage(currentPage);
      } catch (error) {
        if (error.name !== "RenderingCancelledException") {
          throw error;
        }
      } finally {
        if (version === pdfRenderVersion) {
          isPdfRendering = false;
        }
      }
    }

    // =================================
    // PAGE NAVIGATION
    // =================================

    $("#pdfPrevious").addEventListener("click", () => {
      goToPage(currentPage - 1);
    });

    $("#pdfNext").addEventListener("click", () => {
      goToPage(currentPage + 1);
    });

    pageInput.addEventListener("change", () => {
      goToPage(pageInput.value);
    });

    // =================================
    // THREE DOT MENU
    // =================================

    $("#pdfMoreButton").addEventListener("click", (event) => {
      event.stopPropagation();
      menu.hidden = !menu.hidden;
    });

    outsideClickHandler = (event) => {
      if (
        !menu.contains(event.target) &&
        event.target !== $("#pdfMoreButton")
      ) {
        menu.hidden = true;
      }
    };

    document.addEventListener("click", outsideClickHandler);

    menu.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;

      const action = button.dataset.action;
      menu.hidden = true;

      try {
        if (action === "search") {
          $("#pdfSearchPanel").hidden = false;
          $("#pdfSearchInput").focus();
        }

        if (action === "zoom-in") {
          currentPdfScale = Math.min(currentPdfScale + 0.2, 3);
          await renderAllPages();
        }

        if (action === "zoom-out") {
          currentPdfScale = Math.max(currentPdfScale - 0.2, 0.4);
          await renderAllPages();
        }

        if (action === "fit") {
          currentPdfScale = 1;
          await renderAllPages();
        }

        if (action === "rotate") {
          currentRotation = (currentRotation + 90) % 360;
          await renderAllPages();
        }

        if (action === "print") {
          const url = URL.createObjectURL(
            new Blob([pdfData], { type: "application/pdf" }),
          );

          const frame = document.createElement("iframe");
          frame.style.display = "none";
          frame.src = url;

          document.body.appendChild(frame);

          frame.onload = () => {
            frame.contentWindow.focus();
            frame.contentWindow.print();

            setTimeout(() => {
              frame.remove();
              URL.revokeObjectURL(url);
            }, 60000);
          };
        }

        if (action === "download") {
          const url = URL.createObjectURL(
            new Blob([pdfData], { type: "application/pdf" }),
          );

          const link = document.createElement("a");

          let name = file.name || "Library-PDF";
          if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";

          link.href = url;
          link.download = name;

          document.body.appendChild(link);
          link.click();
          link.remove();

          setTimeout(() => URL.revokeObjectURL(url), 3000);
        }

        if (action === "share") {
          const name = (file.name || "Library-PDF").endsWith(".pdf")
            ? file.name
            : (file.name || "Library-PDF") + ".pdf";

          const pdfFile = new File([pdfData], name, {
            type: "application/pdf",
          });

          if (
            navigator.share &&
            navigator.canShare &&
            navigator.canShare({ files: [pdfFile] })
          ) {
            await navigator.share({
              title: name,
              files: [pdfFile],
            });
          } else {
            alert("Direct sharing उपलब्ध नहीं है। पहले PDF Download करें।");
          }
        }

        if (action === "new-tab") {
          if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);

          pdfBlobUrl = URL.createObjectURL(
            new Blob([pdfData], { type: "application/pdf" }),
          );

          window.open(pdfBlobUrl, "_blank", "noopener");
        }

        if (action === "fullscreen") {
          if (!document.fullscreenElement) {
            await pdfViewer.requestFullscreen();
          } else {
            await document.exitFullscreen();
          }
        }
      } catch (error) {
        console.error("PDF Action Error:", error);
        alert("Operation failed: " + error.message);
      }
    });

    // =================================
    // SEARCH
    // =================================

    async function searchPdf() {
      const term = $("#pdfSearchInput").value.trim().toLowerCase();

      searchMatches = [];
      searchIndex = -1;

      if (!term) {
        $("#pdfSearchStatus").textContent = "";
        return;
      }

      for (let number = 1; number <= totalPages; number++) {
        const page = await currentPdfDocument.getPage(number);
        const content = await page.getTextContent();

        const text = content.items
          .map((item) => item.str)
          .join(" ")
          .toLowerCase();

        let index = 0;

        while ((index = text.indexOf(term, index)) !== -1) {
          searchMatches.push(number);
          index += term.length;
        }
      }

      if (!searchMatches.length) {
        $("#pdfSearchStatus").textContent = "No results";
        return;
      }

      searchIndex = 0;

      $("#pdfSearchStatus").textContent = "1 / " + searchMatches.length;

      goToPage(searchMatches[0]);
    }

    function changeSearch(direction) {
      if (!searchMatches.length) return;

      searchIndex =
        (searchIndex + direction + searchMatches.length) % searchMatches.length;

      $("#pdfSearchStatus").textContent =
        searchIndex + 1 + " / " + searchMatches.length;

      goToPage(searchMatches[searchIndex]);
    }

    let searchTimer;

    $("#pdfSearchInput").addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(searchPdf, 400);
    });

    $("#pdfSearchNext").addEventListener("click", () => changeSearch(1));
    $("#pdfSearchPrev").addEventListener("click", () => changeSearch(-1));

    $("#pdfSearchClose").addEventListener("click", () => {
      $("#pdfSearchPanel").hidden = true;
      $("#pdfSearchInput").value = "";
      $("#pdfSearchStatus").textContent = "";
      searchMatches = [];
    });

    // =================================
    // SCROLL PAGE TRACKING
    // =================================

    canvasArea.addEventListener("scroll", () => {
      const wrappers = [
        ...pagesContainer.querySelectorAll(".pdf-page-wrapper"),
      ];

      const areaTop = canvasArea.getBoundingClientRect().top;

      let closest = currentPage;
      let distance = Infinity;

      wrappers.forEach((wrapper) => {
        const rect = wrapper.getBoundingClientRect();
        const currentDistance = Math.abs(rect.top - areaTop);

        if (currentDistance < distance) {
          distance = currentDistance;
          closest = Number(wrapper.dataset.pageNumber);
        }
      });

      updatePageInfo(closest);
    });

    // =================================
    // KEYBOARD SHORTCUTS
    // =================================

    keyboardHandler = function (event) {
      if (event.key === "Escape") {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          closePopup();
        }
        return;
      }

      if (event.target.matches("input")) return;

      if (event.key === "ArrowRight") {
        goToPage(currentPage + 1);
      }

      if (event.key === "ArrowLeft") {
        goToPage(currentPage - 1);
      }

      if (event.key === "+" || event.key === "=") {
        currentPdfScale = Math.min(currentPdfScale + 0.2, 3);
        renderAllPages();
      }

      if (event.key === "-") {
        currentPdfScale = Math.max(currentPdfScale - 0.2, 0.4);
        renderAllPages();
      }
    };

    document.addEventListener("keydown", keyboardHandler);

    resizeHandler = function () {
      if (currentPdfScale !== 1) return;

      clearTimeout(resizeTimeout);

      resizeTimeout = setTimeout(() => {
        renderAllPages().catch(console.error);
      }, 300);
    };

    window.addEventListener("resize", resizeHandler);
    pdfResizeHandler = resizeHandler;

    await renderAllPages();
  } catch (error) {
    console.error("PDF Viewer Error:", error);

    pagesContainer.textContent = "PDF खोलने में समस्या हुई: " + error.message;
  }
}

// ==========================================
// MOVE / COPY PDF TO ANY FOLDER OR SUBFOLDER
// ==========================================

// ======================================
// FOLDER DESTINATION PICKER
// WINDOWS / MOBILE STYLE POPUP
// ======================================

async function showFolderDestinationPicker(file, action = "move") {
  if (!isOwner()) {
    alert("Only owner can perform this action.");
    return;
  }

  const snapshot = await getDocs(
    query(folderCollection(), where("library", "==", currentLibrary)),
  );

  const allFolders = snapshot.docs.map((folderDoc) => ({
    id: folderDoc.id,
    ...folderDoc.data(),
  }));

  let currentDestinationId = null;
  let folderPath = [];

  // Popup
  const overlay = document.createElement("div");
  overlay.className = "mdl-destination-overlay";

  const popup = document.createElement("div");
  popup.className = "mdl-destination-popup";

  popup.innerHTML = `
    <div class="mdl-destination-header">
      <div>
        <h2>${action === "move" ? "📂 Move to Folder" : "📄 Copy to Folder"}</h2>
        <p>Select a destination folder</p>
      </div>
      <button class="mdl-destination-close" type="button">×</button>
    </div>

    <div class="mdl-destination-breadcrumb"></div>

    <div class="mdl-destination-list"></div>

    <div class="mdl-destination-footer">
      <button class="mdl-destination-cancel" type="button">Cancel</button>
      <button class="mdl-destination-confirm" type="button">
        ${action === "move" ? "Move Here" : "Copy Here"}
      </button>
    </div>
  `;

  overlay.appendChild(popup);
  document.body.appendChild(overlay);

  const list = popup.querySelector(".mdl-destination-list");
  const breadcrumb = popup.querySelector(".mdl-destination-breadcrumb");

  function getFolderPath(folderId) {
    const path = [];
    let current = allFolders.find((f) => f.id === folderId);

    while (current) {
      path.unshift(current);

      current = allFolders.find((f) => f.id === current.parentId);
    }

    return path;
  }

  function renderBreadcrumb() {
    breadcrumb.innerHTML = "";

    const rootButton = document.createElement("button");
    rootButton.textContent = "🏠 My Library";

    rootButton.addEventListener("click", () => {
      currentDestinationId = null;
      folderPath = [];
      renderFolders();
    });

    breadcrumb.appendChild(rootButton);

    folderPath.forEach((folder, index) => {
      const separator = document.createElement("span");
      separator.textContent = " › ";
      breadcrumb.appendChild(separator);

      const button = document.createElement("button");
      button.textContent = folder.name || folder.folderName || "Folder";

      button.addEventListener("click", () => {
        folderPath = folderPath.slice(0, index + 1);
        currentDestinationId = folder.id;
        renderFolders();
      });

      breadcrumb.appendChild(button);
    });
  }

  function renderFolders() {
    list.innerHTML = "";
    renderBreadcrumb();

    const children = allFolders
      .filter((folder) => {
        const parentId = folder.parentId || null;
        return parentId === currentDestinationId;
      })
      .sort((a, b) =>
        (a.name || a.folderName || "").localeCompare(
          b.name || b.folderName || "",
        ),
      );

    if (!children.length) {
      const empty = document.createElement("div");
      empty.className = "mdl-destination-empty";
      empty.textContent = "📁 No subfolders here";
      list.appendChild(empty);
      return;
    }

    children.forEach((folder) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "mdl-destination-folder";

      const name = folder.name || folder.folderName || "Untitled Folder";

      const hasChildren = allFolders.some(
        (child) => child.parentId === folder.id,
      );

      row.innerHTML = `
        <span class="mdl-destination-folder-icon">📁</span>
        <span class="mdl-destination-folder-name"></span>
        <span class="mdl-destination-folder-arrow">
          ${hasChildren ? "›" : ""}
        </span>
      `;

      row.querySelector(".mdl-destination-folder-name").textContent = name;

      row.addEventListener("click", () => {
        currentDestinationId = folder.id;
        folderPath = getFolderPath(folder.id);
        renderFolders();
      });

      list.appendChild(row);
    });
  }

  function closePopup() {
    overlay.remove();
  }

  popup
    .querySelector(".mdl-destination-close")
    .addEventListener("click", closePopup);

  popup
    .querySelector(".mdl-destination-cancel")
    .addEventListener("click", closePopup);

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closePopup();
  });

  popup
    .querySelector(".mdl-destination-confirm")
    .addEventListener("click", async () => {
      try {
        const confirmButton = popup.querySelector(".mdl-destination-confirm");

        confirmButton.disabled = true;
        confirmButton.textContent = "Please wait...";

        if (action === "move") {
          await updateDoc(doc(db, "libraryFiles", file.id), {
            folderId: currentDestinationId,
          });
        } else {
          const copiedFile = { ...file };

          delete copiedFile.id;

          copiedFile.folderId = currentDestinationId;
          copiedFile.name = file.name ? `Copy of ${file.name}` : "Copied PDF";

          copiedFile.createdAt = serverTimestamp();

          await addDoc(filesCollection(), copiedFile);
        }

        closePopup();

        await loadPdfs();
        await loadFolders();
      } catch (error) {
        console.error("Folder destination error:", error);
        alert("Operation failed: " + error.message);
      }
    });

  renderFolders();
}

// ======================================
// FILE GRID THUMBNAIL PREVIEW
// ======================================

async function createFileGridPreview(file, options = {}) {
  const {
    fileName = file.name || file.fileName || "Unnamed File",
    mimeType = file.mimeType || file.type || "",
    extension = (
      file.extension ||
      fileName.split(".").pop() ||
      ""
    ).toLowerCase(),
    publicId = file.publicId || file.storagePath,
    resourceType = file.resourceType || "raw",
  } = options;

  const preview = document.createElement("div");
  preview.className = "mdl-file-grid-preview";

  // IMAGE: असली फोटो Thumbnail
  if (mimeType.startsWith("image/") && publicId) {
    const image = document.createElement("img");

    try {
      image.src = getPublicFileShareUrl(
        publicId,
        resourceType,
        file.format || "",
      );
      image.alt = fileName;
      image.loading = "lazy";
      image.draggable = false;
      image.className = "mdl-file-grid-thumbnail";

      image.onerror = () => {
        preview.innerHTML = '<span class="mdl-file-grid-icon">🖼️</span>';
      };

      preview.appendChild(image);
    } catch (error) {
      preview.innerHTML = '<span class="mdl-file-grid-icon">🖼️</span>';
    }

    return preview;
  }

  // PDF: पहले पेज का Thumbnail
  if (
    (mimeType === "application/pdf" || extension === "pdf") &&
    publicId &&
    window.pdfjsLib
  ) {
    const canvas = document.createElement("canvas");
    canvas.className = "mdl-file-grid-thumbnail";

    preview.appendChild(canvas);

    // PDF Thumbnail background icon
    preview.innerHTML = '<span class="mdl-file-grid-icon">📄</span>';

    try {
      const bytes = await downloadFileFromStorage(
        publicId,
        resourceType,
        file.format || "pdf",
      );

      const pdf = await window.pdfjsLib.getDocument({
        data: bytes,
      }).promise;

      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 0.45 });

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      const context = canvas.getContext("2d");

      await page.render({
        canvasContext: context,
        viewport,
      }).promise;

      preview.innerHTML = "";
      preview.appendChild(canvas);

      await pdf.destroy();
    } catch (error) {
      console.warn("PDF Thumbnail Error:", fileName, error);
      preview.innerHTML = '<span class="mdl-file-grid-icon">📄</span>';
    }

    return preview;
  }

  // बाकी सभी फाइलों के लिए Type Icon
  let icon = "📁";

  if (mimeType.startsWith("video/")) icon = "🎬";
  else if (mimeType.startsWith("audio/")) icon = "🎵";
  else if (["xls", "xlsx", "csv"].includes(extension)) icon = "📊";
  else if (["doc", "docx"].includes(extension)) icon = "📝";
  else if (["ppt", "pptx"].includes(extension)) icon = "📽️";
  else if (["zip", "rar", "7z"].includes(extension)) icon = "🗜️";
  else if (["html", "htm"].includes(extension)) icon = "🌐";
  else if (["js", "css", "json"].includes(extension)) icon = "💻";
  else if (["txt", "md"].includes(extension)) icon = "📃";

  preview.innerHTML = `<span class="mdl-file-grid-icon">${icon}</span>`;

  return preview;
}
// ==========================================
// 28. LOAD ALL FILES
// ==========================================

async function loadPdfs() {
  if (!currentUser || !selectedFolderId) {
    pdfList.innerHTML = "<p>पहले कोई Folder चुनें।</p>";
    return;
  }

  await closePdfViewer();
  pdfList.innerHTML = "<p>Files लोड हो रही हैं...</p>";

  try {
    const filesQuery = query(
      filesCollection(),
      where("folderId", "==", selectedFolderId),
    );

    const snapshot = await getDocs(filesQuery);
    pdfList.innerHTML = "";

    const matchingDocs = snapshot.docs.filter((docSnap) => {
      const data = docSnap.data();
      const fileName = (data.name || "").toLowerCase();

      return !explorerSearchTerm || fileName.includes(explorerSearchTerm);
    });

    if (matchingDocs.length === 0) {
      pdfList.innerHTML = explorerSearchTerm
        ? "<p>कोई Matching File नहीं मिली।</p>"
        : "<p>इस Folder में अभी कोई File नहीं है।</p>";
      return;
    }

    matchingDocs.forEach((docSnap) => {
      const file = {
        ...docSnap.data(),
        id: docSnap.id,
      };

      const fileName = file.name || file.fileName || "Unnamed File";
      const mimeType = file.mimeType || file.type || "";
      const extension =
        file.extension || fileName.split(".").pop().toLowerCase();

      const resourceType =
        file.resourceType ||
        (mimeType.startsWith("video/") || mimeType.startsWith("audio/")
          ? "video"
          : mimeType.startsWith("image/") || mimeType === "application/pdf"
            ? "image"
            : "raw");

      const publicId = file.publicId || file.storagePath;

      const isPdf = mimeType === "application/pdf" || extension === "pdf";
      const isImage = mimeType.startsWith("image/");
      const isVideo = mimeType.startsWith("video/");
      const isAudio = mimeType.startsWith("audio/");

      const card = document.createElement("div");
      card.className = "item mdl-file-grid-card";
      card.style.marginTop = "12px";
      card.style.position = "relative";

      // FILE ICON
      let fileIcon = "📁";

      if (isPdf) fileIcon = "📄";
      else if (isImage) fileIcon = "🖼️";
      else if (isVideo) fileIcon = "🎬";
      else if (isAudio) fileIcon = "🎵";
      else if (["xls", "xlsx", "csv"].includes(extension)) fileIcon = "📊";
      else if (["doc", "docx"].includes(extension)) fileIcon = "📝";
      else if (["zip", "rar", "7z"].includes(extension)) fileIcon = "🗜️";
      else if (["html", "htm"].includes(extension)) fileIcon = "🌐";
      else if (["js", "css", "json"].includes(extension)) fileIcon = "💻";

      // FILE TITLE
      const title = document.createElement("h3");
      title.className = "mdl-file-card-title";
      title.textContent = `${fileIcon} ${fileName}`;

      // FILE DETAILS
      const details = document.createElement("p");
      details.className = "mdl-file-card-details";
      details.textContent = `${extension.toUpperCase()} • ${formatFileSize(file.size || 0)}`;

      // VIEW BUTTON
      const viewButton = document.createElement("button");
      viewButton.type = "button";
      viewButton.className = "mdl-file-view-button";

      viewButton.textContent = isPdf
        ? "View PDF Here"
        : isImage
          ? "🖼️ View Image"
          : isVideo
            ? "🎬 Play Video"
            : isAudio
              ? "🎵 Play Audio"
              : "⬇️ Open / Download";

      viewButton.addEventListener("click", async () => {
        try {
          if (!publicId) {
            throw new Error("File ID उपलब्ध नहीं है।");
          }

          if (isPdf) {
            await showPdfViewer(file);
            return;
          }

          await showInlineMediaViewer(file, resourceType, mimeType);
        } catch (error) {
          console.error("File Open Error:", error);
          alert("File Open Error: " + error.message);
        }
      });

      // ACTIONS ROW: VIEW + THREE DOTS
      const actionsRow = document.createElement("div");
      actionsRow.className = "mdl-file-card-actions";

      // THREE DOTS WRAPPER
      const menuWrapper = document.createElement("div");
      menuWrapper.className = "mdl-file-menu-wrapper";

      const menuButton = document.createElement("button");
      menuButton.type = "button";
      menuButton.className = "mdl-file-menu-trigger";
      menuButton.textContent = "⋮";
      menuButton.title = "More File Options";
      menuButton.setAttribute("aria-label", "File Options");
      menuButton.setAttribute("aria-expanded", "false");

      // DROPDOWN
      const menu = document.createElement("div");
      menu.className = "mdl-pdf-menu mdl-file-dropdown";
      menu.hidden = true;

      function closeThisMenu() {
        menu.hidden = true;
        menuButton.setAttribute("aria-expanded", "false");
        card.classList.remove("mdl-file-menu-open");
      }

      function addMenuItem(label, callback, danger = false) {
        const button = document.createElement("button");

        button.type = "button";
        button.className = danger
          ? "mdl-file-menu-item danger"
          : "mdl-file-menu-item";

        button.textContent = label;

        button.addEventListener("click", async (event) => {
          event.stopPropagation();
          closeThisMenu();

          try {
            await callback();
          } catch (error) {
            console.error("File Menu Action Error:", error);
            alert("Action Error: " + error.message);
          }
        });

        menu.appendChild(button);
        return button;
      }

      function getShareUrl() {
        if (!publicId) {
          throw new Error("File का Public ID उपलब्ध नहीं है।");
        }

        if (isPdf) {
          return getPublicPdfUrl(publicId);
        }

        return getPublicFileShareUrl(publicId, resourceType, file.format || "");
      }

      // OPEN / CLOSE MENU
      menuButton.addEventListener("click", (event) => {
        event.stopPropagation();

        const shouldOpen = menu.hidden;

        // पहले बाकी सभी खुले menus बंद करें
        document.querySelectorAll(".mdl-file-dropdown").forEach((otherMenu) => {
          otherMenu.hidden = true;

          const otherCard = otherMenu.closest(".mdl-file-grid-card");
          if (otherCard) {
            otherCard.classList.remove("mdl-file-menu-open");
          }

          const otherTrigger = otherMenu.parentElement?.querySelector(
            ".mdl-file-menu-trigger",
          );

          otherTrigger?.setAttribute("aria-expanded", "false");
        });

        if (shouldOpen) {
          menu.hidden = false;
          menuButton.setAttribute("aria-expanded", "true");
          card.classList.add("mdl-file-menu-open");
        } else {
          closeThisMenu();
        }
      });

      // MENU KE ANDAR CLICK PAR OUTSIDE HANDLER NA CHALE
      menu.addEventListener("click", (event) => {
        event.stopPropagation();
      });

      // VIEW FILE
      addMenuItem(isPdf ? "📖 View PDF" : "👁️ View File", async () => {
        await viewButton.click();
      });

      // MOVE
      addMenuItem("📂 Move to Folder", async () => {
        await showFolderDestinationPicker(file, "move");
      });

      // COPY
      addMenuItem("📄 Copy to Folder", async () => {
        await showFolderDestinationPicker(file, "copy");
      });

      // SHARE
      addMenuItem("🔗 Share File", async () => {
        const shareUrl = getShareUrl();

        if (navigator.share) {
          try {
            await navigator.share({
              title: fileName,
              text: "My Digital Library File",
              url: shareUrl,
            });
          } catch (error) {
            if (error.name !== "AbortError") throw error;
          }
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          alert("File Link Copy हो गया।");
        } else {
          prompt("File Link Copy करें:", shareUrl);
        }
      });

      // COPY LINK
      addMenuItem("📋 Copy Link", async () => {
        const shareUrl = getShareUrl();

        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          alert("File Link Copy हो गया।");
        } else {
          prompt("File Link Copy करें:", shareUrl);
        }
      });

      // WHATSAPP
      addMenuItem("🟢 WhatsApp", async () => {
        const message = fileName + "\n\n" + getShareUrl();

        window.open(
          "https://wa.me/?text=" + encodeURIComponent(message),
          "_blank",
          "noopener,noreferrer",
        );
      });

      // TELEGRAM
      addMenuItem("✈️ Telegram", async () => {
        const shareUrl = getShareUrl();

        const telegramUrl =
          "https://t.me/share/url?url=" +
          encodeURIComponent(shareUrl) +
          "&text=" +
          encodeURIComponent(fileName);

        window.open(telegramUrl, "_blank", "noopener,noreferrer");
      });

      // FILE DETAILS
      addMenuItem("ℹ️ File Details", async () => {
        alert(
          "Name: " +
            fileName +
            "\nType: " +
            (mimeType || "Unknown") +
            "\nSize: " +
            formatFileSize(file.size || 0) +
            "\nFormat: " +
            extension.toUpperCase() +
            "\nResource: " +
            resourceType,
        );
      });

      // DOWNLOAD
      addMenuItem("⬇️ Download File", async () => {
        const bytes = await downloadFileFromStorage(
          publicId,
          resourceType,
          file.format || (isPdf ? "pdf" : ""),
        );

        const blob = new Blob([bytes], {
          type: mimeType || "application/octet-stream",
        });

        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = objectUrl;
        link.download = fileName;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
      });

      // DELETE - OWNER ONLY
      if (isOwner()) {
        const separator = document.createElement("div");
        separator.className = "mdl-file-menu-separator";
        menu.appendChild(separator);

        addMenuItem(
          "🗑 Delete File",
          async () => {
            if (
              !confirm(
                `क्या आप "${fileName}" हमेशा के लिए Delete करना चाहते हैं?`,
              )
            ) {
              return;
            }

            if (!publicId) {
              throw new Error("Cloudinary ID उपलब्ध नहीं है।");
            }

            const deleted = await deleteFileFromStorage(publicId, resourceType);

            if (!deleted) {
              throw new Error("Cloudinary Delete confirm नहीं हुआ।");
            }

            await deleteDoc(doc(db, "libraryFiles", docSnap.id));

            await closePdfViewer();
            await loadPdfs();

            alert("File सफलतापूर्वक Delete हो गई।");
          },
          true,
        );
      }

      menuWrapper.append(menuButton, menu);
      actionsRow.append(viewButton, menuWrapper);

      // THUMBNAIL
      const gridPreview = document.createElement("div");
      gridPreview.className = "mdl-file-grid-preview";
      gridPreview.innerHTML = '<span class="mdl-file-grid-icon">⏳</span>';

      card.append(gridPreview, title, details, actionsRow);

      pdfList.appendChild(card);

      // THUMBNAIL LOAD
      createFileGridPreview(file, {
        fileName,
        mimeType,
        extension,
        publicId,
        resourceType,
      })
        .then((preview) => {
          if (card.isConnected) {
            gridPreview.replaceWith(preview);
          }
        })
        .catch((error) => {
          console.warn("Grid Preview Error:", fileName, error);
        });
    });

    // OUTSIDE CLICK: CLOSE ALL OPEN MENUS
    // पुराने listener को हटाकर नया listener लगाएँ ताकि duplicate न हों।
    if (window.__mdlFileMenuOutsideHandler) {
      document.removeEventListener("click", window.__mdlFileMenuOutsideHandler);
    }

    window.__mdlFileMenuOutsideHandler = (event) => {
      if (event.target.closest?.(".mdl-file-menu-wrapper")) {
        return;
      }

      document
        .querySelectorAll(".mdl-file-dropdown:not([hidden])")
        .forEach((openMenu) => {
          openMenu.hidden = true;

          const openCard = openMenu.closest(".mdl-file-grid-card");
          if (openCard) {
            openCard.classList.remove("mdl-file-menu-open");
          }

          const trigger = openMenu.parentElement?.querySelector(
            ".mdl-file-menu-trigger",
          );

          trigger?.setAttribute("aria-expanded", "false");
        });
    };

    document.addEventListener("click", window.__mdlFileMenuOutsideHandler);
  } catch (error) {
    console.error("File Loading Error:", error);
    pdfList.textContent = "Files लोड नहीं हुईं: " + error.message;
  }
}

// ==========================================
// 29. UPLOAD PDF
// ==========================================

// ==========================================
// 30. FIREBASE LOGIN STATE
// ==========================================

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.replace("index.html");
    return;
  }

  currentUser = user;

  if (userEmail) {
    userEmail.textContent = "Logged in as: " + user.email;
  }

  if (dashboardContent) {
    dashboardContent.style.display = "block";
  }

  if (uploadPdfBtn) {
    uploadPdfBtn.disabled = !isOwner();
  }

  // Owner-only controls
  if (createFolderBtn) {
    createFolderBtn.style.display = isOwner() ? "" : "none";
  }

  if (newFolderName) {
    newFolderName.style.display = isOwner() ? "" : "none";
  }

  try {
    if (isOwner()) {
      await removeDuplicateFolders();
      await createDefaultFolders();
    }

    await loadFolders();
  } catch (error) {
    console.error("Library Setup Error:", error);

    if (folderMessage) {
      folderMessage.textContent = "Library Error: " + error.message;
    }
  }
});
