import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hospitalix — Hospitality OS',
  description: 'Production-grade cloud hospitality platform: PMS, CRS, Channel Manager & Booking Engine',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
