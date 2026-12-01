import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotificationBell from "./NotificationBell";
import { getNotifications, getUnreadCount, setNotificationRead } from "../services/notificationService";
import { buildNotification, inbox } from "../test/notificationTestData";

vi.mock("../services/notificationService", async importOriginal => ({
  ...(await importOriginal<typeof import("../services/notificationService")>()),
  getNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  setNotificationRead: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

function renderBell() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <NotificationBell />
      <Routes>
        <Route path="/" element={<p>Home</p>} />
        <Route path="/meets/:meetId" element={<p>Meet page</p>} />
        <Route path="/portal" element={<p>Portal page</p>} />
        <Route path="/notifications" element={<p>All notifications page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("notification bell", () => {
  it("shows the unread count and the five newest notifications", async () => {
    const items = Array.from({ length: 8 }, (_, index) => buildNotification({ id: index + 1, title: `Notification ${index + 1}` }));
    vi.mocked(getUnreadCount).mockResolvedValue(8);
    vi.mocked(getNotifications).mockResolvedValue(inbox(items, 8, 2));
    renderBell();

    const bell = await screen.findByRole("button", { name: "Notifications, 8 unread" });
    await userEvent.click(bell);

    const dropdown = await screen.findByRole("region", { name: "Recent notifications" });
    expect(await within(dropdown).findAllByRole("button")).toHaveLength(5);
    expect(within(dropdown).getByText("Notification 1")).toBeInTheDocument();
    expect(within(dropdown).queryByText("Notification 6")).not.toBeInTheDocument();
    expect(getNotifications).toHaveBeenCalledWith({ filter: "ALL", size: 5 }, expect.anything());
  });

  it("marks an unread notification read and opens its meet", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(1);
    vi.mocked(getNotifications).mockResolvedValue(inbox([buildNotification()], 1));
    vi.mocked(setNotificationRead).mockResolvedValue(buildNotification({ readAt: "2026-12-01T15:00:00Z" }));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: /Notifications/ }));
    await userEvent.click(await screen.findByRole("button", { name: /You were nominated/ }));

    expect(setNotificationRead).toHaveBeenCalledWith(1, true);
    expect(await screen.findByText("Meet page")).toBeInTheDocument();
  });

  it("keeps an already-read notification read when opened", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([buildNotification({ readAt: "2026-12-01T15:00:00Z" })], 0));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("button", { name: /You were nominated/ }));

    expect(setNotificationRead).not.toHaveBeenCalled();
    expect(await screen.findByText("Meet page")).toBeInTheDocument();
  });

  it("follows the page the server chose, such as the athlete portal", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([buildNotification({ readAt: "2026-12-01T15:00:00Z", destination: "/portal" })], 0));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("button", { name: /You were nominated/ }));
    expect(await screen.findByText("Portal page")).toBeInTheDocument();
  });

  it("never follows a destination outside the app", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([buildNotification({ readAt: "x", destination: "//evil.example" })], 0));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("button", { name: /You were nominated/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This item is no longer available.");
    expect(screen.getByText("Home")).toBeInTheDocument();
  });

  it("shows a message when the linked content is no longer available", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([buildNotification({ readAt: "x", destination: null })], 0));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("button", { name: /You were nominated/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This item is no longer available.");
    expect(screen.getByText("Home")).toBeInTheDocument();
  });

  it("shows an empty state and hides the count when there are no notifications", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([], 0));
    renderBell();

    const bell = await screen.findByRole("button", { name: "Notifications" });
    await userEvent.click(bell);
    expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
  });

  it("hides the count quietly if the notification API is unavailable", async () => {
    vi.mocked(getUnreadCount).mockRejectedValue(new Error("Not found"));
    renderBell();
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("closes with Escape and opens View all", async () => {
    vi.mocked(getUnreadCount).mockResolvedValue(0);
    vi.mocked(getNotifications).mockResolvedValue(inbox([], 0));
    renderBell();

    await userEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    await screen.findByRole("region", { name: "Recent notifications" });
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Recent notifications" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("link", { name: "View all notifications" }));
    expect(await screen.findByText("All notifications page")).toBeInTheDocument();
  });
});
