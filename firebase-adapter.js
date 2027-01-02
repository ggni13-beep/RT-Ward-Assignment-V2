/**
 * RT Ward Assignment V2 — Firebase Adapter
 * SDK: Firebase JavaScript CDN 13.5.1
 *
 * This module is intentionally separate from index.html.
 * It provides authenticated reads and audited batch-write methods.
 * It never deploys Firestore Rules or migrates production data.
 */

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { isValidDate, isCodeList, isHexColor, isValidTime, isRecurrence, isSupportStatus, mergePreservedFields, normalizeAreaLeadCode, mergeAreaFloorAssignments, checkAreaFloorMigration } from "./firebase-adapter-validation.js";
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
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Use Firebase Hosting's own origin for Auth helpers when served from web.app.
// Keep the existing firebaseapp.com auth domain on GitHub Pages as a fallback.
const currentHost = globalThis.location?.hostname?.toLowerCase() || "";
const authDomain = currentHost === "rt-ward-assignment-v2.web.app"
  ? "rt-ward-assignment-v2.web.app"
  : "rt-ward-assignment-v2.firebaseapp.com";

const firebaseConfig = Object.freeze({
  apiKey: "AIzaSyCk3KAet_A8t7U71p5matihULjrx2H6u78",
  authDomain,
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
    floorsMigrated: data.floors_migrated === true,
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
    skipDate: data.skip_date || null,
    interval: Number(data.interval) || 1
  };
}

function mapRoundException(docSnap) {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    scheduleId: data.schedule_id || "",
    area: data.area_id || "",
    date: data.date || "",
    action: data.action || "",
    doctor: data.physician || "",
    time: data.planned_time || "",
    note: data.note || ""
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


function requireAdminUser() {
  const user = normalizeUser(auth.currentUser);
  if (!user?.isAdmin) throw new Error("此操作僅限已驗證的 V2 管理者。");
  return user;
}

async function saveWithAudit(collectionName, id, fields, action, { includeCreatedAt = true, preserveFields = [] } = {}) {
  const user = requireAdminUser();
  const targetCollection = collection(db, collectionName);
  const targetRef = id ? doc(db, collectionName, id) : doc(targetCollection);
  const existingSnap = id ? await getDoc(targetRef) : null;
  if (id && !existingSnap.exists()) throw new Error("找不到要更新的資料，請重新整理後再試。");

  const before = existingSnap?.exists() ? existingSnap.data() : null;
  const writeFields = mergePreservedFields(before, fields, preserveFields);
  const payload = {
    ...writeFields,
    ...(includeCreatedAt ? (before?.created_at ? { created_at: before.created_at } : { created_at: serverTimestamp() }) : {}),
    updated_at: serverTimestamp(),
    updated_by: user.uid
  };

  if (collectionName === "supportRequests") {
    payload.requested_by = before?.requested_by || user.uid;
  }

  const batch = writeBatch(db);
  batch.set(targetRef, payload);

  // Keep a public, display-safe mirror in sync with every support request.
  // The public document uses the same ID, but never exposes requested_by or audit data.
  if (collectionName === "supportRequests") {
    const publicRef = doc(db, "publicSupportStatus", targetRef.id);
    batch.set(publicRef, {
      area_id: writeFields.area_id || "",
      source_area_id: writeFields.source_area_id || "",
      date: writeFields.date || "",
      status: writeFields.status || "requested",
      reason: writeFields.reason || "",
      support_staff_codes: Array.isArray(writeFields.support_staff_codes) ? writeFields.support_staff_codes : [],
      ...(before?.created_at ? { created_at: before.created_at } : { created_at: serverTimestamp() }),
      updated_at: serverTimestamp(),
      updated_by: user.uid
    });
  }

  const auditRef = doc(collection(db, "auditLogs"));
  batch.set(auditRef, {
    entity_type: collectionName,
    entity_id: targetRef.id,
    action,
    actor_uid: user.uid,
    created_at: serverTimestamp(),
    ...(writeFields.area_id ? { area_id: writeFields.area_id } : {}),
    ...(writeFields.area_code ? { area_code: writeFields.area_code } : {}),
    ...(before ? { before } : {}),
    after: { ...writeFields, updated_by: user.uid }
  });
  await batch.commit();
  return { id: targetRef.id, ...writeFields, updated_by: user.uid };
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
    // Admins read the full collection so legacy documents without an active
    // field remain visible; mapArea treats missing active as enabled.
    // Non-admin reads stay constrained to active documents by the Rules.
    const snapshot = await getDocs(this.isAdmin() ? source : query(source, where("active", "==", true)));
    return snapshot.docs
      .map(mapArea)
      .filter(area => includeInactive && this.isAdmin() ? true : area.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  },

  async getFloors({ includeInactive = false } = {}) {
    const source = collection(db, "floors");
    // Same legacy compatibility as areas: admins can read all and filter
    // client-side, while non-admins only query active floor documents.
    const snapshot = await getDocs(this.isAdmin() ? source : query(source, where("active", "==", true)));
    return snapshot.docs
      .map(mapFloor)
      .filter(floor => includeInactive && this.isAdmin() ? true : floor.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
  },

  /**
   * Unified display read. Legacy area.floors values are synthesized in memory
   * only; /floors collection records take precedence and no migration occurs.
   */
  async getAreaFloorAssignments({ includeInactive = false } = {}) {
    const [areas, floors] = await Promise.all([
      this.getAreas({ includeInactive }),
      this.getFloors({ includeInactive })
    ]);
    return mergeAreaFloorAssignments(areas, floors);
  },

  /**
   * Admin-only, read-only preflight. Does not write floors or change migration flags.
   */
  async checkAreaFloorMigration(areaId) {
    if (!this.isAdmin()) throw new Error("樓層遷移檢查僅限管理者。");
    const [areas, floors] = await Promise.all([
      this.getAreas({ includeInactive: true }),
      this.getFloors({ includeInactive: true })
    ]);
    const area = areas.find(item => item.id === areaId);
    if (!area) throw new Error("找不到指定區域。");
    return checkAreaFloorMigration(area, floors);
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

  async getRoundExceptions({ fromDate = null } = {}) {
    if (!this.isAdmin()) throw new Error("查房例外紀錄僅限管理者讀取。");
    const source = collection(db, "roundExceptions");
    const snapshot = await getDocs(source);
    return snapshot.docs.map(mapRoundException)
      .filter(item => !fromDate || item.date >= fromDate)
      .sort((a, b) => a.date.localeCompare(b.date));
  },

  async getSupportRequests({ date = null } = {}) {
    if (!this.isAdmin()) throw new Error("支援需求明細僅限管理者讀取。");
    const base = collection(db, "supportRequests");
    const requestQuery = date ? query(base, where("date", "==", date)) : base;
    const snapshot = await getDocs(requestQuery);
    return snapshot.docs.map(mapSupportRequest);
  },


  async saveArea({ id = null, area }) {
    if (!area || typeof area !== "object") throw new TypeError("area 必須是物件");
    const fields = {
      area_code: String(area.area_code || "").trim(),
      area_name: String(area.area_name || "").trim(),
      active: area.active === true,
      sort_order: Number(area.sort_order),
      staff_codes: Array.isArray(area.staff_codes) ? area.staff_codes : [],
      ...(Array.isArray(area.floors) ? { floors: area.floors } : {}),
      ...(Array.isArray(area.support_staff_codes) ? { support_staff_codes: area.support_staff_codes } : {}),
      lead_code: normalizeAreaLeadCode(area),
      color: typeof area.color === "string" ? area.color : "#b9c9d5"
    };
    if (!fields.area_code || fields.area_code.length > 20 || !fields.area_name || fields.area_name.length > 80 ||
        !Number.isFinite(fields.sort_order) || fields.sort_order < 0) throw new Error("區域代碼、名稱或排序值不符合規格。");
    if (!isCodeList(fields.staff_codes, 20) ||
        (fields.floors !== undefined && !isCodeList(fields.floors, 30)) ||
        (fields.support_staff_codes !== undefined && !isCodeList(fields.support_staff_codes, 20))) {
      throw new Error("人員代碼或樓層清單格式不正確。");
    }
    if (fields.lead_code.length > 40) throw new Error("負責人代碼不可超過 40 個字元。");
    if (!isHexColor(fields.color)) throw new Error("區域顏色格式必須為 #RRGGBB。");
    return saveWithAudit("areas", id, fields, id ? "update" : "create", {
      preserveFields: ["floors", "support_staff_codes"]
    });
  },

  async saveFloor({ id = null, floor }) {
    if (!floor || typeof floor !== "object") throw new TypeError("floor 必須是物件");
    const fields = {
      area_id: String(floor.area_id || ""),
      floor_label: String(floor.floor_label || "").trim(),
      active: floor.active === true,
      sort_order: Number(floor.sort_order)
    };
    if (!fields.area_id || !fields.floor_label || fields.floor_label.length > 40 ||
        !Number.isFinite(fields.sort_order) || fields.sort_order < 0) throw new Error("樓層區域、名稱或排序值不符合規格。");
    return saveWithAudit("floors", id, fields, id ? "update" : "create");
  },

  async saveRoundException({ id = null, exception }) {
    if (!exception || typeof exception !== "object") throw new TypeError("exception 必須是物件");
    const fields = {
      schedule_id: String(exception.schedule_id || ""),
      area_id: String(exception.area_id || ""),
      date: String(exception.date || ""),
      action: exception.action || "cancel",
      physician: String(exception.physician || "").trim(),
      planned_time: String(exception.planned_time || ""),
      note: String(exception.note || "暫停查房一次")
    };
    if (!fields.schedule_id || !fields.area_id || !isValidDate(fields.date) ||
        fields.action !== "cancel" || fields.physician.length > 60 ||
        (fields.planned_time !== "" && !isValidTime(fields.planned_time)) ||
        fields.note.length > 300) {
      throw new Error("單次查房例外資料不符合規格。");
    }
    return saveWithAudit("roundExceptions", id, fields, id ? "update" : "create");
  },

  async saveRoundSchedule({ id = null, schedule }) {
    if (!schedule || typeof schedule !== "object") throw new TypeError("schedule 必須是物件");
    const fields = {
      area_id: String(schedule.area_id || ""),
      weekday: Number(schedule.weekday),
      recurrence: schedule.recurrence || "weekly",
      interval: Number(schedule.interval || 1),
      start_date: String(schedule.start_date || ""),
      end_date: schedule.end_date || null,
      physician: String(schedule.physician || "").trim(),
      planned_time: String(schedule.planned_time || ""),
      active: schedule.active === true,
      skip_date: schedule.skip_date || null
    };
    if (!fields.area_id || !Number.isInteger(fields.weekday) || fields.weekday < 1 || fields.weekday > 7) {
      throw new Error("查房區域及星期設定不正確。");
    }
    if (!isRecurrence(fields.recurrence) ||
        !Number.isInteger(fields.interval) || fields.interval < 1 || fields.interval > 52) {
      throw new Error("查房週期或間隔設定不正確。");
    }
    if (!fields.physician || fields.physician.length > 60 || !isValidDate(fields.start_date) ||
        (fields.end_date !== null && (!isValidDate(fields.end_date) || fields.end_date < fields.start_date)) ||
        !isValidTime(fields.planned_time)) {
      throw new Error("查房醫師、日期或時間設定不正確。");
    }
    return saveWithAudit("roundSchedules", id, fields, id ? "update" : "create");
  },

  async saveSupportRequest({ id = null, request }) {
    if (!request || typeof request !== "object") throw new TypeError("request 必須是物件");
    const fields = {
      area_id: String(request.area_id || ""),
      source_area_id: String(request.source_area_id || ""),
      date: String(request.date || ""),
      status: request.status || "requested",
      reason: String(request.reason || ""),
      support_staff_codes: Array.isArray(request.support_staff_codes) ? request.support_staff_codes : []
    };
    if (!fields.area_id || fields.source_area_id.length > 80 || !isValidDate(fields.date) ||
        !isSupportStatus(fields.status) || fields.reason.length > 300 ||
        !isCodeList(fields.support_staff_codes, 20)) {
      throw new Error("支援需求欄位不符合規格，請檢查區域、日期、狀態及人員清單。");
    }
    return saveWithAudit("supportRequests", id, fields, id ? "update" : "create");
  },

  async savePublicSupportStatus({ id = null, status }) {
    if (!status || typeof status !== "object") throw new TypeError("status 必須是物件");
    const fields = {
      area_id: String(status.area_id || ""),
      date: String(status.date || ""),
      status: status.status || "requested",
      support_staff_codes: Array.isArray(status.support_staff_codes) ? status.support_staff_codes : []
    };
    if (!fields.area_id || !isValidDate(fields.date) ||
        !["requested", "assigned", "closed"].includes(fields.status) ||
        !isCodeList(fields.support_staff_codes, 20)) {
      throw new Error("公開支援狀態欄位不符合規格，請檢查區域、日期、狀態及人員清單。");
    }
    return saveWithAudit("publicSupportStatus", id, fields, id ? "update" : "create", { includeCreatedAt: false });
  },

  async getPublicSupportStatus({ date = null } = {}) {
    const base = collection(db, "publicSupportStatus");
    const requestQuery = date ? query(base, where("date", "==", date)) : base;
    const snapshot = await getDocs(requestQuery);
    return snapshot.docs.map(mapSupportRequest);
  },

  // Reconcile the public, display-safe projection from the private source.
  // This repairs both missing and stale public documents without changing
  // supportRequests or exposing requested_by / audit-log contents.
  async syncPublicSupportStatuses() {
    const user = requireAdminUser();
    const snapshot = await getDocs(collection(db, "supportRequests"));
    let synced = 0;
    for (let offset = 0; offset < snapshot.docs.length; offset += 450) {
      const group = snapshot.docs.slice(offset, offset + 450);
      const batch = writeBatch(db);
      for (const snap of group) {
        const data = snap.data();
        const publicRef = doc(db, "publicSupportStatus", snap.id);
        batch.set(publicRef, {
          area_id: data.area_id || data.target_area_id || "",
          source_area_id: data.source_area_id || "",
          date: data.date || "",
          status: data.status || "requested",
          reason: data.reason || "",
          support_staff_codes: Array.isArray(data.support_staff_codes) ? data.support_staff_codes : [],
          ...(data.created_at ? { created_at: data.created_at } : { created_at: serverTimestamp() }),
          updated_at: serverTimestamp(),
          updated_by: user.uid
        }, { merge: false });
      }
      await batch.commit();
      synced += group.length;
    }
    return synced;
  }
});

export { firebaseConfig };
