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
