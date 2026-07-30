import assert from "node:assert/strict";
import test from "node:test";
import { canonicalJson, digest } from "../src/canonical.ts";

test("canonical JSON is independent of insertion order", () => {
  const left = { z: 1, nested: { beta: true, alpha: "a" } };
  const right = { nested: { alpha: "a", beta: true }, z: 1 };

  assert.equal(canonicalJson(left), canonicalJson(right));
  assert.equal(digest(left), digest(right));
});

test("canonical JSON rejects values that JSON would silently coerce", () => {
  assert.throws(() => canonicalJson({ value: Number.NaN }), /non-finite/);
  assert.throws(() => canonicalJson({ value: undefined }), /undefined/);
  assert.throws(() => canonicalJson(new Array(1)), /sparse arrays/);
});

test("canonical JSON rejects cycles and non-plain objects", () => {
  const cyclic: { self?: unknown } = {};
  cyclic.self = cyclic;

  assert.throws(() => canonicalJson(cyclic), /cyclic/);
  assert.throws(() => canonicalJson(new Date()), /plain objects/);
});
