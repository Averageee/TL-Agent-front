import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig(({ mode }) => {
  // 读取 .env / .env.local 的全部变量(含无 VITE_ 前缀的)。
  // 这些只在 node 侧可见,不会打进浏览器 bundle。
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.HERMES_API_TARGET || "http://localhost:8642";
  const apiKey = env.HERMES_API_KEY || "";

  // 转发时注入 Bearer key:前端代码因此完全不接触 API key。
  const injectAuth = (proxy) => {
    proxy.on("proxyReq", (proxyReq) => {
      if (apiKey) proxyReq.setHeader("Authorization", "Bearer " + apiKey);
      // 代理是服务端转发,浏览器的 Origin 对后端无意义。
      // 删掉它,让后端按"非浏览器请求"放行;否则后端未配 CORS 白名单会直接 403。
      proxyReq.removeHeader("origin");
      proxyReq.removeHeader("referer");
    });
  };

  const apiProxy = {
    target: apiTarget,
    changeOrigin: true,
    secure: false,
    timeout: 600000,
    proxyTimeout: 600000,
    ...(apiKey ? { headers: { Authorization: "Bearer " + apiKey } } : {}),
    configure: injectAuth
  };

  return {
    plugins: [vue()],
    server: {
      host: "0.0.0.0",
      port: 5173,
      proxy: {
        "/v1": apiProxy,
        "/api": apiProxy
      }
    }
  };
});
