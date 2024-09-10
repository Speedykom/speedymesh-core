export interface DataProduct {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  creation_date: string;
  last_update: string;
  data: any;
  quality_metrics: any;
  metadata: any;
  usage_guidelines: string;
  output_ports: any;
  input_ports: any;
  discovery_port: any;
  consumers: string;
  data_pipeline: string;
  audit_trail: string;
  organization: string;
  team: string;
  domain: string;
}

export interface DataProductResponse {
  data_products: DataProduct[];
}
