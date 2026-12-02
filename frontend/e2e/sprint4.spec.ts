import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y.ts";

type ProgramFixture = { revision: number; publishedRevision: number; publishedAt: string | null; cancelled: boolean; content: unknown };

const meet = { id: 2, name: "Winter Invitational", meetDate: "2026-12-10", startDate: "2026-12-10", endDate: "2026-12-11", location: "Toronto", externalUrl: null, eventCount: 1 };
const event = { id: 10, name: "100m", meetId: 2, meetName: meet.name, eventDate: meet.meetDate, location: "Track", category: { id: 1, name: "100M", rankingOrder: "ASC" }, rankingOrder: "ASC", participantCount: 0 };

async function fixture(page: Page, initialRole = "ADMIN") {
  const state = {
    role: initialRole,
    draft: { revision: 0, publishedRevision: 0, publishedAt: null, cancelled: false, content: { instructions: "", days: [] } } as ProgramFixture,
    published: null as ProgramFixture | null,
    deleted: false,
    events: [event],
  };
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    let json: unknown;
    if (path === "/api/csrf") json = { headerName: "X-CSRF-TOKEN", token: "fixture" };
    else if (path === "/api/auth/me") json = { authenticationRequired: true, user: { id: 1, name: "Demo User", email: "demo@example.test", role: state.role, active: true, athleteId: state.role === "ATHLETE" ? 7 : null }, permissions: state.role === "ADMIN" ? ["READ_STAFF", "MANAGE_MEETS", "MANAGE_USERS", "MANAGE_ATHLETES", "IMPORT", "EXPORT", "MANAGE_RESULTS", "MANAGE_AVAILABILITY"] : state.role === "COACH" ? ["READ_STAFF", "MANAGE_RESULTS", "MANAGE_AVAILABILITY"] : [] };
    else if (path === "/api/notifications/unread-count") json = { unreadCount: state.deleted ? 0 : 1 };
    else if (path === "/api/notifications/1" && request.method() === "DELETE") { state.deleted = true; json = { undoUntil: new Date(Date.now() + 5000).toISOString() }; }
    else if (path === "/api/notifications/1/restore") { state.deleted = false; json = {}; }
    else if (path === "/api/notifications") json = { content: state.deleted ? [] : [{ id: 1, title: meet.name, message: "Please submit availability", type: "NOMINATION", destination: "/portal", createdAt: "2026-12-01T14:00:00Z", readAt: null }], unreadCount: state.deleted ? 0 : 1, totalElements: state.deleted ? 0 : 1, totalPages: 1, page: 0 };
    else if (path.includes("/dashboard")) json = { statistics: { "Upcoming meets": 1, "Pending responses": 0 }, meets: [{ ...meet, nominatedAthletes: 4, pendingResponses: 0 }], actions: [], nextEvent: null, allCaughtUp: true };
    else if (path === "/api/portal/meets/2") json = { meetName: meet.name, startDate: meet.startDate, endDate: meet.endDate, location: meet.location };
    else if (path === "/api/meets/2") json = { meet, events: state.events };
    else if (path === "/api/event-categories") json = [{ id: 1, name: "100m", rankingOrder: "ASC" }, { id: 2, name: "200M", rankingOrder: "ASC" }];
    else if (path === "/api/events" && request.method() === "POST") {
      const body = request.postDataJSON();
      const created = { ...event, id: 11, name: body.name, eventDate: body.eventDate, category: { id: 2, name: "200M", rankingOrder: "ASC" }, participantCount: 0 };
      state.events.push(created); json = created;
    }
    else if (path === "/api/events/10" || path === "/api/events/11") json = { event: state.events.find(item => path.endsWith(`/${item.id}`)), results: [], participants: [] };
    else if (path === "/api/meets/2/program/draft") {
      if (request.method() === "PUT") state.draft = { ...state.draft, revision: state.draft.revision + 1, content: request.postDataJSON().content };
      json = state.draft;
    } else if (path === "/api/meets/2/program/publish") {
      state.draft = { ...state.draft, publishedRevision: state.draft.revision, publishedAt: new Date().toISOString() };
      state.published = structuredClone(state.draft); json = state.draft;
    } else if (path.startsWith("/api/portal/meets/2/")) json = state.published;
    else return route.fulfill({ status: 404, json: { message: `No fixture for ${path}` } });
    return route.fulfill({ json });
  });
  return state;
}

test("staff create and publish a TBC session; athletes retain the published version after draft edits", { tag: "@a11y" }, async ({ page }) => {
  const state = await fixture(page);
  await page.goto("/meets/2?tab=program");
  await expect(page.getByLabel("General meet instructions")).toBeVisible();
  await expectNoSeriousA11yViolations(page, "program-editor");
  await page.getByLabel("General meet instructions").fill("Published instructions");
  await page.getByRole("button", { name: "+ Add Day", exact: true }).click();
  await page.getByLabel("Daily instructions").fill("Bring running shoes");
  await page.getByRole("button", { name: "Save Day", exact: true }).click();
  await page.getByRole("button", { name: "+ Add Session", exact: true }).click();
  await page.getByRole("combobox", { name: "Meet event", exact: true }).selectOption("10");
  await page.getByLabel("Location", { exact: true }).fill("East track");
  await expectNoSeriousA11yViolations(page, "add-session-dialog");
  await page.getByRole("button", { name: "Save Session", exact: true }).click();
  await expect(page.getByText("All changes saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Program preview" })).toContainText("TBC");
  await expectNoSeriousA11yViolations(page, "program-preview");
  await page.getByRole("button", { name: "Close preview", exact: true }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Program published", { exact: true })).toBeVisible();
  await page.getByLabel("General meet instructions").fill("Private draft instructions");
  await expect(page.getByText("All changes saved", { exact: true })).toBeVisible();
  state.role = "ATHLETE";
  await page.goto("/portal/meets/2/program");
  await expect(page.getByText("Published instructions", { exact: true })).toBeVisible();
  await expect(page.getByText("Private draft instructions", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, "published-program");
  await page.getByRole("button", { name: "My Schedule", exact: true }).click();
  await expect(page.getByText("East track", { exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "my-schedule");
});

test("mobile Coach dashboard exposes all meets and permitted navigation", { tag: "@a11y" }, async ({ page }) => {
  await fixture(page, "COACH");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Upcoming Meets", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit Program", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage Users", exact: true })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, "coach-dashboard");
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "coach-dashboard-menu-open");
  await expect(page.getByRole("link", { name: "Users", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => {
    const viewport = globalThis as unknown as { document: { documentElement: { scrollWidth: number } }; innerWidth: number };
    return viewport.document.documentElement.scrollWidth <= viewport.innerWidth;
  })).toBe(true);
});

test("notification deletion is immediate and Undo restores it", { tag: "@a11y" }, async ({ page }) => {
  await fixture(page, "ATHLETE");
  await page.goto("/notifications");
  await expect(page.getByText("Please submit availability", { exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "notifications");
  await page.getByRole("button", { name: `Delete: ${meet.name}` }).click();
  await expect(page.getByText("No notifications yet.", { exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "notifications-undo-toast");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Please submit availability", { exact: true })).toBeVisible();
});


test("Program Add Event reuses event creation and restores the session form with the new event selected", async ({ page }) => {
  const state = await fixture(page);
  await page.goto("/meets/2?tab=program");
  await page.getByRole("button", { name: "+ Add Day", exact: true }).click();
  await page.getByRole("button", { name: "Save Day", exact: true }).click();
  await page.getByRole("button", { name: "+ Add Session", exact: true }).click();
  const session = page.getByRole("dialog", { name: "Add Session", exact: true });
  await session.getByLabel("Location", { exact: true }).fill("East track");
  await session.getByRole("combobox", { name: "Round", exact: true }).selectOption("FINAL");
  await session.getByRole("button", { name: "+ Add Event", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add Events", exact: true });
  await add.getByRole("checkbox", { name: "200M", exact: true }).check();
  await add.getByRole("button", { name: "Add Selected (1)", exact: true }).click();
  await expect(session.getByRole("combobox", { name: "Meet event", exact: true })).toHaveValue("11");
  await expect(session.getByRole("combobox", { name: "Round", exact: true })).toHaveValue("FINAL");
  await expect(session.getByLabel("Location", { exact: true })).toHaveValue("East track");
  await session.getByRole("button", { name: "Save Session", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("Final");
  expect(state.events.map(item => item.participantCount)).toEqual([0, 0]);
});

// Appearance follows the device initially, then preserves an explicit choice across reloads.
test("theme follows the device and remembers keyboard changes", async ({ page }) => {
  await fixture(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Dark mode", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
});
