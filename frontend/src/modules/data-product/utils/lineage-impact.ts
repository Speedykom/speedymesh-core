import type { TFunction } from 'i18next';

export function lineageImpactLabel(
  t: TFunction,
  charts: number,
  dashboards: number
): string {
  return t('dataProductDetails.lineage.graph.impact', {
    charts: t('dataProductDetails.lineage.graph.chartCount', {
      count: charts,
    }),
    dashboards: t('dataProductDetails.lineage.graph.dashboardCount', {
      count: dashboards,
    }),
  });
}
