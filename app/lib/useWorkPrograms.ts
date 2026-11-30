"use client";

import { useCallback, useEffect, useState } from "react";

/** Subset of a work program (US-17) used as the follow-up of an alert. */
export type FollowUpProgram = {
  id: string;
  assetId: string;
  assetName: string;
  department: string;
  findingDescription: string;
  findingReference: string | null;
  workDescription: string;
  pic: string;
  dueDate: string;
  status: string;
};

/**
 * Read-only view of work programs. The API needs the manage_work_programs
 * permission, so a viewer gets `forbidden` (not an error) and the UI simply
 * says it is unavailable for that role.
 */
export function useWorkPrograms() {
  const [programs, setPrograms] = useState<FollowUpProgram[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/work-programs", { cache: "no-store" });
      if (response.status === 403) { setForbidden(true); setPrograms([]); return; }
      const payload = await response.json();
      if (!response.ok || !payload.success || !Array.isArray(payload.programs)) {
        throw new Error(payload.message ?? "Unable to load work programs.");
      }
      setForbidden(false);
      setPrograms(payload.programs as FollowUpProgram[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load work programs.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return { programs, ready, error, forbidden, reload: load };
}
