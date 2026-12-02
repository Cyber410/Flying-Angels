import { beforeEach, expect, it, vi } from "vitest";
import { apiFetch } from "./apiClient";
import {
  deleteNotification, getNotifications, getUnreadCount, markAllNotificationsRead, restoreNotification, setNotificationRead,
} from "./notificationService";

vi.mock("./apiClient");
beforeEach(() => vi.resetAllMocks());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// The server takes the recipient from the session, so no user ID is ever sent.
it("requests the five newest notifications without a user ID", async () => {
  vi.mocked(apiFetch).mockResolvedValue(json({ content: [], unreadCount: 0, totalElements: 0, totalPages: 0, page: 0 }));
  await getNotifications({ filter: "ALL", size: 5 });
  const url = vi.mocked(apiFetch).mock.calls[0][0];
  expect(url).toBe("/api/notifications?filter=ALL&page=0&size=5");
  expect(url).not.toMatch(/user/i);
});

it("passes the Unread filter and the page number", async () => {
  vi.mocked(apiFetch).mockResolvedValue(json({ content: [], unreadCount: 0, totalElements: 0, totalPages: 0, page: 2 }));
  await getNotifications({ filter: "UNREAD", page: 2, size: 20 });
  expect(vi.mocked(apiFetch).mock.calls[0][0]).toBe("/api/notifications?filter=UNREAD&page=2&size=20");
});

it("reads the unread count", async () => {
  vi.mocked(apiFetch).mockResolvedValue(json({ unreadCount: 3 }));
  expect(await getUnreadCount()).toBe(3);
});

it("marks one notification read or unread with PATCH", async () => {
  vi.mocked(apiFetch).mockResolvedValue(json({ id: 4 }));
  await setNotificationRead(4, false);
  expect(apiFetch).toHaveBeenCalledWith("/api/notifications/4", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ read: false }) }));
});

it("marks all as read, deletes and restores with the documented routes", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(json({ undoUntil: "2026-12-01T14:00:05Z" }))
    .mockResolvedValueOnce(json({ id: 4 }));
  await markAllNotificationsRead();
  expect(await deleteNotification(4)).toEqual({ undoUntil: "2026-12-01T14:00:05Z" });
  await restoreNotification(4);
  expect(vi.mocked(apiFetch).mock.calls.map(call => [call[0], call[1]?.method])).toEqual([
    ["/api/notifications/read-all", "POST"], ["/api/notifications/4", "DELETE"], ["/api/notifications/4/restore", "POST"],
  ]);
});

it("shows the server's message when a restore is too late", async () => {
  vi.mocked(apiFetch).mockResolvedValue(json({ message: "The undo period has expired" }, 409));
  await expect(restoreNotification(4)).rejects.toThrow("The undo period has expired");
});
