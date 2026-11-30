import assert from "node:assert/strict";
import test from "node:test";
import { requirePermission } from "../app/lib/auth.ts";

 feat/us02-role-based-page-protection
const viewer = { id:"00000000-0000-4000-8000-000000000001", name:"Viewer", email:"viewer@example.com", role:"viewer", mustChangePassword:false };
const inspector = { id:"00000000-0000-4000-8000-000000000002", name:"Inspector", email:"inspector@example.com", role:"inspector", mustChangePassword:false };
const admin = { id:"00000000-0000-4000-8000-000000000003", name:"Admin", email:"admin@example.com", role:"admin", mustChangePassword:false };

test("direct viewer request to user administration is forbidden", async () => {
  const result = await requirePermission(new Request("https://example.test/api/admin/users"), "manage_users", async () => viewer);
  assert.equal(result.authorized, false);
  if (!result.authorized) assert.equal(result.response.status, 403);
});

test("admin can pass account management authorization", async () => {
  const result = await requirePermission(new Request("https://example.test/api/admin/users"), "manage_users", async () => admin);
  assert.equal(result.authorized, true);
});

test("a pending password change blocks protected workspace permissions", async () => {
  const pending = { ...admin, mustChangePassword:true };
  const result = await requirePermission(new Request("https://example.test/api/assets"), "read_workspace", async () => pending);
  assert.equal(result.authorized, false);
  if (!result.authorized) assert.equal(result.response.status, 403);
});

test("an unauthenticated direct request is denied", async () => {
  const result = await requirePermission(new Request("https://example.test/api/admin/users"), "manage_users", async () => null);
  assert.equal(result.authorized, false);
  if (!result.authorized) assert.equal(result.response.status, 401);
});

test("viewer is denied direct API access to operational write actions", async () => {
  for (const permission of ["import_data", "write_monitoring", "manage_users", "view_system_health"]) {
    const result = await requirePermission(new Request("https://example.test/api/protected"), permission, async () => viewer);
    assert.equal(result.authorized, false, `viewer should not have ${permission}`);
    if (!result.authorized) assert.equal(result.response.status, 403);
  }
});

test("inspector is allowed operational actions but denied administrator actions", async () => {
  for (const permission of ["import_data", "write_monitoring", "write_inspections", "review_alerts", "manage_work_programs"]) {
    const result = await requirePermission(new Request("https://example.test/api/operational"), permission, async () => inspector);
    assert.equal(result.authorized, true, `inspector should have ${permission}`);
  }
  for (const permission of ["manage_users", "view_system_health"]) {
    const result = await requirePermission(new Request("https://example.test/api/admin"), permission, async () => inspector);
    assert.equal(result.authorized, false, `inspector should not have ${permission}`);
  }
});

test("admin is allowed all protected API actions", async () => {
  for (const permission of ["read_workspace", "write_inspections", "import_data", "write_monitoring",
    "review_alerts", "manage_work_programs", "manage_users", "view_system_health"]) {
    const result = await requirePermission(new Request("https://example.test/api/protected"), permission, async () => admin);
    assert.equal(result.authorized, true, `admin should have ${permission}`);
  }

test("direct viewer request to user administration is forbidden",async()=>{
  const viewer={id:"00000000-0000-4000-8000-000000000001",name:"Viewer",email:"viewer@example.com",role:"viewer",mustChangePassword:false};
  const result=await requirePermission(new Request("https://example.test/api/admin/users"),"manage_users",async()=>viewer);
  assert.equal(result.authorized,false);
  if(!result.authorized) assert.equal(result.response.status,403);
});

test("admin can pass account management authorization",async()=>{
  const admin={id:"00000000-0000-4000-8000-000000000003",name:"Admin",email:"admin@example.com",role:"admin",mustChangePassword:false};
  const result=await requirePermission(new Request("https://example.test/api/admin/users"),"manage_users",async()=>admin);
  assert.equal(result.authorized,true);
});

test("a pending password change blocks protected workspace permissions",async()=>{
  const pending={id:"00000000-0000-4000-8000-000000000004",name:"New User",email:"new@example.com",role:"admin",mustChangePassword:true};
  const result=await requirePermission(new Request("https://example.test/api/assets"),"read_workspace",async()=>pending);
  assert.equal(result.authorized,false);
  if(!result.authorized) assert.equal(result.response.status,403);
});

test("an unauthenticated direct request is denied",async()=>{
  const result=await requirePermission(new Request("https://example.test/api/admin/users"),"manage_users",async()=>null);
  assert.equal(result.authorized,false);
  if(!result.authorized) assert.equal(result.response.status,401);
 main
});
