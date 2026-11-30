import assert from "node:assert/strict";
import test from "node:test";
import { isMissingAuditSchema } from "../app/lib/audit-errors.ts";

test("recognizes a missing data_change_history relation", () => {
  assert.equal(isMissingAuditSchema({
    code: "42P01",
    message: 'relation "data_change_history" does not exist',
  }), true);
});

test("recognizes a missing assets.asset_uid column", () => {
  assert.equal(isMissingAuditSchema({
    code: "42703",
    message: 'column "asset_uid" does not exist',
  }), true);
});

test("recognizes wrapped missing audit schema errors", () => {
  assert.equal(isMissingAuditSchema({
    cause: { message: 'relation "data_change_history" does not exist' },
  }), true);
});

test("does not mislabel unrelated missing tables as migration 006 failures", () => {
  assert.equal(isMissingAuditSchema({
    code: "42P01",
    message: 'relation "users" does not exist',
  }), false);
});

test("does not mislabel unrelated missing columns as migration 006 failures", () => {
  assert.equal(isMissingAuditSchema({
    code: "42703",
    message: 'column "area" does not exist',
  }), false);
});

test("does not mislabel network or connection failures as missing migration", () => {
  assert.equal(isMissingAuditSchema({
    code: "ECONNREFUSED",
    message: "Connection refused",
  }), false);
  assert.equal(isMissingAuditSchema(new Error("DATABASE_URL is not configured")), false);
});

test("safely rejects non-error inputs", () => {
  assert.equal(isMissingAuditSchema(null), false);
  assert.equal(isMissingAuditSchema("relation does not exist"), false);
});
