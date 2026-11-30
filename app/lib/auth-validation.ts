import { isRole, type Role } from "./permissions.ts";

export function parseLoginInput(value: unknown): { email: string; password: string } | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  if (typeof body.email !== "string" || typeof body.password !== "string") return null;
  const email = body.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return null;
  if (body.password.length < 1 || Buffer.byteLength(body.password, "utf8") > 72) return null;
  return { email, password: body.password };
}

export function parseCreateUserInput(value: unknown): { name:string; email:string; role:Role; temporaryPassword:string; mustChangePassword:boolean } | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const allowedKeys = new Set(["name", "email", "role", "temporaryPassword", "mustChangePassword"]);
  if (Object.keys(body).some(key => !allowedKeys.has(key))) return null;
  if (typeof body.name !== "string" || typeof body.email !== "string" ||
      typeof body.role !== "string" || typeof body.temporaryPassword !== "string") return null;
  const name = body.name.trim(), email = body.email.trim().toLowerCase(), temporaryPassword = body.temporaryPassword;
  if (name.length < 2 || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 || !isRole(body.role) || temporaryPassword.length < 12 ||
      Buffer.byteLength(temporaryPassword, "utf8") > 72) return null;
  if (body.mustChangePassword !== undefined && body.mustChangePassword !== true) return null;
  return { name, email, role: body.role, temporaryPassword, mustChangePassword: true };
}

export function parseUpdateUserInput(value: unknown): { role?:Role; isActive?:boolean } | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const allowedKeys = new Set(["role", "isActive"]);
  if (Object.keys(body).some(key => !allowedKeys.has(key))) return null;
  const hasRole = Object.hasOwn(body, "role"), hasActive = Object.hasOwn(body, "isActive");
  if ((!hasRole && !hasActive) || (hasRole && !isRole(body.role)) ||
      (hasActive && typeof body.isActive !== "boolean")) return null;
  return { ...(hasRole ? { role: body.role as Role } : {}), ...(hasActive ? { isActive: body.isActive as boolean } : {}) };
}
export function isValidNewPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && Buffer.byteLength(value, "utf8") <= 72;
}
