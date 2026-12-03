import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Forma — 3D Viewer',
  description: 'Ruang untuk menjelajahi model 3MF. Preview langsung di browser Anda.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
