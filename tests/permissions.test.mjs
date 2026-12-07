import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessPage,
  canPerformAction,
  hasPermission,
  rolesForPermission,
  routePermission,
} from "../app/lib/permissions.ts";

test("viewer has read-only access to workspace pages", () => {
  assert.equal(canAccessPage("viewer", "Dashboard"), true);
  assert.equal(canAccessPage("viewer", "Assessment"), true);
  assert.equal(canAccessPage("viewer", "Asset evaluation"), true);
  assert.equal(canAccessPage("viewer", "Overview"), false, "the old name no longer exists");
  assert.equal(canAccessPage("viewer", "Asset register"), true);
  assert.equal(canAccessPage("viewer", "Inspection records"), true);
  assert.equal(canAccessPage("viewer", "Asset condition"), true);
  assert.equal(canAccessPage("viewer", "Data integration"), false);
  assert.equal(canAccessPage("viewer", "Reports"), false);
  assert.equal(canAccessPage("viewer", "Work programs"), false);
  assert.equal(canAccessPage("viewer", "User management"), false);
  assert.equal(canAccessPage("viewer", "Unknown page"), false);
});

test("inspector receives operational pages but not administrator-only pages", () => {
  assert.equal(canAccessPage("inspector", "Data integration"), true);
  assert.equal(canAccessPage("inspector", "Reports"), true);
  assert.equal(canAccessPage("inspector", "Work programs"), true);
  assert.equal(canAccessPage("inspector", "User management"), false);
});

test("admin can access all defined pages", () => {
  const pages = ["Dashboard", "Assessment", "Asset evaluation", "Asset register", "Inspection records", "Corrosion Mitigation and Monitoring",
    "Production data", "Asset condition", "Data integration", "Reports", "Work programs", "User management"];
  for (const page of pages) assert.equal(canAccessPage("admin", page), true);
});

test("viewer cannot perform write or administration actions", () => {
  assert.equal(canPerformAction("viewer", "import_pipeline_inspections"), false);
  assert.equal(canPerformAction("viewer", "create_monitoring_record"), false);
  assert.equal(canPerformAction("viewer", "delete_monitoring_record"), false);
  assert.equal(canPerformAction("viewer", "manage_users"), false);
  assert.equal(canPerformAction("viewer", "export_reports"), false);
  assert.equal(canPerformAction("viewer", "save_reports_pdf"), false);
  assert.equal(canPerformAction("viewer", "unknown_action"), false);
  assert.equal(canPerformAction("viewer", "create_asset"), false);
  assert.equal(canPerformAction("viewer", "update_asset"), false);
  assert.equal(hasPermission("viewer", "manage_assets"), false);
});

test("inspector can import and write operational data but cannot administer accounts", () => {
  assert.equal(canPerformAction("inspector", "import_pipeline_inspections"), true);
  assert.equal(canPerformAction("inspector", "create_monitoring_record"), true);
  assert.equal(canPerformAction("inspector", "delete_monitoring_record"), true);
  assert.equal(canPerformAction("inspector", "manage_users"), false);
  assert.equal(canPerformAction("inspector", "view_system_health"), false);
  assert.equal(canPerformAction("inspector", "export_reports"), true);
  assert.equal(canPerformAction("inspector", "save_reports_pdf"), true);
  assert.equal(canPerformAction("inspector", "create_asset"), false);
  assert.equal(canPerformAction("inspector", "update_asset"), false);
  assert.equal(hasPermission("inspector", "manage_assets"), false);
});

test("admin can perform every defined action", () => {
  for (const action of ["import_pipeline_inspections", "create_monitoring_record",
    "delete_monitoring_record", "manage_users", "view_system_health", "export_reports", "save_reports_pdf", "create_asset", "update_asset"]) {
    assert.equal(canPerformAction("admin", action), true);
  }
});

test("route protection defaults authenticated pages to workspace access", () => {
  assert.equal(routePermission("/"), "read_workspace");
  assert.equal(routePermission("/reports"), "read_workspace");
  assert.equal(routePermission("/admin"), "manage_users");
  assert.equal(routePermission("/admin/users"), "manage_users");
});

test("existing permission helper retains the role matrix", () => {
  assert.equal(hasPermission("viewer", "read_workspace"), true);
  assert.equal(hasPermission("viewer", "write_inspections"), false);
  assert.equal(hasPermission("inspector", "import_data"), true);
  assert.equal(hasPermission("inspector", "manage_users"), false);
  assert.deepEqual(rolesForPermission("manage_users"), ["admin"]);
  assert.deepEqual(rolesForPermission("view_system_health"), ["admin"]);
  assert.deepEqual(rolesForPermission("manage_assets"), ["admin"]);
});
