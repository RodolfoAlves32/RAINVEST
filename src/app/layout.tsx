import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Toaster } from "sonner";
import { ThemeProvider, PrivacyProvider } from "@/components/providers";
import { ConfirmProvider } from "@/components/ui";
import { ServiceWorker } from "@/components/layout/service-worker";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RA Invest", template: "%s · RA Invest" },
  description: "Gestão financeira pessoal: contas, cartões, investimentos, dívidas, metas e planejamento.",
  manifest: "/manifest.webmanifest",
  applicationName: "RA Invest",
  appleWebApp: { capable: true, title: "RA Invest", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#08090a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Aplica o tema antes da pintura (evita piscar). Escuro é o padrão.
const themeScript = `try{var t=localStorage.getItem('ra-theme');if(t!=='light')document.documentElement.classList.add('dark');if(localStorage.getItem('ra-privacy')==='1')document.documentElement.classList.add('privacy')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ThemeProvider>
          <PrivacyProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
          </PrivacyProvider>
        </ThemeProvider>
        <Toaster position="top-center" richColors closeButton theme="system" toastOptions={{ className: "!rounded-xl" }} />
        <ServiceWorker />
      </body>
    </html>
  );
}
