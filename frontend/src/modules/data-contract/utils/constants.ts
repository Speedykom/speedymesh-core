import {
  Edit3,
  Zap,
  Lock,
  TableIcon,
  Hash,
  Type,
  Calendar,
  ToggleLeft,
  KeyIcon,
  AlertCircle,
  Star,
  Shield,
} from 'lucide-react';

export const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', color: 'bg-yellow-500', icon: Edit3 },
  { value: 'active', label: 'Active', color: 'bg-green-500', icon: Zap },
  { value: 'deprecated', label: 'Deprecated', color: 'bg-red-500', icon: Lock },
];

export const DATA_OBJECT_TYPES = [
  { value: 'table', label: 'Table', icon: TableIcon, disabled: false },
];

export const LOGICAL_TYPES = [
  { value: 'string', label: 'STRING', icon: Type, color: 'bg-blue-500' },
  { value: 'integer', label: 'INTEGER', icon: Hash, color: 'bg-green-500' },
  { value: 'bigint', label: 'BIGINT', icon: Hash, color: 'bg-green-500' },
  { value: 'double', label: 'DOUBLE', icon: Hash, color: 'bg-purple-500' },
  {
    value: 'timestamp',
    label: 'TIMESTAMP',
    icon: Calendar,
    color: 'bg-orange-500',
  },
  { value: 'datetime', label: 'DATETIME', icon: Calendar, color: 'bg-red-500' },
  {
    value: 'boolean',
    label: 'BOOLEAN',
    icon: ToggleLeft,
    color: 'bg-indigo-500',
  },
];

export const AVAILABLE_CONSTRAINTS = [
  {
    value: 'PRIMARY KEY',
    label: 'Primary Key',
    icon: KeyIcon,
    color: 'bg-yellow-500',
  },
  {
    value: 'REQUIRED',
    label: 'Required',
    icon: AlertCircle,
    color: 'bg-red-500',
  },
  { value: 'UNIQUE', label: 'Unique', icon: Star, color: 'bg-blue-500' },
];

export const QUALITY_CHECK_LEVELS = ['Object', 'Property'];

export const QUALITY_CHECK_TYPES = [
  { value: 'SQL', label: 'SQL', icon: Shield, color: 'bg-yellow-500' },
];

export const QUALITY_CHECK_OPERATORS = [
  'mustBe',
  'mustNotBe',
  'mustBeGreaterThan',
  'mustBeGreaterOrEqualTo',
  'mustBeLessThan',
  'mustBeLessOrEqualTo',
  'mustBeBetween',
  'mustNotBeBetween',
];
