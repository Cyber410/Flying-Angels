import Header from "../components/header";
import NotificationFeed from "../components/NotificationFeed";

export default function NotificationsPage() {
  return <div><Header /><main className="sprint-container"><h1>Notifications</h1><p>Updates about your meets, programs and upcoming participation.</p><div className="sprint-card"><NotificationFeed /></div></main></div>;
}
