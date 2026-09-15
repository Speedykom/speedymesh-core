import { Html, Head, Main, NextScript } from 'next/document';
import { branding } from '@/common/config/branding';

export default function Document() {
  return (
    <Html lang="en" data-theme={branding.theme}>
      <Head>
        {/* Querystring keys the favicon to the active theme so switching
            themes on the same origin can't leave a stale icon
            behind — browsers cache favicons separately from the HTTP cache
            and largely ignore Cache-Control for them. */}
        <link
          rel="icon"
          type="image/png"
          href={`${branding.logos.favicon}?theme=${branding.theme}`}
        />
        {/* Per-deployment brand color tokens. Loaded as a blocking stylesheet
            so the CSS variables are set before first paint (no color flash). */}
        <link rel="stylesheet" href={`/themes/${branding.theme}-theme.css`} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
