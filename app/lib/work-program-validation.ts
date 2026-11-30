export const WORK_PROGRAM_STATUSES = [
  "Planned",
  "In Progress",
  "Completed",
  "On Hold",
  "Cancelled",
] as const;

export type WorkProgramStatus = (typeof WORK_PROGRAM_STATUSES)[number];

export type WorkProgramInput = {
  assetId: string;
  findingDescription: string;
  findingReference: string | null;
  workDescription: string;
  pic: string;
  dueDate: string;
  status: WorkProgramStatus;
};

const ALLOWED_KEYS = new Set([
  "assetId",
  "findingDescription",
  "findingReference",
  "workDescription",
  "pic",
  "dueDate",
  "status",
]);

function textValue(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length >= min && normalized.length <= max ? normalized : null;
}

function optionalTextValue(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized.length <= max ? (normalized || null) : undefined;
}

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) === value;
}

/** Strict allowlist and validation shared by work-program create/update APIs. */
export function parseWorkProgramInput(value: unknown): WorkProgramInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !ALLOWED_KEYS.has(key))) return null;

  const assetId = textValue(body.assetId, 1, 100);
  const findingDescription = textValue(body.findingDescription, 5, 2000);
  const findingReference = optionalTextValue(body.findingReference, 120);
  const workDescription = textValue(body.workDescription, 5, 2000);
  const pic = textValue(body.pic, 2, 160);
  const dueDate = textValue(body.dueDate, 10, 10);
  const status = body.status === undefined ? "Planned" : body.status;

  if (!assetId || /[\u0000-\u001f\u007f]/.test(assetId)) return null;
  if (!findingDescription || findingReference === undefined || !workDescription || !pic) return null;
  if (!dueDate || !isValidDate(dueDate)) return null;
  if (typeof status !== "string" ||
      !(WORK_PROGRAM_STATUSES as readonly string[]).includes(status)) return null;

  return {
    assetId,
    findingDescription,
    findingReference,
    workDescription,
    pic,
    dueDate,
    status: status as WorkProgramStatus,
  };
}
