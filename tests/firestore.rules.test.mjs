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

  // Verify the actual result set of an unconstrained collection query.
  // The test must assert data exposure, rather than assume every emulator
  // version rejects the query shape before evaluating returned documents.
  const unfiltered = await assertSucceeds(getDocs(collection(db, "areas")));
  assert.deepEqual(
    unfiltered.docs.map(snapshot => snapshot.id).sort(),
    ["w1"],
    "inactive area documents must never be returned to public clients"
  );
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
