import { Html, Head, Main, NextScript } from 'next/document';
import { branding } from '@/common/config/branding';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" type="image/png" href={branding.logos.favicon} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
