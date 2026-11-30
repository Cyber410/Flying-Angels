// UC-14: notification bell, All Notifications page, filters, read controls and delete with Undo.
// The notification API is mocked, so these tests run before the backend exists.
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y.ts";
import { mockSession } from "./helpers.ts";

type Item = { id: number; type: string; title: string; message: string; createdAt: string; readAt: string | null;
  destination: { kind: string; meetId: number | null } | null };

const fixtures = (): Item[] => [
  { id: 1, type: "NOMINATION", title: "Nominated for Winter Demo Meet", message: "Please confirm your availability.", createdAt: "2026-12-01T14:00:00Z", readAt: null, destination: { kind: "MEET", meetId: 2 } },
  { id: 2, type: "PROGRAM_PUBLISHED", title: "Program published for Winter Demo Meet", message: "The schedule is ready.", createdAt: "2026-11-30T14:00:00Z", readAt: "2026-11-30T15:00:00Z", destination: { kind: "PROGRAM", meetId: 2 } },
];

// A small in-memory notification API for one test.
async function mockNotifications(page: Page, start: Item[] = fixtures()) {
  let items = [...start];
  const deleted = new Map<number, Item>();
  const unread = () => items.filter(item => !item.readAt).length;
  await page.route("**/api/notifications/unread-count", route => route.fulfill({ json: { unreadCount: unread() } }));
  await page.route("**/api/notifications/read-all", route => { items = items.map(item => ({ ...item, readAt: item.readAt ?? "2026-12-01T16:00:00Z" })); return route.fulfill({ status: 204 }); });
  await page.route(/\/api\/notifications\/\d+\/restore$/, route => {
    const id = Number(route.request().url().split("/").at(-2));
    const item = deleted.get(id)!; deleted.delete(id); items = [...items, item].sort((a, b) => a.id - b.id);
    return route.fulfill({ json: item });
  });
  await page.route(/\/api\/notifications\/\d+$/, route => {
    const id = Number(route.request().url().split("/").pop());
    if (route.request().method() === "DELETE") {
      deleted.set(id, items.find(item => item.id === id)!); items = items.filter(item => item.id !== id);
      return route.fulfill({ json: { undoUntil: new Date(Date.now() + 5000).toISOString() } });
    }
    const { read } = route.request().postDataJSON();
    items = items.map(item => item.id === id ? { ...item, readAt: read ? "2026-12-01T16:00:00Z" : null } : item);
    return route.fulfill({ json: items.find(item => item.id === id) });
  });
  await page.route(/\/api\/notifications\?/, route => {
    const url = new URL(route.request().url());
    const list = url.searchParams.get("filter") === "UNREAD" ? items.filter(item => !item.readAt) : items;
    const limit = Number(url.searchParams.get("limit") ?? 20);
    return route.fulfill({ json: { items: list.slice(0, limit), unreadCount: unread(), nextCursor: null } });
  });
}

test("bell shows the unread count and opens the five newest", async ({ page }) => {
  await mockSession(page, "ADMIN");
  await mockNotifications(page);
  await page.route("**/api/meets/2", route => route.fulfill({ json: { meet: { id: 2, name: "Winter Demo Meet", meetDate: "2026-12-10", endDate: null, location: "Toronto", externalUrl: null, eventCount: 0 }, events: [] } }));
  await page.goto("/notifications");

  const bell = page.getByRole("button", { name: "Notifications, 1 unread" });
  await expect(bell).toBeVisible();
  await bell.click();
  const dropdown = page.getByRole("region", { name: "Recent notifications" });
  await expect(dropdown.getByRole("button", { name: /Nominated for Winter Demo Meet/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "notification-dropdown");

  await dropdown.getByRole("button", { name: /Nominated for Winter Demo Meet/ }).click();
  await expect(page).toHaveURL(/\/meets\/2$/);
  await expect(page.getByRole("button", { name: "Notifications" })).toBeVisible();
});

test("Notifications page filters, marks read and marks all read", async ({ page }) => {
  await mockSession(page, "ADMIN");
  await mockNotifications(page);
  await page.goto("/notifications");

  await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "notifications-page");

  await page.getByRole("button", { name: "Unread (1)" }).click();
  await expect(page.getByText("Nominated for Winter Demo Meet")).toBeVisible();
  await expect(page.getByText("Program published for Winter Demo Meet")).toBeHidden();

  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByText("All notifications read.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

test("delete removes at once and Undo restores the notification", async ({ page }) => {
  await mockSession(page, "ADMIN");
  await mockNotifications(page);
  await page.goto("/notifications");

  await page.getByRole("button", { name: "Delete: Program published for Winter Demo Meet" }).click();
  await expect(page.getByText("Program published for Winter Demo Meet")).toBeHidden();
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Program published for Winter Demo Meet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark as unread: Program published for Winter Demo Meet" })).toBeVisible();
});

test("empty state when the user has no notifications", async ({ page }) => {
  await mockSession(page, "ATHLETE");
  await mockNotifications(page, []);
  await page.goto("/portal/notifications");
  await expect(page.getByText("You have no notifications.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});
