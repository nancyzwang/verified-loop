import { createHash } from "node:crypto";

function normalize(value: unknown, ancestors: WeakSet<object>): unknown {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON cannot encode non-finite numbers");
    }
    return value;
  }

  if (typeof value !== "object") {
    throw new TypeError(`Canonical JSON cannot encode ${typeof value}`);
  }

  if (ancestors.has(value)) {
    throw new TypeError("Canonical JSON cannot encode cyclic values");
  }
  ancestors.add(value);

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value)) {
        throw new TypeError("Canonical JSON cannot encode sparse arrays");
      }
    }
    const normalized = value.map((item) => normalize(item, ancestors));
    ancestors.delete(value);
    return normalized;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Canonical JSON only accepts plain objects");
  }

  const record = value as Record<string, unknown>;
  const normalized = Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, normalize(record[key], ancestors)]),
  );
  ancestors.delete(value);
  return normalized;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value, new WeakSet()));
}

export function digest(value: unknown): string {
  return `sha256:${createHash("sha256").update(canonicalJson(value)).digest("hex")}`;
}
