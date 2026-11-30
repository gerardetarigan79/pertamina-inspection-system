import assert from "node:assert/strict";
import test from "node:test";
import { canAccessPage, hasPermission, rolesForPermission } from "../app/lib/permissions.ts";

test("Work programs page is available to Admin and Inspector only", () => {
  assert.equal(canAccessPage("admin", "Work programs"), true);
  assert.equal(canAccessPage("inspector", "Work programs"), true);
  assert.equal(canAccessPage("viewer", "Work programs"), false);
});

test("manage_work_programs is granted to Admin and Inspector only", () => {
  assert.equal(hasPermission("admin", "manage_work_programs"), true);
  assert.equal(hasPermission("inspector", "manage_work_programs"), true);
  assert.equal(hasPermission("viewer", "manage_work_programs"), false);
  assert.deepEqual(rolesForPermission("manage_work_programs"), ["admin", "inspector"]);
});
