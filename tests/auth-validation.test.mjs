import assert from "node:assert/strict";
import test from "node:test";
import { parseLoginInput, parseCreateUserInput, parseUpdateUserInput, isValidNewPassword } from "../app/lib/auth-validation.ts";

test("login validation normalizes email and rejects invalid data",()=>{
  assert.deepEqual(parseLoginInput({email:" ADMIN@example.com ",password:"temp"}),{email:"admin@example.com",password:"temp"});
  assert.equal(parseLoginInput({email:"bad",password:"x"}),null);
});

test("user creation requires valid role, name and temporary password",()=>{
  const input={name:"Inspector A",email:"inspector@example.com",role:"inspector",temporaryPassword:"Temporary-1234"};
  assert.equal(parseCreateUserInput(input)?.mustChangePassword,true);
  assert.equal(parseCreateUserInput({...input,role:"owner"}),null);
  assert.equal(parseCreateUserInput({...input,temporaryPassword:"short"}),null);
  assert.equal(parseCreateUserInput({...input,isActive:false}),null);
  assert.equal(parseCreateUserInput({...input,mustChangePassword:false}),null);
});

test("updates validate explicit supported fields only",()=>{
  assert.deepEqual(parseUpdateUserInput({role:"viewer",isActive:false}),{role:"viewer",isActive:false});
  assert.equal(parseUpdateUserInput({}),null);
  assert.equal(parseUpdateUserInput({isActive:"false"}),null);
  assert.equal(isValidNewPassword("Temporary-1234"),true);
  assert.equal(isValidNewPassword("short"),false);
});


test("account creation normalizes email and forces first-login password change by default", () => {
  const input = parseCreateUserInput({
    name: " Inspector A ",
    email: " INSPECTOR@EXAMPLE.COM ",
    role: "inspector",
    temporaryPassword: "Temporary-1234",
  });
  assert.deepEqual(input, {
    name: "Inspector A",
    email: "inspector@example.com",
    role: "inspector",
    temporaryPassword: "Temporary-1234",
    mustChangePassword: true,
  });
});

test("account creation accepts each supported role and rejects malformed accounts", () => {
  const base = { name: "User One", email: "user@example.com", temporaryPassword: "Temporary-1234" };
  for (const role of ["admin", "inspector", "viewer"]) {
    assert.equal(parseCreateUserInput({ ...base, role })?.role, role);
  }
  assert.equal(parseCreateUserInput({ ...base, name: "A", role: "viewer" }), null);
  assert.equal(parseCreateUserInput({ ...base, email: "not-an-email", role: "viewer" }), null);
  assert.equal(parseCreateUserInput({ ...base, role: "superadmin" }), null);
  assert.equal(parseCreateUserInput({ ...base, temporaryPassword: "short", role: "viewer" }), null);
  assert.equal(parseCreateUserInput({ ...base, temporaryPassword: "x".repeat(73), role: "viewer" }), null);
});

test("account update accepts role edits independently from status changes", () => {
  assert.deepEqual(parseUpdateUserInput({ role: "viewer" }), { role: "viewer" });
  assert.deepEqual(parseUpdateUserInput({ role: "admin" }), { role: "admin" });
  assert.deepEqual(parseUpdateUserInput({ isActive: false }), { isActive: false });
  assert.deepEqual(parseUpdateUserInput({ isActive: true }), { isActive: true });
});

test("account update rejects role escalation to unknown role and malformed status", () => {
  assert.equal(parseUpdateUserInput({ role: "superadmin" }), null);
  assert.equal(parseUpdateUserInput({ role: null }), null);
  assert.equal(parseUpdateUserInput({ isActive: "false" }), null);
  assert.equal(parseUpdateUserInput({ role: "viewer", isActive: 0 }), null);
  assert.equal(parseUpdateUserInput({ role: "viewer", isActive: true, name: "Changed" }), null);
});
