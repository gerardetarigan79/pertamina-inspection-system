import assert from "node:assert/strict";
import test from "node:test";
import {
  isInternalNotificationHref,
  parseNotificationId,
  workProgramNotificationHref,
} from "../app/lib/notification-validation.ts";

test("accepts only positive-format numeric notification IDs", () => {
  assert.equal(parseNotificationId("42"), "42");
  assert.equal(parseNotificationId(" 42 "), "42");
  assert.equal(parseNotificationId(""), null);
  assert.equal(parseNotificationId("4.2"), null);
  assert.equal(parseNotificationId("-1"), null);
  assert.equal(parseNotificationId("x".repeat(19)), null);
  assert.equal(parseNotificationId(42), null);
});

test("generates an internal work-program detail link", () => {
  const href = workProgramNotificationHref("73");
  assert.equal(href, "/?page=Work%20programs&workProgramId=73");
  assert.equal(workProgramNotificationHref("../73"), null);
});

test("rejects external, protocol-relative, and malformed notification destinations", () => {
  assert.equal(isInternalNotificationHref("/?page=Overview"), true);
  assert.equal(isInternalNotificationHref("//example.com"), false);
  assert.equal(isInternalNotificationHref("https://example.com"), false);
  assert.equal(isInternalNotificationHref("/\\example.com"), false);
  assert.equal(isInternalNotificationHref("/path\r\nInjected"), false);
});
