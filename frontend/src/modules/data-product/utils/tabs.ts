// The tabs the data product page offers, in display order. Role gates come
// from the product's scopes (the page decides who is a consumer or an editor);
// module gates come from the deployment's module list.
export type DataProductTabId =
  | 'general'
  | 'inputPorts'
  | 'outputPorts'
  | 'data'
  | 'execution'
  | 'charts'
  | 'gisStudio'
  | 'quality'
  | 'lineage'
  | 'auditTrail'
  | 'governance';

export interface DataProductTabAccess {
  /** Consumers and above, or a public product with preview enabled. */
  dataTabVisible: boolean;
  /** Consumer, editor or owner. */
  isConsumer: boolean;
  /** Editor or owner. */
  isEditor: boolean;
  /** Owner: only owners may see who has access (Governance). */
  isOwner: boolean;
  chartsEnabled: boolean;
  gisStudioEnabled: boolean;
  hasConsume: boolean;
  datahubEnabled: boolean;
}

export const availableDataProductTabs = (
  access: DataProductTabAccess
): DataProductTabId[] => {
  // Visible to all roles
  const tabs: DataProductTabId[] = [
    'general',
    'inputPorts',
    'outputPorts',
    'quality',
  ];
  if (access.dataTabVisible) {
    tabs.push('data');
  }
  // Consumer and above
  if (access.isConsumer) {
    tabs.push('execution');
    if (access.chartsEnabled) {
      tabs.push('charts');
    }
  }
  if (access.gisStudioEnabled && access.hasConsume) {
    tabs.push('gisStudio');
  }
  // Visible to all roles, but the view is read from DataHub, so a deployment
  // without the datahub module must not offer it.
  if (access.datahubEnabled) {
    tabs.push('lineage');
  }
  // Editor and above
  if (access.isEditor) {
    tabs.push('auditTrail');
  }
  if (access.isOwner) {
    tabs.push('governance');
  }
  return tabs;
};
