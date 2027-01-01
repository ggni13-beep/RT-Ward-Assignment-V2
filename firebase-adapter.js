/**
 * RT Ward Assignment V2 — Firebase Adapter
 * SDK: Firebase JavaScript CDN 13.5.1
 *
 * This module is intentionally separate from index.html.
 * It does not publish Firestore Rules or write/migrate Firestore data.
 * Firestore operations will fail until reviewed Rules are deployed.
 */

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  query,
  where,
  orderBy
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = Object.freeze({
  apiKey: "AIzaSyCk3KAet_A8t7U71p5matihULjrx2H6u78",
  authDomain: "rt-ward-assignment-v2.firebaseapp.com",
  projectId: "rt-ward-assignment-v2",
  storageBucket: "rt-ward-assignment-v2.firebasestorage.app",
  messagingSenderId: "889607150284",
  appId: "1:889607150284:web:c4e81ff2ca59f6cd928069"
});

const ADMIN_EMAILS = Object.freeze([
  "yamaymama@gmail.com",
  "white19880212@gmail.com",
  "a0903333627@gmail.com",
  "e117090033@gmail.com",
  "willmot0505@gmail.com",
  "ntuhrtebook@gmail.com",
  "ggni13@gmail.com"
].map(email => email.toLowerCase()));

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

function normalizeUser(user) {
  if (!user) return null;
  const email = (user.email || "").trim().toLowerCase();
  return Object.freeze({
    uid: user.uid,
    email,
    displayName: user.displayName || "",
    photoURL: user.photoURL || "",
    emailVerified: user.emailVerified === true,
    isAdmin: user.emailVerified === true && ADMIN_EMAILS.includes(email)
  });
}

function mapArea(docSnap) {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    code: data.area_code || data.code || docSnap.id.toUpperCase(),
    name: data.area_name || data.name || data.area_code || docSnap.id.toUpperCase(),
    floors: Array.isArray(data.floors) ? data.floors.filter(x => typeof x === "string") : [],
    lead: typeof data.lead_code === "string" ? data.lead_code : (typeof data.lead === "string" ? data.lead : ""),
    leadCode: typeof data.lead_code === "string" ? data.lead_code : "",
    staff: Array.isArray(data.staff_codes)
      ? data.staff_codes.filter(x => typeof x === "string")
      : (Array.isArray(data.staff) ? data.staff.filter(x => typeof x === "string") : []),
    active: data.active !== false,
    color: typeof data.color === "string" ? data.color : "#b9c9d5",
    sortOrder: Number.isFinite(data.sort_order) ? data.sort_order : 9999
  };
}

function mapFloor(docSnap) {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    areaId: data.area_id || "",
    label: data.floor_label || "",
    active: data.active !== false,
    sortOrder: Number.isFinite(data.sort_order) ? data.sort_order : 9999
  };
}

function mapSchedule(docSnap) {
  const data = docSnap.data();
  const recurrenceMap = { weekly: "每週", biweekly: "隔週", monthly: "每月", custom: "自訂" };
  return {
    id: docSnap.id,
    area: data.area_id || "",
    day: Number(data.weekday) || 1,
    doctor: data.physician || "",
    time: data.planned_time || "",
    cycle: recurrenceMap[data.recurrence] || data.recurrence || "每週",
    active: data.active !== false,
    startDate: data.start_date || "",
    endDate: data.end_date || null,
    interval: Number(data.interval) || 1
  };
}

function mapSupportRequest(docSnap) {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    areaId: data.area_id || data.target_area_id || "",
    sourceAreaId: data.source_area_id || "",
    date: data.date || "",
    status: data.status || "requested",
    reason: data.reason || "",
    staff: Array.isArray(data.support_staff_codes) ? data.support_staff_codes : []
  };
}

export const RTWardFirebase = Object.freeze({
  projectId: firebaseConfig.projectId,

  get currentUser() {
    return normalizeUser(auth.currentUser);
  },

  async signIn() {
    const result = await signInWithPopup(auth, googleProvider);
    const user = normalizeUser(result.user);
    if (!user?.isAdmin) {
      await signOut(auth);
      throw new Error("此 Google 帳號不在 V2 管理者白名單，或電子郵件尚未完成驗證。");
    }
    return user;
  },

  async signOut() {
    await signOut(auth);
  },

  onAuthStateChanged(callback) {
    if (typeof callback !== "function") throw new TypeError("callback 必須是函式");
    return onAuthStateChanged(auth, user => callback(normalizeUser(user)));
  },

  isAdmin(user = auth.currentUser) {
    return normalizeUser(user)?.isAdmin === true;
  },

  async getAreas({ includeInactive = false } = {}) {
    const source = collection(db, "areas");
    const canReadInactive = includeInactive && this.isAdmin();
    const snapshot = await getDocs(canReadInactive ? source : query(source, where("active", "==", true)));
    return snapshot.docs
      .map(mapArea)
      .filter(area => includeInactive || area.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  },

  async getFloors({ includeInactive = false } = {}) {
    const source = collection(db, "floors");
    const canReadInactive = includeInactive && this.isAdmin();
    const snapshot = await getDocs(canReadInactive ? source : query(source, where("active", "==", true)));
    return snapshot.docs
      .map(mapFloor)
      .filter(floor => includeInactive || floor.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
  },

  async getRoundSchedules({ includeInactive = false } = {}) {
    const source = collection(db, "roundSchedules");
    const canReadInactive = includeInactive && this.isAdmin();
    const snapshot = await getDocs(canReadInactive ? source : query(source, where("active", "==", true)));
    return snapshot.docs
      .map(mapSchedule)
      .filter(item => includeInactive || item.active)
      .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  },

  async getSupportRequests({ date = null } = {}) {
    if (!this.isAdmin()) throw new Error("支援需求明細僅限管理者讀取。");
    const base = collection(db, "supportRequests");
    const requestQuery = date ? query(base, where("date", "==", date)) : base;
    const snapshot = await getDocs(requestQuery);
    return snapshot.docs.map(mapSupportRequest);
  },

  async getPublicSupportStatus({ date = null } = {}) {
    const base = collection(db, "publicSupportStatus");
    const requestQuery = date ? query(base, where("date", "==", date)) : base;
    const snapshot = await getDocs(requestQuery);
    return snapshot.docs.map(mapSupportRequest);
  }
});

export { firebaseConfig };
