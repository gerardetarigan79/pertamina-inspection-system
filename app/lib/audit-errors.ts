/** Returns true only when the specific US-14 audit schema is missing. */
export function isMissingAuditSchema(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const value = error as { code?: unknown; message?: unknown; cause?: unknown };
  const message = [
    typeof value.message === "string" ? value.message : "",
    value.cause && typeof value.cause === "object" &&
      typeof (value.cause as { message?: unknown }).message === "string"
      ? (value.cause as { message: string }).message
      : "",
  ].join(" ");

  if (value.code === "42P01") {
    return /relation ["']?data_change_history["']? does not exist/i.test(message);
  }
  if (value.code === "42703") {
    return /column ["']?asset_uid["']? does not exist/i.test(message);
  }

  // Some adapters wrap the PostgreSQL error and omit its SQLSTATE.
  return (
    /relation ["']?data_change_history["']? does not exist/i.test(message) ||
    /column ["']?asset_uid["']? does not exist/i.test(message)
  );
}
