import { auth } from "./firebase.js";

const WORKER_URL = "https://my-digital-library-api.gandebande08.workers.dev";

const MAX_PDF_SIZE = 50 * 1024 * 1024;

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
// WORKER ERROR HANDLING
// ======================================

async function handleResponse(response) {
  if (!response.ok) {
    let message = "Request असफल हुआ।";

    try {
      const result = await response.json();
      message = result.details || result.error || message;
    } catch {
      // Ignore invalid error response
    }

    throw new Error(message);
  }

  return response;
}

// ======================================
// UPLOAD PDF WITH REAL PROGRESS
// ======================================

export async function uploadPdfToStorage(
  file,
  folderId = "general",
  onProgress = () => {},
) {
  if (!file || file.type !== "application/pdf") {
    throw new Error("कृपया सही PDF File चुनें।");
  }

  if (file.size === 0 || file.size > MAX_PDF_SIZE) {
    throw new Error("PDF का आकार 50 MB से कम होना चाहिए।");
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
        const percent = Math.round((event.loaded / event.total) * 100);

        onProgress(percent);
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
          new Error(result.details || result.error || "PDF Upload असफल हुआ।"),
        );
        return;
      }

      if (!result.success || !result.publicId) {
        reject(new Error("PDF Upload सफल नहीं हुआ।"));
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
      });
    });

    xhr.addEventListener("error", () => {
      reject(new Error("Network Error: PDF Upload नहीं हो पाई।"));
    });

    xhr.addEventListener("abort", () => {
      reject(new Error("PDF Upload रद्द हो गई।"));
    });

    xhr.send(formData);
  });
}

// ======================================
// DOWNLOAD / PRIVATE PDF VIEW
// ======================================

export async function downloadPdfFromStorage(storagePath) {
  if (!storagePath) {
    throw new Error("PDF का ID उपलब्ध नहीं है।");
  }

  const headers = await getAuthHeaders();

  const params = new URLSearchParams({
    public_id: storagePath,
  });

  const response = await fetch(`${WORKER_URL}/pdf?${params.toString()}`, {
    method: "GET",
    headers,
  });

  await handleResponse(response);

  const data = await response.arrayBuffer();

  return new Uint8Array(data);
}

// ======================================
// DELETE PDF
// ======================================

export async function deletePdfFromStorage(storagePath) {
  if (!storagePath) {
    throw new Error("PDF का ID उपलब्ध नहीं है।");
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
    }),
  });

  await handleResponse(response);

  const result = await response.json();

  return result.success === true;
}

// ======================================
// PUBLIC PDF SHARE URL
// Worker endpoint: /share
// ======================================

export function getPublicPdfShareUrl(publicId) {
  if (!publicId) {
    throw new Error("PDF का Public ID उपलब्ध नहीं है।");
  }

  const url = new URL(`${WORKER_URL}/share`);

  url.searchParams.set("public_id", publicId);

  return url.toString();
}

// ======================================
// OLD PUBLIC PDF URL COMPATIBILITY
// ======================================

export function getPublicPdfUrl(storagePath) {
  return getPublicPdfShareUrl(storagePath);
}

// ======================================
// SHARE PUBLIC PDF
// ======================================

export async function sharePublicPdf(
  storagePath,
  title = "My Digital Library PDF",
) {
  const url = getPublicPdfShareUrl(storagePath);

  if (navigator.share) {
    await navigator.share({
      title,
      text: title,
      url,
    });
  } else if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    alert("Public PDF link copy हो गया है।");
  } else {
    prompt("इस PDF का Public Link copy करें:", url);
  }

  return url;
}

// ======================================
// GOOGLE DRIVE COMPATIBILITY FUNCTIONS
// ======================================

export async function connectGoogleDrive() {
  return true;
}

export function getDriveAccessToken() {
  return null;
}

export async function uploadPdfToDrive(file, folderId = "general") {
  return await uploadPdfToStorage(file, folderId);
}

export async function downloadPdfFromDrive(storagePath) {
  return await downloadPdfFromStorage(storagePath);
}
