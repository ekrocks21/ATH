import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'StudioAI - AI Asset Generator',
  description: 'Upload your production documents, get organized AI-generated assets',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
