import type { Metadata, Viewport } from "next";
import "../globals.css";

/**
 * Racine de l'espace interne : une seconde mise en page racine, à côté de
 * app/[locale], pour ne porter ni l'en-tête du site public ni son bandeau de
 * consentement. Jamais indexée.
 */

export const metadata: Metadata = {
  title: { default: "Espace interne — NexPit", template: "%s — NexPit interne" },
  robots: { index: false, follow: false },
  icons: { icon: "/NexPit_N.svg" },
};

export const viewport: Viewport = { themeColor: "#fbfbf9", colorScheme: "light" };

export default function CrmRoot({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
