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
  scheduleDate: any;
  scheduleInterval: string;
  nextExecution: Date;
  access_type: string;
  tags: [];
}

export interface DataProductResponse {
  data_products: DataProduct[];
}

export interface DataProductVersion {
  object_name: string;
  version_id: string;
  is_latest: boolean;
  last_modified: string;
  size: number;
  etag: string;
}

export interface DataProductCreateUpdateRequest {
  id?: string;
  name: string;
  description: string;
  owner_id: string;
  data: any;
  scheduleDate: any;
  scheduleInterval: string;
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
  access_type: string;
}

export interface DataProductAccessRequest {
  access_requests: {
    user: {
      username: string;
      first_name: string;
      last_name: string;
      team: string;
    };
    data_product: string;
    type: string;
  }[];
}

export interface ListTeamsResponse {
  id: string;
  name: string;
  path: string;
  parentId: string;
  subGroups: any[];
}
