import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "一键旅游攻略",
  description: "本地运行的 AI 旅游攻略 Web MVP",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
