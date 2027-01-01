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

/**
 * Preserve explicitly selected legacy/optional fields when an edit form omits
 * them. Incoming fields always take precedence; only own properties are copied.
 */
export function mergePreservedFields(existing, incoming, keys = []) {
  const preserved = {};
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(incoming || {}, key) &&
          Object.prototype.hasOwnProperty.call(existing, key)) {
        preserved[key] = existing[key];
      }
    }
  }
  return { ...preserved, ...(incoming || {}) };
}

/** Prefer the V2 field, but accept the legacy UI field during migration. */
export function normalizeAreaLeadCode(area) {
  if (!area || typeof area !== "object") return "";
  if (typeof area.lead_code === "string") return area.lead_code.trim();
  if (typeof area.lead === "string") return area.lead.trim();
  return "";
}


/**
 * Build a read-only floor view from current collection records and legacy
 * areas.floors arrays. Collection records win on the same area/label pair.
 * Legacy IDs are deterministic view keys only; they are never persisted.
 */
export function mergeAreaFloorAssignments(areas = [], floors = []) {
  const areaList = Array.isArray(areas) ? areas : [];
  const floorList = Array.isArray(floors) ? floors : [];
  const areaIds = new Set(areaList.map(area => area?.id).filter(id => typeof id === "string"));
  const keyOf = (areaId, label) => JSON.stringify([areaId, label]);
  const collectionKeys = new Set();
  const collectionRecords = floorList
    .filter(floor => floor && typeof floor.areaId === "string" &&
      typeof floor.label === "string" && floor.label.trim() &&
      areaIds.has(floor.areaId))
    .map(floor => ({ ...floor, label: floor.label.trim(), source: "collection" }));
  for (const floor of collectionRecords) {
    collectionKeys.add(keyOf(floor.areaId, floor.label));
  }

  const legacyRecords = [];
  for (const area of areaList) {
    if (!area || typeof area.id !== "string" || area.floorsMigrated === true || !Array.isArray(area.floors)) continue;
    const seenInArea = new Set();
    for (const rawLabel of area.floors) {
      if (typeof rawLabel !== "string" || !rawLabel.trim()) continue;
      const label = rawLabel.trim();
      const key = keyOf(area.id, label);
      if (seenInArea.has(key) || collectionKeys.has(key)) continue;
      seenInArea.add(key);
      legacyRecords.push({
        id: `legacy:${area.id}:${encodeURIComponent(label)}`,
        areaId: area.id,
        label,
        active: area.active !== false,
        sortOrder: 9999,
        source: "legacy"
      });
    }
  }

  return [...collectionRecords, ...legacyRecords].sort((a, b) =>
    a.areaId.localeCompare(b.areaId) ||
    a.sortOrder - b.sortOrder ||
    a.label.localeCompare(b.label)
  );
}


/**
 * Read-only preflight for one area's legacy floor migration.
 * Every legacy label must have exactly one matching collection record;
 * active state is compared as well, including inactive floor records.
 */
export function checkAreaFloorMigration(area, floors = []) {
  if (!area || typeof area !== "object" || typeof area.id !== "string" || !area.id) {
    throw new TypeError("有效的 area 必須包含 id");
  }
  const legacyLabels = Array.isArray(area.floors)
    ? [...new Set(area.floors.filter(label => typeof label === "string" && label.trim()).map(label => label.trim()))]
    : [];
  const records = (Array.isArray(floors) ? floors : []).filter(
    floor => floor && floor.areaId === area.id &&
      typeof floor.label === "string" && floor.label.trim()
  );
  const byLabel = new Map();
  for (const floor of records) {
    const label = floor.label.trim();
    if (!byLabel.has(label)) byLabel.set(label, []);
    byLabel.get(label).push(floor);
  }
  const missing = [];
  const duplicates = [];
  const stateMismatches = [];
  for (const label of legacyLabels) {
    const matches = byLabel.get(label) || [];
    if (matches.length === 0) {
      missing.push(label);
      continue;
    }
    if (matches.length > 1) duplicates.push(label);
    const expectedActive = area.active !== false;
    if (matches.some(floor => (floor.active !== false) !== expectedActive)) {
      stateMismatches.push(label);
    }
  }
  const extraCollectionLabels = [...byLabel.keys()].filter(label => !legacyLabels.includes(label));
  return {
    areaId: area.id,
    ready: missing.length === 0 && duplicates.length === 0 && stateMismatches.length === 0,
    legacyCount: legacyLabels.length,
    matchedCount: legacyLabels.length - missing.length,
    missing,
    duplicates,
    stateMismatches,
    extraCollectionLabels
  };
}
