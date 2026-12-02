import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

// One type family (MASTER.md v2). Two next/font calls for the same family each
// emit their own @font-face block for what is one face; one call with all four
// weights leaves a single block. --font-manrope aliases --font-sans in
// globals.css so the existing `font-display` classes keep resolving.
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CSU CETC Faculty Evaluation Portal',
  description: 'Faculty evaluation system for the College of Engineering, Technology and Computing - Cotabato State University.',
  manifest: '/manifest.webmanifest',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background font-sans text-foreground">
        {children}
      </body>
    </html>
  );
}