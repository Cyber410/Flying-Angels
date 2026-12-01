// Header bell: unread count and the five most recent notifications (UC-14).
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  announceNotificationsChanged, getNotifications, getUnreadCount, NOTIFICATIONS_CHANGED, setNotificationRead,
} from "../services/notificationService";
import type { AppNotification } from "../types/notification";
import type { UserRole } from "../types/auth";
import { notificationPath, notificationsPagePath, notificationTime, notificationTypeLabel } from "../utils/notificationDisplay";
import "./NotificationBell.css";

const REFRESH_MS = 60_000;

export default function NotificationBell({ role }: { role: UserRole | undefined }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Keep the badge current. If the API is unavailable, the badge stays hidden instead of showing an error.
  const refreshCount = useCallback(async (signal?: AbortSignal) => {
    try { setCount(await getUnreadCount(signal)); } catch { if (!signal?.aborted) setCount(0); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
        getUnreadCount(controller.signal)
      .then(value => setCount(value))
      .catch(() => { if (!controller.signal.aborted) setCount(0); });
    const timer = window.setInterval(() => void refreshCount(), REFRESH_MS);
    const onChange = () => void refreshCount();
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener(NOTIFICATIONS_CHANGED, onChange); };
  }, [refreshCount]);

  // Load the five newest whenever the dropdown opens.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    getNotifications({ filter: "ALL", limit: 5 }, controller.signal)
      .then(list => { if (!controller.signal.aborted) { setItems(list.items.slice(0, 5)); setCount(list.unreadCount); } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load notifications."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open]);

  // Close on Escape or on a click outside the dropdown.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onClick = (event: MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [open]);

  // Opening an unread item marks it read; an already-read item stays read.
  async function openNotification(notification: AppNotification) {
    if (!notification.readAt) {
      try { await setNotificationRead(notification.id, true); announceNotificationsChanged(); }
      catch { /* Still navigate; the count reconciles on the next refresh. */ }
    }
    const path = notificationPath(notification, role);
    if (!path) { setMessage("This item is no longer available."); return; }
    setOpen(false);
    navigate(path);
  }

  // Reset the dropdown state in the click handler, not in an effect.
  function toggle() {
    if (!open) { setLoading(true); setError(""); setMessage(""); }
    setOpen(value => !value);
  }

  const label = count > 0 ? `Notifications, ${count} unread` : "Notifications";

  return (
    <div className="notification-bell" ref={wrapper}>
      <button ref={button} type="button" className="notification-bell-button" aria-label={label}
        aria-expanded={open} aria-controls="notification-dropdown" onClick={toggle}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
        {count > 0 && <span className="notification-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </button>

      {open && (
        <div id="notification-dropdown" className="notification-dropdown" role="region" aria-label="Recent notifications">
          <div className="notification-dropdown-heading"><h2>Notifications</h2>{count > 0 && <span>{count} unread</span>}</div>
          {message && <p className="notification-message" role="alert">{message}</p>}
          {loading ? <p className="notification-empty" role="status">Loading…</p>
            : error ? <p className="notification-message" role="alert">{error}</p>
            : items.length === 0 ? <p className="notification-empty">You have no notifications.</p>
            : <ul className="notification-dropdown-list">
                {items.map(item => (
                  <li key={item.id}>
                    <button type="button" className={`notification-item${item.readAt ? "" : " unread"}`} onClick={() => void openNotification(item)}>
                      <span className="notification-item-type">{notificationTypeLabel(item.type)}{!item.readAt && <span className="visually-hidden"> (unread)</span>}</span>
                      <span className="notification-item-title">{item.title}</span>
                      <span className="notification-item-time">{notificationTime(item.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>}
          <Link className="notification-view-all" to={notificationsPagePath(role)} onClick={() => setOpen(false)}>View all notifications</Link>
        </div>
      )}
    </div>
  );
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { sprintRequest } from "../services/sprint4Service";
import NotificationFeed from "./NotificationFeed";

export default function NotificationBell() {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    const refresh = () => {
      sprintRequest<{ unreadCount: number }>("/api/notifications/unread-count", "GET", undefined, abort.signal)
        .then(data => { if (!abort.signal.aborted) { setCount(data.unreadCount); setUnavailable(false); } })
        .catch(() => { if (!abort.signal.aborted) setUnavailable(true); });
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("academy:notifications-updated", refresh);
    return () => { abort.abort(); clearInterval(timer); window.removeEventListener("academy:notifications-updated", refresh); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); container.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <div className="notification-bell" ref={container}><button className="meets-button" aria-label={`Notifications${unavailable ? " unavailable" : `, ${count} unread`}`} aria-expanded={open} aria-controls="notification-dropdown" onClick={() => setOpen(value => !value)}>Notifications {count > 0 && <span className="notification-count">{count > 99 ? "99+" : count}</span>}</button>
    {open && <div id="notification-dropdown" className="notification-dropdown"><h2>Notifications</h2><NotificationFeed compact /><Link to="/notifications" onClick={() => setOpen(false)}>View All Notifications</Link></div>}
  </div>;
}
