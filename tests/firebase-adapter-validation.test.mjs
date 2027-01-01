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
  normalizeAreaLeadCode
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
