import type { AppNotification } from "../types/notification";

// Fictional notifications for component tests.
export function buildNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 1,
    type: "NOMINATION",
    title: "You were nominated for Winter Demo Meet",
    message: "Please confirm your availability.",
    createdAt: "2026-12-01T14:00:00Z",
    readAt: null,
    destination: { kind: "MEET", meetId: 2 },
    ...overrides,
  };
}
