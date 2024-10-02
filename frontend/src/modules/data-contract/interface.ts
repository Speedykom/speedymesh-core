interface DataContract {
  id: string;
  name: string;
  team: string;
  description: string;
  owner_id: string;
  terms_conditions: string;
  creation_date: string;
  last_update: string;
  schema?: {
    type?: string;
    specification?: string;
  };
  version: string;
  service_level_objectives?: {
    backup?: string;
    latency?: string;
    frequency?: string;
    freshness?: string;
    retention?: string;
    availability?: string;
  };
  quality_attributes?: {
    accuracy?: string;
  };
  data_product: string;
}

export interface DataContracts {
  last_update: string;
  version: string;
  description: string;
  team: string;
  name: string;
  i: number;
  n: number;
  data: DataContract[];
}
