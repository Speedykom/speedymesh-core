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
  quality?: QualityCheck[];
}

export interface Property {
  name: string;
  logicalType: string;
  constraints?: string[];
  quality?: QualityCheck[];
}

export interface QualityCheck {
  name: string;
  description: string;
  level: string;
  property?: string; // Only required for property-level checks
  type: string;
  query: string;
  constraints?: Constraint[];
}

export interface Constraint {
  operator: string;
  value: ConstraintValueType;
}

export type ConstraintValueType =
  | number
  | string
  | boolean
  | (number | string)[]
  | [number, number];

// YAML specific interfaces
export interface YamlProperty
  extends Omit<Property, 'constraints' | 'quality'> {
  [key: string]: any; // For property constraints as keys
  quality?: YamlQualityCheck[];
}

export interface YamlQualityCheck
  extends Omit<QualityCheck, 'constraints' | 'level' | 'property'> {
  [key: string]: ConstraintValueType | undefined; // For quality check constraints as keys
}

export interface YamlSchema {
  name: string;
  physicalType: string;
  properties: YamlProperty[];
  example: any[];
  quality: YamlQualityCheck[];
}

export interface TransformedDataContract {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  schema: YamlSchema;
  servers: Array<{ [key: string]: any }>;
  contractCreatedTs: string;
}

export interface Version {
  object_name: string;
  version_id: string | null;
  is_latest: string | null;
  last_modified: string;
  size: number | null;
  etag: string | null;
}
