import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// Fichier web uniquement (app/+html.tsx), exécuté pendant le build statique.
// Ne pas y utiliser de hooks (useTranslation, etc.) : écrire le texte en dur.

// À modifier quand le domaine changera
const SITE_URL = 'https://meet-steel-six.vercel.app';
const TITLE = 'MEET';
const SHARE_TITLE = 'MEET — Affaires, amour et amitié';
const DESCRIPTION =
  'MEET, là où les objectifs se rencontrent. Trouvez des partenaires d’affaires, une relation sincère ou de nouvelles amitiés dans le respect et la confiance.';
const SHARE_IMAGE = `${SITE_URL}/icon.png?v=1`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />

        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={`${SITE_URL}/`} />

        {/* Aperçu du lien : WhatsApp, Facebook, LinkedIn */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={TITLE} />
        <meta property="og:url" content={`${SITE_URL}/`} />
        <meta property="og:title" content={SHARE_TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:image" content={SHARE_IMAGE} />
        <meta property="og:image:alt" content="Logo MEET" />
        <meta property="og:locale" content="fr_FR" />

        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={SHARE_TITLE} />
        <meta name="twitter:description" content={DESCRIPTION} />
        <meta name="twitter:image" content={SHARE_IMAGE} />

        {/* Icônes et installation sur téléphone */}
        <link rel="icon" type="image/png" href="/icon.png?v=1" />
        <link rel="apple-touch-icon" href="/icon.png?v=1" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#6D28D9" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content={TITLE} />

        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: 'body { background-color: #F6F7FC; }' }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
