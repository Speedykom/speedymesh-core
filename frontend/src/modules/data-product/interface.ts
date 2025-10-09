export interface Tag {
  id: string;
  name: string;
}
export interface DataProduct {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  owner_name: string;
  creation_date: string;
  last_update: string;
  data: any;
  quality_metrics: any;
  metadata: any;
  usage_guidelines: string;
  output_ports: any;
  input_ports: any;
  discovery_port: {
    metadata: {
      tags: string[];
      schema: {
        fields: { name: string; type: string }[];
      };
      description: string;
    };
    accessibility: string;
    documentation: string;
  };
  consumers: string;
  data_pipeline: string;
  audit_trail: string;
  organization: string;
  team: string;
  domain?: string;
  scheduleDate: Date | undefined;
  scheduleInterval: string;
  nextExecution: Date;
  accessRole: string;
  tags: string[];
  access_type: string;
  enable_preview?: boolean;
}

export interface DataProductPermission {
  id: string;
  scopes: DataProductScope[];
}
export enum DataProductScope {
  view = 'view',
  edit = 'edit',
  own = 'own',
  consume = 'consume',
}

export interface TagCreateRequest {
  name: string;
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
  scheduleDate: Date | undefined;
  scheduleInterval: string;
  quality_metrics: any;
  metadata: any;
  usage_guidelines: string;
  // Preferred: send the server-side contract reference
  data_contract_id?: string;
  data_contract?: any;
  output_ports: any;
  input_ports: any;
  discovery_port: any;
  consumers: string;
  data_pipeline: string;
  audit_trail: string;
  organization: string;
  team: string;
  team_id: string;
  domain?: string;
  access_type?: string;
  tags: string[];
  enable_preview?: boolean;
}

export interface DataPreviewColumn {
  name: string;
  dtype: string;
}

export interface DataProductPreviewResponse {
  columns: DataPreviewColumn[];
  rows: Record<string, any>[];
  row_count: number;
  total_rows?: number;
  total_columns?: number;
  source: string;
  masked: boolean;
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

export interface Team {
  id: string;
  name: string;
}

export interface ValidationResult {
  id: string;
  data_product_id: string;
  data_contract_id: string;
  data_contract_version: string;
  timestamp_start: string;
  timestamp_end: string;
  result: string;
  checks: ValidationCheck[];
  details: any;
}

export interface ValidationCheck {
  type: string;
  name: string;
  result: string;
  reason: string;
}

export interface DataProductToken {
  id: string;
  owner_id: string;
  data_product_id: string;
  token_name: string;
  token_value: string;
  download_url: string;
  created_at: string;
  expires_at: string;
}

export interface GenerateDownloadLinkResponse {
  download_link: string;
  expires_at: string;
  token_name: string;
}

export interface CreateTokenRequest {
  ownerId: string;
  token_name: string;
}

export interface TokenError {
  error: string;
}

export interface CreateExposureRequest {
  exposure_name: string;
  duration: string;
  owner_id: string;
  data_product_id: string;
}

export interface DataProductExposure {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
  public_url?: string;
}

export interface ExposureDetails {
  file_name: string;
  file_size: number;
  format: string;
  created_at: string;
  expires_at: string;
  duration: string;
  is_expired: boolean;
  download_urls: {
    parquet: string;
    csv: string;
    excel: string;
  };
}

export interface CreateTokenRequest {
  ownerId: string;
  token_name: string;
}

export interface DataProductToken {
  id: string;
  token_name: string;
  token_value: string;
  created_at: string;
  expires_at: string;
  download_url: string;
}

export interface GenerateDownloadLinkResponse {
  download_url: string;
}

export interface DataProductExposureEnhanced {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
}

export interface CreateExposureRequest {
  exposure_name: string;
  duration: string;
}

export interface CreateExposureRequest {
  exposure_name: string;
  duration: string;
  owner_id: string;
  data_product_id: string;
}

export interface DataProductExposure {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
  public_url?: string;
}

export interface ExposureDetails {
  file_name: string;
  file_size: number;
  format: string;
  created_at: string;
  expires_at: string;
  duration: string;
  is_expired: boolean;
  download_urls: {
    parquet: string;
    csv: string;
    excel: string;
  };
}

export interface CreateTokenRequest {
  ownerId: string;
  token_name: string;
}

export interface DataProductToken {
  id: string;
  token_name: string;
  token_value: string;
  created_at: string;
  expires_at: string;
  download_url: string;
}

export interface GenerateDownloadLinkResponse {
  download_url: string;
}

export interface DataProductExposureEnhanced {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
}
