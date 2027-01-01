import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidDate,
  isCodeList,
  isHexColor,
  isValidTime,
  isRecurrence,
  isSupportStatus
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
