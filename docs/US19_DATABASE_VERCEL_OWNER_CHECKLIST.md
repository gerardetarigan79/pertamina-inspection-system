# US-19 — In-app notifications: database and deployment owner checklist

This story adds persistent per-user notifications for overdue work-program alerts and recognized work-program assignments. It uses the existing Neon connection and authentication secret; no additional Vercel environment variable is introduced.

## Required merge and migration order

The repository uses stacked pull requests. Merge and retarget the chain in order so each dependency is present:

1. Authentication and permissions foundation.
2. Account management and asset management.
3. Data correction history.
4. Work programs (US-17).
5. In-app notifications (US-19).

After the US-17 migration is present, apply `database/migrations/008_in_app_notifications.sql` to the **same Neon project and database branch** used by the deployed application. Keep the prerequisite migrations 001–007 (including authentication and work-program tables) applied in their established order.

## Neon checks

Run the migration once against the intended application branch, then verify:

```sql
SELECT to_regclass('public.user_notifications') AS notifications_table;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'user_notifications'
ORDER BY ordinal_position;

SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'user_notifications'
ORDER BY indexname;
```

The table is scoped to a user through `user_id`, cascades cleanup when an account is deleted, stores the notification kind/title/message/internal destination, and tracks `read_at`. A unique per-user event key prevents duplicate rows from repeated feed refreshes.

## Notification behavior

- Overdue alert: the notification feed creates one alert per overdue work program for each active Admin and Inspector. A program is overdue when its due date is before the database's current date and its status is neither Completed nor Cancelled.
- Assignment: when a work program is created or its PIC changes, the API looks for an active Admin or Inspector whose account name or email exactly matches the PIC (case-insensitive). If one matching account exists, that user receives an assignment notification. A free-text team name or a PIC that does not match an account is not guessed or automatically mapped.
- The bell displays the current user's unread count and latest 30 notifications. Opening a notification marks it read and navigates to its work-program detail. Mark-all-as-read updates only the signed-in user's notifications.
- API handlers independently require an authenticated session and scope list/read updates to the authenticated user's ID. A user cannot read or mark another user's notification as read.

## Vercel deployment

No new environment variables are required. Continue using the existing pooled `DATABASE_URL` and `AUTH_SECRET`. Deploy only after the database migration and preceding PR chain are available in the project's deployment branch.

The repository's previous deployment check was associated with a Vercel project owned by a different team than the connected account could inspect. The owner should confirm the correct project/team and review build logs for this PR; do not infer a build failure reason from the status alone.

## Smoke test

1. Sign in as Admin or Inspector and confirm the bell loads and shows an unread count.
2. Create a work program with a past due date and an open status. Refresh the feed and confirm one overdue alert appears for active Admin/Inspector users.
3. Mark the alert read; confirm the unread count decreases. Mark all read and confirm the count becomes zero.
4. Create a work program with a PIC exactly matching another active Inspector's account name or email. Confirm only the matched account receives an assignment notification and its link opens the matching work program.
5. Edit the program's PIC to another matching account and confirm the newly assigned person receives a notification.
6. Sign in as Viewer and verify the viewer can read and clear only their own feed, but cannot open the Work programs page.
7. Try updating another user's notification ID while authenticated as a different account; expect HTTP 404 because the row is not owned by the requester.
8. Confirm no new environment variable is required and verify the deployment's database points to the same Neon branch where migration 008 was applied.
