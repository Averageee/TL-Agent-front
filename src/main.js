import { createApp } from "vue";
import AdminApp from "./AdminApp.vue";
import App from "./App.vue";
import "./admin.css";
import "./styles.css";
import "./workspace-theme.css";
import "./easy-admin-theme.css";

const isAdminPort = window.location.port === "5174" || window.location.pathname.startsWith("/admin");

createApp(isAdminPort ? AdminApp : App).mount("#app");
