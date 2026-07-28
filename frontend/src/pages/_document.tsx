import { Html, Head, Main, NextScript } from 'next/document';
import { branding } from '@/common/config/branding';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" type="image/png" href={branding.logos.favicon} />
        {/* Per-deployment brand color tokens. Loaded as a blocking stylesheet
            so the CSS variables are set before first paint (no color flash). */}
        <link
          rel="stylesheet"
          href={`/themes/${branding.deploymentType}-theme.css`}
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
