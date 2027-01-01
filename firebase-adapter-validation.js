/**
 * Pure validation helpers shared by the Firebase Adapter and Node tests.
 * No Firebase SDK or browser APIs are required.
 */
export function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export function isCodeList(value, maxItems) {
  return Number.isInteger(maxItems) && maxItems >= 0 &&
    Array.isArray(value) && value.length <= maxItems &&
    value.every(item => typeof item === "string" && item.length <= 40);
}

export function isHexColor(value) {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value);
}

export function isValidTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isRecurrence(value) {
  return ["weekly", "biweekly", "monthly", "custom"].includes(value);
}

export function isSupportStatus(value) {
  return ["requested", "assigned", "closed"].includes(value);
}
