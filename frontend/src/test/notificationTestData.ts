import type { AppNotification, NotificationList } from "../types/notification";

// Fictional notifications for component tests.
export function buildNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 1,
    type: "NOMINATION",
    title: "You were nominated for Winter Demo Meet",
    message: "Please confirm your availability.",
    createdAt: "2026-12-01T14:00:00Z",
    readAt: null,
    destination: "/meets/2",
    ...overrides,
  };
}

// Wraps notifications in the backend's Inbox shape.
export function inbox(content: AppNotification[], unreadCount = content.filter(item => !item.readAt).length, totalPages = 1, page = 0): NotificationList {
  return { content, unreadCount, totalElements: content.length, totalPages, page };
}
