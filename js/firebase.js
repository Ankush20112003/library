import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCSuD1pJCJ72vWFf6shY4sRq7RRJCac95c",
  authDomain: "my-digital-library--copy.firebaseapp.com",
  projectId: "my-digital-library--copy",
  storageBucket: "my-digital-library--copy.firebasestorage.app",
  messagingSenderId: "362609540221",
  appId: "1:362609540221:web:9a30f4317172d5c4840514",
  measurementId: "G-EJSYX47D4C",
};

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
