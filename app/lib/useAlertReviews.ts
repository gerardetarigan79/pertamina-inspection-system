"use client";

import { useCallback, useEffect, useState } from "react";
import type { AlertReview } from "./alerts";
import type { AlertReviewInput } from "./alert-review-validation";

/** Alert review records (status, note, reviewer, time) stored in Neon. */
export function useAlertReviews() {
  const [reviews, setReviews] = useState<AlertReview[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/alerts/reviews", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success || !Array.isArray(payload.reviews)) {
        throw new Error(payload.message ?? "Unable to load alert reviews.");
      }
      setReviews(payload.reviews as AlertReview[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load alert reviews.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  /** Throws with the server's message on failure so the form can show it. */
  const save = useCallback(async (input: AlertReviewInput) => {
    const response = await fetch("/api/alerts/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const payload = await response.json();
    if (!response.ok || !payload.success || !payload.review) throw new Error(payload.message ?? "Unable to save the review.");
    const saved = payload.review as AlertReview;
    setReviews(current => [saved, ...current.filter(r => r.alertKey !== saved.alertKey)]);
    return saved;
  }, []);

  return { reviews, ready, error, reload, save };
}
