import { createApp } from "vue";
import AdminApp from "./AdminApp.vue";
import App from "./App.vue";
import "./admin.css";
import "./styles.css";

const isAdminPort = window.location.port === "5174";

createApp(isAdminPort ? AdminApp : App).mount("#app");
