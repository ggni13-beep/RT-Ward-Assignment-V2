import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp
} from "firebase/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rules = fs.readFileSync(
  path.join(__dirname, "..", "firestore.rules.v2.draft"),
  "utf8"
);

let env;
const projectId = "rt-ward-assignment-v2-rules-test";
const adminEmail = "ggni13@gmail.com";
const adminUid = "test-admin-uid";
const regularUid = "test-regular-uid";

const area = (active = true) => ({
  area_code: "W1",
  area_name: "W1",
  active,
  sort_order: 1,
  staff_codes: ["K"],
  floors: ["14F"],
  floors_migrated: false,
  updated_by: adminUid
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules }
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "areas/w1"), area(true));
    await setDoc(doc(db, "areas/w2"), { ...area(false), area_code: "W2", area_name: "W2" });
    await setDoc(doc(db, "floors/w1-14f"), {
      area_id: "w1",
      floor_label: "14F",
      active: true,
      sort_order: 1,
      updated_by: adminUid
    });
    await setDoc(doc(db, "floors/w1-13f"), {
      area_id: "w1",
      floor_label: "13F",
      active: false,
      sort_order: 2,
      updated_by: adminUid
    });
    await setDoc(doc(db, "supportRequests/private-1"), {
      area_id: "w1",
      source_area_id: "w2",
      date: "2027-01-02",
      status: "requested",
      reason: "coverage",
      requested_by: adminUid,
      support_staff_codes: ["K"],
      updated_by: adminUid
    });
    await setDoc(doc(db, "publicSupportStatus/public-1"), {
      area_id: "w1",
      date: "2027-01-02",
      status: "assigned",
      support_staff_codes: ["K"],
      updated_by: adminUid
    });
    await setDoc(doc(db, "auditLogs/log-1"), {
      entity_type: "area",
      entity_id: "w1",
      action: "created",
      actor_uid: adminUid,
      created_at: new Date()
    });
  });
});

function adminDb() {
  return env.authenticatedContext(adminUid, {
    email: adminEmail,
    email_verified: true
  }).firestore();
}

function regularDb() {
  return env.authenticatedContext(regularUid, {
    email: "staff@example.com",
    email_verified: true
  }).firestore();
}

test("anonymous user can read active area but not inactive area", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, "areas/w1")));
  await assertFails(getDoc(doc(db, "areas/w2")));
});

test("admin can read inactive area; regular user cannot", async () => {
  await assertSucceeds(getDoc(doc(adminDb(), "areas/w2")));
  await assertFails(getDoc(doc(regularDb(), "areas/w2")));
});

test("admin can read inactive floors; anonymous user cannot", async () => {
  await assertSucceeds(getDoc(doc(adminDb(), "floors/w1-13f")));
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "floors/w1-13f")));
});

// Regression check: public list results must exclude inactive area documents.
test("public list query exposes active areas only", async () => {
  const db = env.unauthenticatedContext().firestore();

  // Explicitly constrained query is the supported public access pattern.
  const constrained = await assertSucceeds(
    getDocs(query(collection(db, "areas"), where("active", "==", true)))
  );
  assert.deepEqual(constrained.docs.map(snapshot => snapshot.id), ["w1"]);

  // Firestore Rules do not filter query results. An unconstrained public
  // query must be rejected because it could include inactive area documents.
  await assertFails(getDocs(collection(db, "areas")));
});

test("only admin can create a valid area with own updated_by", async () => {
  const payload = {
    area_code: "W5",
    area_name: "W5",
    active: true,
    sort_order: 5,
    staff_codes: ["A"],
    updated_by: adminUid
  };
  await assertSucceeds(setDoc(doc(adminDb(), "areas/w5"), payload));
  await assertFails(setDoc(doc(regularDb(), "areas/w6"), { ...payload, updated_by: regularUid }));
});

test("area accepts lead_code and hex color, and rejects invalid values", async () => {
  const db = adminDb();
  const base = {
    area_code: "W8",
    area_name: "W8",
    active: true,
    sort_order: 8,
    staff_codes: ["A"],
    lead_code: "A",
    color: "#A1b2C3",
    updated_by: adminUid
  };
  await assertSucceeds(setDoc(doc(db, "areas/area-style-valid"), base));
  await assertFails(setDoc(doc(db, "areas/area-style-bad-color"), {
    ...base, color: "red"
  }));
  await assertFails(setDoc(doc(db, "areas/area-style-bad-lead"), {
    ...base, lead_code: 123
  }));
});

test("area accepts boolean floors_migrated and rejects non-boolean values", async () => {
  const db = adminDb();
  const base = {
    area_code: "W9",
    area_name: "W9",
    active: true,
    sort_order: 9,
    staff_codes: ["A"],
    floors_migrated: true,
    updated_by: adminUid
  };
  await assertSucceeds(setDoc(doc(db, "areas/floors-migrated-valid"), base));
  await assertFails(setDoc(doc(db, "areas/floors-migrated-invalid"), {
    ...base, floors_migrated: "true"
  }));
});

test("area rejects non-string staff codes", async () => {
  const payload = {
    area_code: "W6",
    area_name: "W6",
    active: true,
    sort_order: 6,
    staff_codes: ["A", 7],
    updated_by: adminUid
  };
  await assertFails(setDoc(doc(adminDb(), "areas/w6"), payload));
});

test("public can read sanitized support status but not private support request", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, "publicSupportStatus/public-1")));
  await assertFails(getDoc(doc(db, "supportRequests/private-1")));
});

test("only admin can read audit logs", async () => {
  await assertSucceeds(getDoc(doc(adminDb(), "auditLogs/log-1")));
  await assertFails(getDoc(doc(regularDb(), "auditLogs/log-1")));
});

test("admin can create custom round schedule with end_date null", async () => {
  const payload = {
    area_id: "w1",
    weekday: 2,
    recurrence: "custom",
    interval: 1,
    start_date: "2027-01-05",
    end_date: null,
    physician: "Test physician",
    planned_time: "13:30",
    active: true,
    updated_by: adminUid
  };
  await assertSucceeds(setDoc(doc(adminDb(), "roundSchedules/custom-1"), payload));
});

test("round schedule rejects invalid time", async () => {
  const payload = {
    area_id: "w1",
    weekday: 2,
    recurrence: "weekly",
    interval: 1,
    start_date: "2027-01-05",
    end_date: null,
    physician: "Test physician",
    planned_time: "25:70",
    active: true,
    updated_by: adminUid
  };
  await assertFails(setDoc(doc(adminDb(), "roundSchedules/bad-time"), payload));
});

test("support request update preserves original requested_by", async () => {
  const db = adminDb();
  await assertSucceeds(updateDoc(doc(db, "supportRequests/private-1"), {
    status: "assigned",
    updated_by: adminUid
  }));
});

test("date validation accepts real Gregorian dates and rejects impossible dates", async () => {
  const db = adminDb();
  const base = {
    area_id: "w1",
    weekday: 2,
    recurrence: "weekly",
    interval: 1,
    end_date: null,
    physician: "Test physician",
    planned_time: "13:30",
    active: true,
    updated_by: adminUid
  };

  await assertSucceeds(setDoc(doc(db, "roundSchedules/date-valid-leap"), {
    ...base, start_date: "2028-02-29"
  }));
  await assertFails(setDoc(doc(db, "roundSchedules/date-invalid-leap"), {
    ...base, start_date: "2027-02-29"
  }));
  await assertFails(setDoc(doc(db, "roundSchedules/date-invalid-month"), {
    ...base, start_date: "2027-13-01"
  }));
  await assertFails(setDoc(doc(db, "roundSchedules/date-invalid-day"), {
    ...base, start_date: "2027-04-31"
  }));
});

test("optional created_at and updated_at fields require Firestore timestamps", async () => {
  const db = adminDb();
  const base = {
    area_code: "W7",
    area_name: "W7",
    active: true,
    sort_order: 7,
    staff_codes: ["A"],
    updated_by: adminUid
  };

  await assertSucceeds(setDoc(doc(db, "areas/timestamp-valid"), {
    ...base, created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, "areas/timestamp-invalid-string"), {
    ...base, created_at: "2027-01-01T00:00:00Z"
  }));
  await assertFails(setDoc(doc(db, "areas/timestamp-invalid-number"), {
    ...base, updated_at: 1798761600
  }));
});

test("admin can create a one-time round cancellation exception without changing the schedule", async () => {
  const db = adminDb();
  await assertSucceeds(setDoc(doc(db, "roundExceptions/pause-w1-20270104"), {
    schedule_id: "schedule-w1-monday",
    area_id: "w1",
    date: "2027-01-04",
    action: "cancel",
    physician: "Test physician",
    planned_time: "10:30",
    note: "暫停查房一次",
    updated_by: adminUid
  }));
  await assertFails(setDoc(doc(regularDb(), "roundExceptions/unauthorized"), {
    schedule_id: "schedule-w1-monday",
    area_id: "w1",
    date: "2027-01-04",
    action: "cancel",
    physician: "Test physician",
    planned_time: "10:30",
    note: "暫停查房一次",
    updated_by: regularUid
  }));
  await assertFails(setDoc(doc(db, "roundExceptions/invalid-date"), {
    schedule_id: "schedule-w1-monday",
    area_id: "w1",
    date: "2027-02-30",
    action: "cancel",
    physician: "Test physician",
    planned_time: "10:30",
    note: "暫停查房一次",
    updated_by: adminUid
  }));
});

test("public users can read schedule exception status but cannot create or modify it", async () => {
  const publicDb = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(publicDb, "roundExceptions/pause-w1-20270104")));
  await assertFails(setDoc(doc(publicDb, "roundExceptions/public-write"), {
    schedule_id: "schedule-w1-monday",
    area_id: "w1",
    date: "2027-01-04",
    action: "cancel",
    physician: "Test physician",
    planned_time: "10:30",
    note: "暫停查房一次",
    updated_by: "anonymous"
  }));
});
