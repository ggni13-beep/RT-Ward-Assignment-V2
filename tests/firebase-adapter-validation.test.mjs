import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidDate,
  isCodeList,
  isHexColor,
  isValidTime,
  isRecurrence,
  isSupportStatus,
  mergePreservedFields,
  normalizeAreaLeadCode,
  mergeAreaFloorAssignments,
  checkAreaFloorMigration
} from "../firebase-adapter-validation.js";

test("Gregorian date validation accepts valid dates", () => {
  for (const value of ["2027-01-01", "2028-02-29", "2000-02-29"]) {
    assert.equal(isValidDate(value), true, value);
  }
});

test("Gregorian date validation rejects malformed and impossible dates", () => {
  for (const value of ["2027-02-29", "1900-02-29", "2027-04-31", "2027-13-01", "27-01-01", "", null, 20270101]) {
    assert.equal(isValidDate(value), false, String(value));
  }
});

test("code lists enforce array, item type, item length and maximum count", () => {
  assert.equal(isCodeList(["A", "B"], 2), true);
  assert.equal(isCodeList(["A", "B", "C"], 2), false);
  assert.equal(isCodeList(["A", 2], 2), false);
  assert.equal(isCodeList(["x".repeat(41)], 2), false);
  assert.equal(isCodeList("A", 2), false);
  assert.equal(isCodeList([], -1), false);
});

test("hex colors accept only six-digit RGB hex values", () => {
  assert.equal(isHexColor("#A1b2C3"), true);
  for (const value of ["red", "#fff", "#1234567", "123456", null]) {
    assert.equal(isHexColor(value), false);
  }
});

test("24-hour time validation accepts valid HH:mm values", () => {
  for (const value of ["00:00", "09:05", "13:30", "23:59"]) {
    assert.equal(isValidTime(value), true);
  }
  for (const value of ["24:00", "12:60", "9:05", "12:5", "", null]) {
    assert.equal(isValidTime(value), false);
  }
});

test("round recurrence values are restricted to supported options", () => {
  for (const value of ["weekly", "biweekly", "monthly", "custom"]) {
    assert.equal(isRecurrence(value), true);
  }
  assert.equal(isRecurrence("daily"), false);
  assert.equal(isRecurrence(null), false);
});

test("support status values are restricted to supported options", () => {
  for (const value of ["requested", "assigned", "closed"]) {
    assert.equal(isSupportStatus(value), true);
  }
  assert.equal(isSupportStatus("pending"), false);
  assert.equal(isSupportStatus(null), false);
});

test("area edit preserves legacy optional fields omitted by the edit form", () => {
  const existing = {
    area_code: "W1",
    area_name: "舊名稱",
    staff_codes: ["A", "B"],
    floors: ["14F", "15F"],
    support_staff_codes: ["C"],
    lead_code: "A",
    color: "#123456"
  };
  const edited = mergePreservedFields(existing, {
    area_code: "W1",
    area_name: "新名稱",
    staff_codes: ["A", "B"],
    lead_code: "B",
    color: "#654321"
  }, ["floors", "support_staff_codes"]);

  assert.deepEqual(edited.floors, ["14F", "15F"]);
  assert.deepEqual(edited.support_staff_codes, ["C"]);
  assert.deepEqual(edited.staff_codes, ["A", "B"]);
  assert.equal(edited.lead_code, "B");
  assert.equal(edited.color, "#654321");
  assert.equal(edited.area_name, "新名稱");
});

test("explicitly supplied optional area fields replace existing values", () => {
  const edited = mergePreservedFields({
    floors: ["14F"],
    support_staff_codes: ["C"]
  }, {
    floors: ["16F"],
    support_staff_codes: []
  }, ["floors", "support_staff_codes"]);

  assert.deepEqual(edited.floors, ["16F"]);
  assert.deepEqual(edited.support_staff_codes, []);
});

test("preservation does not add absent legacy fields to new areas", () => {
  const created = mergePreservedFields(null, {
    area_code: "W5",
    area_name: "W5",
    staff_codes: ["D"]
  }, ["floors", "support_staff_codes"]);

  assert.deepEqual(created, {
    area_code: "W5",
    area_name: "W5",
    staff_codes: ["D"]
  });
});

test("area lead mapping accepts legacy lead and prefers lead_code", () => {
  assert.equal(normalizeAreaLeadCode({ lead: " A " }), "A");
  assert.equal(normalizeAreaLeadCode({ lead_code: " B ", lead: "A" }), "B");
  assert.equal(normalizeAreaLeadCode({ lead: "" }), "");
  assert.equal(normalizeAreaLeadCode(null), "");
});


test("legacy area floors are exposed as read-only view records", () => {
  const areas = [{ id: "w1", active: true, floors: ["14F", "15F"] }];
  const result = mergeAreaFloorAssignments(areas, []);
  assert.deepEqual(result.map(({ areaId, label, source }) => ({ areaId, label, source })), [
    { areaId: "w1", label: "14F", source: "legacy" },
    { areaId: "w1", label: "15F", source: "legacy" }
  ]);
  assert.equal(result[0].id, "legacy:w1:14F");
  assert.deepEqual(areas[0].floors, ["14F", "15F"]);
});

test("collection floor records take precedence over matching legacy labels", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", floors: ["14F", "15F"] }],
    [{ id: "f14", areaId: "w1", label: "14F", active: true, sortOrder: 2 }]
  );
  assert.deepEqual(result.map(({ id, label, source }) => ({ id, label, source })), [
    { id: "f14", label: "14F", source: "collection" },
    { id: "legacy:w1:15F", label: "15F", source: "legacy" }
  ]);
});

test("same floor label in different areas remains separate", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", floors: ["7F"] }, { id: "w2", floors: ["7F"] }],
    []
  );
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(item => item.areaId), ["w1", "w2"]);
});

test("collection-only records are retained and orphaned records are ignored", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", floors: [] }],
    [
      { id: "f1", areaId: "w1", label: "8F", active: true, sortOrder: 1 },
      { id: "orphan", areaId: "missing", label: "9F", active: true, sortOrder: 2 }
    ]
  );
  assert.deepEqual(result.map(({ id, source }) => ({ id, source })), [
    { id: "f1", source: "collection" }
  ]);
});

test("floor compatibility merge does not mutate its inputs", () => {
  const areas = [{ id: "w1", floors: [" 14F "] }];
  const floors = [{ id: "f1", areaId: "w1", label: "15F", sortOrder: 1 }];
  const areaSnapshot = structuredClone(areas);
  const floorSnapshot = structuredClone(floors);
  mergeAreaFloorAssignments(areas, floors);
  assert.deepEqual(areas, areaSnapshot);
  assert.deepEqual(floors, floorSnapshot);
});


test("inactive area marks its legacy floor view records inactive", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w2", active: false, floors: ["7F", "8F"] }],
    []
  );
  assert.equal(result.length, 2);
  assert.equal(result.every(item => item.active === false), true);
});

test("inactive collection floor remains inactive and suppresses its legacy duplicate when visible to admin", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", active: true, floors: ["14F", "15F"] }],
    [{ id: "f14", areaId: "w1", label: "14F", active: false, sortOrder: 1 }]
  );
  assert.deepEqual(result.map(({ id, label, active, source }) => ({
    id, label, active, source
  })), [
    { id: "f14", label: "14F", active: false, source: "collection" },
    { id: "legacy:w1:15F", label: "15F", active: true, source: "legacy" }
  ]);
});

test("duplicate legacy labels are collapsed after whitespace normalization", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", floors: ["14F", " 14F ", "", null] }],
    []
  );
  assert.deepEqual(result.map(item => item.label), ["14F"]);
});


test("migrated area no longer exposes legacy floors", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w1", floors: ["14F", "15F"], floorsMigrated: true }],
    [{ id: "f14", areaId: "w1", label: "14F", active: true, sortOrder: 1 }]
  );
  assert.deepEqual(result.map(({ id, label, source }) => ({ id, label, source })), [
    { id: "f14", label: "14F", source: "collection" }
  ]);
});

test("unmigrated area continues to expose legacy floors alongside collection records", () => {
  const result = mergeAreaFloorAssignments(
    [{ id: "w2", floors: ["7F", "8F"], floorsMigrated: false }],
    [{ id: "f7", areaId: "w2", label: "7F", active: true, sortOrder: 1 }]
  );
  assert.deepEqual(result.map(({ label, source }) => ({ label, source })), [
    { label: "7F", source: "collection" },
    { label: "8F", source: "legacy" }
  ]);
});


test("floor migration preflight reports ready only when every legacy floor is matched", () => {
  const result = checkAreaFloorMigration(
    { id: "w1", active: true, floors: ["14F", "15F"] },
    [
      { id: "f14", areaId: "w1", label: "14F", active: true },
      { id: "f15", areaId: "w1", label: "15F", active: true }
    ]
  );
  assert.equal(result.ready, true);
  assert.deepEqual(result.missing, []);
});

test("floor migration preflight detects missing and duplicate records without assuming legacy active state", () => {
  const result = checkAreaFloorMigration(
    { id: "w1", active: true, floors: ["14F", "15F", "16F"] },
    [
      { id: "f14a", areaId: "w1", label: "14F", active: true },
      { id: "f14b", areaId: "w1", label: "14F", active: true },
      { id: "f15", areaId: "w1", label: "15F", active: false }
    ]
  );
  assert.equal(result.ready, false);
  assert.deepEqual(result.missing, ["16F"]);
  assert.deepEqual(result.duplicates, ["14F"]);
  assert.equal(result.ready, false);
});

test("floor migration preflight accepts a matched inactive floor", () => {
  const result = checkAreaFloorMigration(
    { id: "w1", active: true, floors: ["14F"] },
    [{ id: "f14", areaId: "w1", label: "14F", active: false }]
  );
  assert.equal(result.ready, true);
  assert.deepEqual(result.missing, []);
});

test("floor migration preflight ignores records belonging to other areas", () => {
  const result = checkAreaFloorMigration(
    { id: "w1", active: true, floors: ["14F"] },
    [{ id: "f14", areaId: "w2", label: "14F", active: true }]
  );
  assert.deepEqual(result.missing, ["14F"]);
  assert.equal(result.ready, false);
});
