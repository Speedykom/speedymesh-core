export interface DataContract {
  team: string;
  id: string;
  name: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  description: string;
  status: string;
  terms_conditions: string;
  creation_date: string;
  last_update: string;
  schema: any;
  version: string;
  service_level_objectives: any;
  quality_attributes: any;
  consumers: any[];
  data_product?: {
    id: string;
    name: string;
    description: string;
  };
}

export interface Version {
  object_name: string;
  version_id: string | null;
  is_latest: string | null;
  last_modified: string;
  size: number | null;
  etag: string | null;
}
