const ID_PATTERN = /^\d{1,18}$/;

export function parseNotificationId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return ID_PATTERN.test(id) ? id : null;
}

export function workProgramNotificationHref(value: unknown): string | null {
  const id = parseNotificationId(value);
  return id ? "/?page=Work%20programs&workProgramId=" + id : null;
}

export function isInternalNotificationHref(value: unknown): value is string {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\") &&
    !/[\r\n]/.test(value);
}
