import type { Metadata } from "next";
import "./globals.css";
import AuthProvider from "@/context/AuthContext";

export const metadata: Metadata = {
  title: "Cadance Yönetim Paneli",
  description: "Cadance Studio için tasarlanmış kurumsal yönetim paneli",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body>
        <AuthProvider>

          {children}

        </AuthProvider>
      </body>
    </html>
  );
}
