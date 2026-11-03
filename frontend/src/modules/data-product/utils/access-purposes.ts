/** Sentinel dropdown value for the "Other" option; never sent to the API. */
export const OTHER_PURPOSE = '__other__';

/** Longest custom purpose the request dialog accepts. */
export const CUSTOM_PURPOSE_MAX_LENGTH = 500;

// The selected label is what gets stored as the request's purpose, so it is
// kept in the requester's language.
export const PURPOSES_EN = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
  'Analytics and Statistical Analysis',
  'Dashboards and Data Visualization',
  'Public Health Surveillance and Monitoring',
  'Epidemiological Analysis',
  'Outbreak Response and Emergency Preparedness',
  'Program Monitoring and Evaluation',
  'Policy Making and Decision Support',
  'Planning and Resource Allocation',
  'Forecasting and Predictive Modelling',
  'Benchmarking and Comparative Analysis',
  'Regional and International Reporting',
  'Audit and Compliance',
];

export const PURPOSES_FR = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  "Projets d'innovation",
  'Analytique et analyses statistiques',
  'Tableaux de bord et visualisation de données',
  'Surveillance et suivi de santé publique',
  'Analyse épidémiologique',
  'Riposte aux épidémies et préparation aux urgences',
  'Suivi et évaluation de programmes',
  'Élaboration de politiques et aide à la décision',
  'Planification et allocation des ressources',
  'Prévision et modélisation prédictive',
  'Analyse comparative et étalonnage',
  'Rapports régionaux et internationaux',
  'Audit et conformité',
];

/**
 * The purpose to send for the current selection: the chosen label, or the
 * trimmed custom text when "Other" is picked. Empty means not ready to submit.
 */
export function resolvePurpose(selected: string, customPurpose: string) {
  if (selected === OTHER_PURPOSE) return customPurpose.trim();
  return selected;
}
