export interface DataContract {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  schema: Schema;
  servers: Array<{ [key: string]: any }>;
  contractCreatedTs: string;
}
export interface TeamMember {
  userID: string;
  username: string;
  role: string;
}
export interface Description {
  purpose: string;
  limitations: string;
  usage: string;
}

export interface Schema {
  name: string;
  physicalType: string;
  properties: Property[];
  example: Record<string, any>[];
}

export interface Property {
  name: string;
  logicalType: string;
  [key: string]: any;
}
export interface Version {
  object_name: string;
  version_id: string | null;
  is_latest: string | null;
  last_modified: string;
  size: number | null;
  etag: string | null;
}
