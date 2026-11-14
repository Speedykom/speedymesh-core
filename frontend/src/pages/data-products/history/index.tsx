import type { GetServerSideProps } from 'next';

/**
 * Change history exists only per data product, at
 * /data-products/history/[id]; there is no history across all products. This
 * page must stay: without it, /data-products/history matches
 * /data-products/[id] with the id "history" and opens a product detail page
 * for a product that does not exist. Answering 404 here makes Next render the
 * portal's "Page not found" error state (pages/_error.tsx) instead.
 */
export const getServerSideProps: GetServerSideProps = async () => ({
  notFound: true,
});

// Next renders the error page before this component would mount.
export default function DataProductHistoryIndex() {
  return null;
}
