interface Unit {
  value: string;
  label: string;
}

export const orgUnits: Unit[] = [
  { value: 'level1', label: 'National' },
  { value: 'level2', label: 'Province / State / Region' },
  { value: 'level3', label: 'District / Municipality' },
  { value: 'level4', label: 'Sub-District / Health Facility Catchment Area' },
  { value: 'level5', label: 'Health Facility / Clinic' },
  { value: 'level6', label: 'Community / Village' },
];

export const periods: Unit[] = [
  { value: 'TODAY', label: 'periods.TODAY' },
  { value: 'YESTERDAY', label: 'periods.YESTERDAY' },
  { value: 'LAST_3_DAYS', label: 'periods.LAST_3_DAYS' },
  { value: 'LAST_7_DAYS', label: 'periods.LAST_7_DAYS' },
  { value: 'LAST_14_DAYS', label: 'periods.LAST_14_DAYS' },
  { value: 'THIS_WEEK', label: 'periods.THIS_WEEK' },
  { value: 'LAST_WEEK', label: 'periods.LAST_WEEK' },
  { value: 'LAST_4_WEEKS', label: 'periods.LAST_4_WEEKS' },
  { value: 'LAST_12_WEEKS', label: 'periods.LAST_12_WEEKS' },
  { value: 'LAST_52_WEEKS', label: 'periods.LAST_52_WEEKS' },
  { value: 'THIS_MONTH', label: 'periods.THIS_MONTH' },
  { value: 'LAST_MONTH', label: 'periods.LAST_MONTH' },
  { value: 'LAST_3_MONTHS', label: 'periods.LAST_3_MONTHS' },
  { value: 'LAST_6_MONTHS', label: 'periods.LAST_6_MONTHS' },
  { value: 'LAST_12_MONTHS', label: 'periods.LAST_12_MONTHS' },
  { value: 'THIS_QUARTER', label: 'periods.THIS_QUARTER' },
  { value: 'LAST_QUARTER', label: 'periods.LAST_QUARTER' },
  { value: 'LAST_4_QUARTERS', label: 'periods.LAST_4_QUARTERS' },
  { value: 'THIS_YEAR', label: 'periods.THIS_YEAR' },
  { value: 'LAST_YEAR', label: 'periods.LAST_YEAR' },
  { value: 'LAST_5_YEARS', label: 'periods.LAST_5_YEARS' },
  { value: 'THIS_FINANCIAL_YEAR', label: 'periods.THIS_FINANCIAL_YEAR' },
  { value: 'LAST_FINANCIAL_YEAR', label: 'periods.LAST_FINANCIAL_YEAR' },
  { value: 'LAST_5_FINANCIAL_YEARS', label: 'periods.LAST_5_FINANCIAL_YEARS' },
];
