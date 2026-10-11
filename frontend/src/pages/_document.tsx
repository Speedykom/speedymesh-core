import Document, {
  DocumentContext,
  DocumentInitialProps,
  Html,
  Head,
  Main,
  NextScript,
} from 'next/document';
import { branding } from '@/common/config/branding';
import { collectPublicEnv, publicEnvScript } from '@/common/config/public-env';
import { NONCE_HEADER } from '@/common/config/content-security-policy';

type Props = DocumentInitialProps & { nonce?: string };

export default class AppDocument extends Document<Props> {
  // The Content Security Policy's nonce for this request, set by
  // src/middleware.ts. Without it the policy's script-src blocks the
  // window.__ENV script below (SPEED-1307).
  static async getInitialProps(ctx: DocumentContext): Promise<Props> {
    const initialProps = await Document.getInitialProps(ctx);
    const header = ctx.req?.headers[NONCE_HEADER];
    const nonce = Array.isArray(header) ? header[0] : header;
    return { ...initialProps, nonce };
  }

  render() {
    const { nonce } = this.props;
    return (
      <Html lang="en" data-theme={branding.theme}>
        <Head nonce={nonce}>
          {/* Runtime configuration for the browser (public-env.ts). First in
              <head>, so it has run before any bundle reads it. Rendered per
              request: _app's getInitialProps keeps pages from being prerendered
              at build time, when this deployment's values are not known. */}
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: publicEnvScript(collectPublicEnv()),
            }}
          />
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
          <NextScript nonce={nonce} />
        </body>
      </Html>
    );
  }
}
