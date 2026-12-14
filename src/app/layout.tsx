import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, Figtree } from 'next/font/google';
import './globals.css';
import './theme-field.css';
import './focos.css';
import './season-picks.css';
import './intro.css';
import { themeInitScript } from '@/lib/theme';
import { introInitScript } from '@/lib/intro';
import Intro from '@/components/Intro';

const display = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
});
const body = Figtree({ subsets: ['latin'], variable: '--font-body' });

export const metadata: Metadata = {
  title: 'Quiniela',
  description: 'La quiniela de la Liga entre colegas',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b2616',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: introInitScript }} />
        <noscript dangerouslySetInnerHTML={{ __html: '<style>.intro{display:none}</style>' }} />
      </head>
      <body>
        <Intro />
        <div className="focos" aria-hidden="true">
          <div className="lit" />
          <i />
          <i />
          <i />
          <i />
        </div>
        {children}
      </body>
    </html>
  );
}
