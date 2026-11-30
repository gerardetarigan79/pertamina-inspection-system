import assert from "node:assert/strict";
import test from "node:test";
import { hasPermission, rolesForPermission } from "../app/lib/permissions.ts";

test("every authenticated role can read its own notification feed", () => {
  assert.equal(hasPermission("admin", "read_workspace"), true);
  assert.equal(hasPermission("inspector", "read_workspace"), true);
  assert.equal(hasPermission("viewer", "read_workspace"), true);
  assert.deepEqual(rolesForPermission("read_workspace"), ["admin", "inspector", "viewer"]);
});

test("only Admin and Inspector can open work-program details from assignment and overdue alerts", () => {
  assert.equal(hasPermission("admin", "manage_work_programs"), true);
  assert.equal(hasPermission("inspector", "manage_work_programs"), true);
  assert.equal(hasPermission("viewer", "manage_work_programs"), false);
});
