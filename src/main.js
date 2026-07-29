import { createApp } from "vue";
import AdminApp from "./AdminApp.vue";
import App from "./App.vue";
import ConversationSharePage from "./ConversationSharePage.vue";
import LabApp from "./LabApp.vue";
import "./admin.css";
import "./styles.css";
import "./workspace-theme.css";
import "./easy-admin-theme.css";

const isAdminPort = window.location.port === "5174" || window.location.pathname.startsWith("/admin");
const isLab = window.location.pathname.startsWith("/lab");
const isConversationShare = /^\/share\/[^/]+\/?$/.test(window.location.pathname);

if (isConversationShare) {
  const robots = document.querySelector('meta[name="robots"]') || document.createElement("meta");
  robots.setAttribute("name", "robots");
  robots.setAttribute("content", "noindex, nofollow, noarchive");
  if (!robots.parentNode) document.head.appendChild(robots);
}

createApp(
  isConversationShare ? ConversationSharePage : (isLab ? LabApp : (isAdminPort ? AdminApp : App))
).mount("#app");
