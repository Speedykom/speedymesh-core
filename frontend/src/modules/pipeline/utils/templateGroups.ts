// How the pipeline wizard groups templates. Kept free of imports for
// independent consumers.

export type TemplateGroup = 'source' | 'file' | 'blank' | 'own' | 'more';

/** The order the groups are shown in; "more" starts collapsed. */
export const GROUP_ORDER: TemplateGroup[] = [
  'source',
  'file',
  'blank',
  'own',
  'more',
];

const KNOWN: Record<string, TemplateGroup> = {
  'Reading-Data-From-FHIR-Server.hpl': 'source',
  'Reading-Data-From-API.hpl': 'source',
  'Reading-CSV-From-Web-Address.hpl': 'source',
  'Reading-Data-From-CSV-File.hpl': 'file',
  'Reading-Data-From-Excel-File.hpl': 'file',
  'Reading-Data-From-Json-File.hpl': 'file',
  'Reading-Data-From-Parquet-File.hpl': 'file',
  'Reading-Data-From-XML-File.hpl': 'file',
  'Blank-Pipeline.hpl': 'blank',
  'Read-Data-From-Google-Sheet.hpl': 'more',
  'Reading-Data-From-2-Parquet-Files.hpl': 'more',
  'Reading-Data-From-SORMAS.hpl': 'more',
  'reading-data-from-data-grid.hpl': 'more',
};

/** A template's group: the user's own when they uploaded it, otherwise by
 * name, with any other shipped template under "more". */
export function groupOf(template: {
  name: string;
  own?: boolean;
}): TemplateGroup {
  if (template.own) return 'own';
  return KNOWN[template.name] ?? 'more';
}

/** Templates by group, in GROUP_ORDER, keeping each group's input order. */
export function groupTemplates<T extends { name: string; own?: boolean }>(
  templates: T[]
): { group: TemplateGroup; templates: T[] }[] {
  return GROUP_ORDER.map((group) => ({
    group,
    templates: templates.filter((t) => groupOf(t) === group),
  })).filter((entry) => entry.templates.length > 0);
}
