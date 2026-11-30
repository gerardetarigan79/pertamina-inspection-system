"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, CheckCheck, Clock3, ExternalLink, X } from "lucide-react";
import { isInternalNotificationHref } from "../lib/notification-validation";

type Notification = {
  id: string;
  kind: "alert" | "assignment";
  title: string;
  message: string;
  href: string;
  readAt: string | null;
  createdAt: string;
};

function timeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  }).format(date);
}

export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !Array.isArray(result.notifications)) {
        throw new Error(result?.message ?? "Unable to load notifications.");
      }
      setNotifications(result.notifications as Notification[]);
      setUnreadCount(Number(result.unreadCount) || 0);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => { void refresh(); }, 60_000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  async function openNotification(item: Notification) {
    if (!isInternalNotificationHref(item.href)) {
      setError("This notification has an invalid destination.");
      return;
    }
    if (!item.readAt) {
      try {
        await fetch(`/api/notifications/${encodeURIComponent(item.id)}`, { method: "PATCH" });
      } catch {
        // Navigation is still useful if the read-state update cannot complete.
      }
    }
    window.location.assign(item.href);
  }

  async function markAllRead() {
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.message ?? "Unable to mark notifications as read.");
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update notifications.");
    }
  }

  return (
    <div className="notification-shell">
      <button
        className="icon-button notification-trigger"
        type="button"
        onClick={() => { setOpen(value => !value); if (!open) void refresh(); }}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {unreadCount > 0 ? <BellRing size={18}/> : <Bell size={18}/>}
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <section className="notification-panel" role="dialog" aria-label="In-app notifications">
          <header className="notification-panel-header">
            <div><strong>Notifications</strong><span>{unreadCount} unread</span></div>
            <div className="notification-panel-actions">
              {unreadCount > 0 && <button type="button" onClick={() => void markAllRead()} title="Mark all as read" aria-label="Mark all as read"><CheckCheck size={15}/></button>}
              <button type="button" onClick={() => setOpen(false)} title="Close notifications" aria-label="Close notifications"><X size={16}/></button>
            </div>
          </header>

          {error && <p className="notification-error">{error}</p>}
          <div className="notification-list">
            {loading ? <div className="notification-empty">Loading notifications…</div>
              : notifications.length === 0 ? <div className="notification-empty"><Bell size={19}/><span>No notifications yet.</span></div>
              : notifications.map(item => (
                <button
                  type="button"
                  key={item.id}
                  className={`notification-item ${item.readAt ? "is-read" : "is-unread"}`}
                  onClick={() => void openNotification(item)}
                >
                  <span className={`notification-kind ${item.kind}`}>{item.kind === "alert" ? <BellRing size={14}/> : <ExternalLink size={14}/>}</span>
                  <span className="notification-copy">
                    <strong>{item.title}</strong>
                    <span>{item.message}</span>
                    <small><Clock3 size={11}/> {timeLabel(item.createdAt)}</small>
                  </span>
                  {!item.readAt && <i className="notification-unread-dot" aria-label="Unread"/>}
                </button>
              ))}
          </div>
          <footer className="notification-panel-footer">Showing the latest 30 notifications</footer>
        </section>
      )}
    </div>
  );
}
