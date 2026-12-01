// Calls the recipient-owned notification API. The server takes the user from the session,
// so no user ID is ever sent.
import { apiFetch } from "./apiClient";
import { checkResponse } from "./apiResponse";
import type { AppNotification, NotificationFilter, NotificationList } from "../types/notification";

// Lets the bell and the Notifications page refresh each other after a change.
// Same event the dashboard feed uses, so every view stays in step.
export const NOTIFICATIONS_CHANGED = "academy:notifications-updated";

export function announceNotificationsChanged(): void {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

// GET /api/notifications?filter=ALL|UNREAD&page=0&size=20
export async function getNotifications(
  options: { filter?: NotificationFilter; page?: number; size?: number } = {},
  signal?: AbortSignal,
): Promise<NotificationList> {
  const params = new URLSearchParams({
    filter: options.filter ?? "ALL", page: String(options.page ?? 0), size: String(options.size ?? 20),
  });
  const response = await apiFetch(`/api/notifications?${params}`, { signal });
  await checkResponse(response, "Unable to load notifications.");
  return response.json();
}

// GET /api/notifications/unread-count
export async function getUnreadCount(signal?: AbortSignal): Promise<number> {
  const response = await apiFetch("/api/notifications/unread-count", { signal });
  await checkResponse(response, "Unable to load the unread count.");
  const body: { unreadCount: number } = await response.json();
  return body.unreadCount;
}

// PATCH /api/notifications/{id} { read }
export async function setNotificationRead(id: number, read: boolean): Promise<AppNotification> {
  const response = await apiFetch(`/api/notifications/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ read }),
  });
  await checkResponse(response, read ? "Unable to mark the notification as read." : "Unable to mark the notification as unread.");
  return response.json();
}

// POST /api/notifications/read-all
export async function markAllNotificationsRead(): Promise<void> {
  const response = await apiFetch("/api/notifications/read-all", { method: "POST" });
  await checkResponse(response, "Unable to mark all notifications as read.");
}

// DELETE /api/notifications/{id} -> { undoUntil }
export async function deleteNotification(id: number): Promise<{ undoUntil: string }> {
  const response = await apiFetch(`/api/notifications/${id}`, { method: "DELETE" });
  await checkResponse(response, "Unable to delete the notification.");
  return response.json();
}

// POST /api/notifications/{id}/restore (only before the server's undo deadline)
export async function restoreNotification(id: number): Promise<AppNotification> {
  const response = await apiFetch(`/api/notifications/${id}/restore`, { method: "POST" });
  await checkResponse(response, "The notification can no longer be restored.");
  return response.json();
}
