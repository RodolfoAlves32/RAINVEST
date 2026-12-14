import type { CapacitorConfig } from "@capacitor/cli";

/**
 * App Android do RA Invest (Capacitor).
 * O app abre o RA Invest publicado (CAP_SERVER_URL) dentro de um WebView nativo:
 * as telas, regras e dados são os mesmos do site, e toda atualização do site já vale no app.
 */
const serverUrl = (process.env.CAP_SERVER_URL || "https://rainvest.vercel.app").replace(/\/+$/, "");

const config: CapacitorConfig = {
  appId: "com.rainvest.app",
  appName: "RA Invest",
  webDir: "mobile/www",
  server: {
    url: serverUrl,
    cleartext: false,
    errorPath: "offline.html",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#08090a",
    appendUserAgent: "RAInvestApp",
  },
  plugins: {
    SplashScreen: { launchShowDuration: 800, backgroundColor: "#08090a", showSpinner: false, androidScaleType: "CENTER_INSIDE" },
    StatusBar: { backgroundColor: "#08090a", style: "DARK", overlaysWebView: false },
  },
};

export default config;
