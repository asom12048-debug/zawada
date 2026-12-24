import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { Toaster } from "sonner";
import { DialogFocusManager } from "@/components/ui/dialog-focus-manager";
import "./globals.css";
import "./professional.css";
import "./workspace-mobile.css";
import "./zawada-theme.css";
import "./zawada-brand.css";
import "@/components/ui/actions.css";
import "@/components/ui/forms-tables.css";
import "./(auth)/login/hasad-login.css";
import "./ux.css";

const arabic = IBM_Plex_Sans_Arabic({ weight: ["400", "600", "700"], subsets: ["arabic", "latin"], display: "swap", variable: "--zawada-arabic", adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: "زوّادة | Zawada", template: "%s | زوّادة" },
  description: "زوّادة، منصة التوريد والتوزيع وإدارة التجارة اليومية",
  applicationName: "زوّادة",
  icons: { icon: "/zawada-mark.svg" },
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={arabic.variable}>
      <body className="zawada-theme">
        <DialogFocusManager />
        <Toaster richColors closeButton position="top-center" toastOptions={{ duration: 5000 }} />
        {children}
      </body>
    </html>
  );
}
