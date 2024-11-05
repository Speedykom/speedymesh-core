export interface DataContract {
  team: string;
  id: string;
  name: string;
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
