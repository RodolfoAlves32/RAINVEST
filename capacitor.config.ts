import type { CapacitorConfig } from "@capacitor/cli";

/**
 * App Android do RA Invest (Capacitor).
 * O app abre o RA Invest publicado (CAP_SERVER_URL) dentro de um WebView nativo:
 * as telas, regras e dados são os mesmos do site, e toda atualização do site já vale no app.
 */
// Sem endereço padrão de propósito: o app só pode abrir o servidor que VOCÊ publicou.
// No CI, CAP_SERVER_URL vem da variável de repositório APP_URL. Localmente, sem a variável,
// usa o servidor de desenvolvimento do computador visto pelo emulador Android (10.0.2.2).
const serverUrl = (process.env.CAP_SERVER_URL || "http://10.0.2.2:3000").replace(/\/+$/, "");
const isLocalDev = serverUrl.startsWith("http://");

const config: CapacitorConfig = {
  appId: "com.rainvest.app",
  appName: "RA Invest",
  webDir: "mobile/www",
  server: {
    url: serverUrl,
    cleartext: isLocalDev,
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
