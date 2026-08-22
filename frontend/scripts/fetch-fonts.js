// Re-downloads the self-hosted webfonts used by src/lib/typography.ts.
// Run manually (`node scripts/fetch-fonts.js`) when a weight is added or a font
// is updated upstream — it is deliberately NOT part of the build, so that
// building the app never depends on reaching Google.

const https = require('https');
const fs = require('fs');
const path = require('path');

// Google serves woff2 only to user agents it recognises as supporting it.
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36';

const OUT =
  process.argv[2] || path.join(__dirname, '..', 'src', 'assets', 'fonts');

const FONTS = [
  {
    family: 'Poppins',
    slug: 'poppins',
    weights: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
  },
  {
    family: 'Source Sans 3',
    slug: 'source-sans-3',
    weights: ['300', '400', '600', '700'],
  },
];

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': UA } }, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`${res.statusCode} for ${url}`));
          res.resume();
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

// Pull the woff2 URL out of the @font-face block that Google labels `/* latin */`.
function latinUrl(css) {
  const blocks = css.split('/*').map((b) => '/*' + b);
  const latin = blocks.find((b) => b.startsWith('/* latin */'));
  if (!latin) throw new Error('no latin subset block found');
  const m = latin.match(/https:\/\/fonts\.gstatic\.com[^)]+\.woff2/);
  if (!m) throw new Error('no woff2 url in latin block');
  return m[0];
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const font of FONTS) {
    for (const weight of font.weights) {
      const cssUrl =
        `https://fonts.googleapis.com/css2?family=` +
        `${encodeURIComponent(font.family).replace(/%20/g, '+')}:wght@${weight}&display=swap`;
      const css = (await get(cssUrl)).toString();
      const url = latinUrl(css);
      const buf = await get(url);
      const file = path.join(OUT, `${font.slug}-${weight}.woff2`);
      fs.writeFileSync(file, buf);
      console.log(
        `${path.basename(file)}  ${(buf.length / 1024).toFixed(1)} KB  <- ${url}`
      );
    }
  }
})().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
