declare module 'react-xml-viewer';
declare module 'xml2js';

// Webpack's require.context, used by branding.ts to discover every
// frontend/themes/<name>/config.json at build time without a hardcoded
// import per theme. Not covered by @types/node, so declared here instead of
// pulling in @types/webpack-env for one call site.
interface NodeRequire {
  context(
    directory: string,
    useSubdirectories: boolean,
    regExp: RegExp
  ): {
    keys(): string[];
    (id: string): unknown;
  };
}
