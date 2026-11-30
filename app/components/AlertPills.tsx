import type { AlertLevel, ReviewStatus } from "../lib/alerts";

export function LevelPill({ level }: { level: AlertLevel }) {
  return <span className={`status-pill cond-pill ${level.toLowerCase()}`}><i />{level}</span>;
}

export function ReviewPill({ status }: { status: ReviewStatus }) {
  return <span className={`review-pill ${status.toLowerCase()}`}><i />{status}</span>;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
