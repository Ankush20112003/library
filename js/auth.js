import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { auth } from "./firebase.js";

// Check existing login
onAuthStateChanged(auth, (user) => {
  if (user) {
    window.location.replace("dashboard.html");
  }
});

// Login Form
const loginForm = document.getElementById("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const button = loginForm.querySelector("button");
    button.disabled = true;
    button.textContent = "Logging in...";

    try {
      await signInWithEmailAndPassword(auth, email, password);

      window.location.href = "dashboard.html";
    } catch (error) {
      let message = "Login failed. Please try again.";

      if (
        error.code === "auth/invalid-credential" ||
        error.code === "auth/wrong-password" ||
        error.code === "auth/user-not-found"
      ) {
        message = "Email या Password गलत है।";
      } else if (error.code === "auth/invalid-email") {
        message = "कृपया सही Email Address डालें।";
      } else if (error.code === "auth/too-many-requests") {
        message = "बहुत बार प्रयास हुआ है। थोड़ी देर बाद कोशिश करें।";
      } else if (error.code === "auth/network-request-failed") {
        message = "Internet Connection चेक करें।";
      } else if (error.code === "auth/operation-not-allowed") {
        message = "Firebase में Email/Password Login Enable करें।";
      }

      alert(message);
      console.error("Firebase Login Error:", error);

      button.disabled = false;
      button.textContent = "Login to My Library";
    }
  });
}
