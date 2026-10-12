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
  | 'validation'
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
  chartsEnabled: boolean;
  datahubEnabled: boolean;
}

export const availableDataProductTabs = (
  access: DataProductTabAccess
): DataProductTabId[] => {
  // Visible to all roles
  const tabs: DataProductTabId[] = ['general', 'inputPorts', 'outputPorts'];
  if (access.dataTabVisible) {
    tabs.push('data');
  }
  // Consumer and above
  if (access.isConsumer) {
    tabs.push('execution');
    if (access.chartsEnabled) {
      tabs.push('charts');
    }
    tabs.push('validation');
  }
  // Visible to all roles, but the view is read from DataHub, so a deployment
  // without the datahub module must not offer it.
  if (access.datahubEnabled) {
    tabs.push('lineage');
  }
  // Editor and above
  if (access.isEditor) {
    tabs.push('auditTrail', 'governance');
  }
  return tabs;
};
