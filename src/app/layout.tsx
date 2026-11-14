import type { Metadata } from "next";
import { IBM_Plex_Sans, Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Inter for the interface, text and headings alike.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});
// IBM Plex Sans for money and big figures (the `figures` utility): tabular, squared numerals.
const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Onwards PSP Back Office",
  description:
    "Back office for onboarding merchants, running collections and payouts, and controlling the books.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${plex.variable} h-full antialiased`}
    >
      {/* Browser extensions add attributes to <body> before React hydrates. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          forcedTheme="light"
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
