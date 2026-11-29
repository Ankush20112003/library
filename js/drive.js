import { auth } from "./firebase.js";

const WORKER_URL = "https://my-digital-library-api.gandebande08.workers.dev";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

// ======================================
// FIREBASE LOGIN TOKEN
// ======================================

async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("कृपया पहले Login करें।");
  }

  const token = await user.getIdToken();

  return {
    Authorization: `Bearer ${token}`,
  };
}

// ======================================
// ERROR HANDLING
// ======================================

async function handleResponse(response) {
  if (!response.ok) {
    let message = "Request असफल हुआ।";

    try {
      const result = await response.json();
      message = result.details || result.error || message;
    } catch {}

    throw new Error(message);
  }

  return response;
}

// ======================================
// FILE RESOURCE TYPE
// ======================================

function getResourceType(file) {
  const mime = (file.type || "").toLowerCase();

  if (mime === "application/pdf") return "image";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "video";

  return "raw";
}

// ======================================
// UNIVERSAL FILE UPLOAD
// ======================================

export async function uploadFileToStorage(
  file,
  folderId = "general",
  onProgress = () => {},
) {
  if (!(file instanceof File)) {
    throw new Error("कृपया सही File चुनें।");
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    throw new Error("File का आकार 50 MB से कम होना चाहिए।");
  }

  if (!folderId) {
    throw new Error("कृपया पहले Folder चुनें।");
  }

  const headers = await getAuthHeaders();
  const formData = new FormData();

  formData.append("file", file);
  formData.append("folderId", String(folderId));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.open("POST", `${WORKER_URL}/upload`);
    xhr.setRequestHeader("Authorization", headers.Authorization);

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener("load", () => {
      let result;

      try {
        result = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error("Worker से सही response नहीं मिला।"));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new Error(result.details || result.error || "File Upload असफल हुआ।"),
        );
        return;
      }

      if (!result.success || !result.publicId) {
        reject(new Error("File Upload सफल नहीं हुआ।"));
        return;
      }

      onProgress(100);

      resolve({
        id: result.publicId,
        publicId: result.publicId,
        storagePath: result.publicId,
        name: result.name,
        mimeType: result.mimeType,
        size: result.size,
        resourceType: result.resourceType,
        format: result.format || "",
        extension: result.extension || "",
      });
    });

    xhr.addEventListener("error", () => {
      reject(new Error("Network Error: File Upload नहीं हो पाई।"));
    });

    xhr.addEventListener("abort", () => {
      reject(new Error("File Upload रद्द हो गई।"));
    });

    xhr.send(formData);
  });
}

// ======================================
// OLD PDF UPLOAD COMPATIBILITY
// ======================================

export async function uploadPdfToStorage(
  file,
  folderId = "general",
  onProgress = () => {},
) {
  if (!file || file.type !== "application/pdf") {
    throw new Error("कृपया सही PDF File चुनें।");
  }

  return uploadFileToStorage(file, folderId, onProgress);
}

// ======================================
// UNIVERSAL FILE DOWNLOAD / VIEW
// ======================================

export async function downloadFileFromStorage(
  storagePath,
  resourceType = "image",
  format = "pdf",
) {
  if (!storagePath) {
    throw new Error("File का ID उपलब्ध नहीं है।");
  }

  const headers = await getAuthHeaders();

  const params = new URLSearchParams({
    public_id: storagePath,
    resource_type: resourceType,
    format: format || "",
  });

  const response = await fetch(`${WORKER_URL}/file?${params.toString()}`, {
    method: "GET",
    headers,
  });

  await handleResponse(response);

  const data = await response.arrayBuffer();

  return new Uint8Array(data);
}

// ======================================
// OLD PDF DOWNLOAD COMPATIBILITY
// ======================================

export async function downloadPdfFromStorage(storagePath) {
  return downloadFileFromStorage(storagePath, "image", "pdf");
}

// ======================================
// UNIVERSAL FILE DELETE
// ======================================

export async function deleteFileFromStorage(
  storagePath,
  resourceType = "image",
) {
  if (!storagePath) {
    throw new Error("File का ID उपलब्ध नहीं है।");
  }

  const headers = await getAuthHeaders();

  const response = await fetch(`${WORKER_URL}/delete`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      publicId: storagePath,
      resourceType,
    }),
  });

  await handleResponse(response);

  const result = await response.json();

  return result.success === true;
}

// ======================================
// OLD PDF DELETE COMPATIBILITY
// ======================================

export async function deletePdfFromStorage(storagePath) {
  return deleteFileFromStorage(storagePath, "image");
}

// ======================================
// PUBLIC FILE SHARE URL
// ======================================

export function getPublicFileShareUrl(
  publicId,
  resourceType = "image",
  format = "pdf",
) {
  if (!publicId) {
    throw new Error("File का Public ID उपलब्ध नहीं है।");
  }

  const url = new URL(`${WORKER_URL}/public-file`);

  url.searchParams.set("public_id", publicId);
  url.searchParams.set("resource_type", resourceType);
  url.searchParams.set("format", format || "");

  return url.toString();
}

// ======================================
// OLD PDF SHARE URL COMPATIBILITY
// ======================================

export function getPublicPdfShareUrl(publicId) {
  if (!publicId) {
    throw new Error("PDF का Public ID उपलब्ध नहीं है।");
  }

  const url = new URL(`${WORKER_URL}/share`);

  url.searchParams.set("public_id", publicId);

  return url.toString();
}

export function getPublicPdfUrl(storagePath) {
  return getPublicPdfShareUrl(storagePath);
}

// ======================================
// UNIVERSAL SHARE
// ======================================

export async function sharePublicFile(
  storagePath,
  title = "My Digital Library File",
  resourceType = "image",
  format = "",
) {
  const url = getPublicFileShareUrl(storagePath, resourceType, format);

  if (navigator.share) {
    await navigator.share({
      title,
      text: title,
      url,
    });
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    alert("Public File Link copy हो गया है।");
  } else {
    prompt("इस File का Public Link copy करें:", url);
  }

  return url;
}

// ======================================
// OLD PDF SHARE COMPATIBILITY
// ======================================

export async function sharePublicPdf(
  storagePath,
  title = "My Digital Library PDF",
) {
  const url = getPublicPdfShareUrl(storagePath);

  if (navigator.share) {
    await navigator.share({ title, text: title, url });
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    alert("Public PDF link copy हो गया है।");
  } else {
    prompt("इस PDF का Public Link copy करें:", url);
  }

  return url;
}

// ======================================
// GOOGLE DRIVE COMPATIBILITY
// ======================================

export async function connectGoogleDrive() {
  return true;
}

export function getDriveAccessToken() {
  return null;
}

export async function uploadPdfToDrive(file, folderId = "general") {
  return uploadPdfToStorage(file, folderId);
}

export async function downloadPdfFromDrive(storagePath) {
  return downloadPdfFromStorage(storagePath);
}
