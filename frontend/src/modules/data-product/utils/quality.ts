import type {
  ValidationCheck,
  ValidationDimension,
  ValidationResult,
} from '../interface';

export const QUALITY_DIMENSIONS: ValidationDimension[] = [
  'schema',
  'completeness',
  'uniqueness',
  'validity',
  'freshness',
  'volume',
];

export type QualityCheckGroup = ValidationDimension | 'uncategorized';

export const groupValidationChecksByDimension = (
  checks: ValidationCheck[]
): Record<QualityCheckGroup, ValidationCheck[]> => {
  const grouped: Record<QualityCheckGroup, ValidationCheck[]> = {
    schema: [],
    completeness: [],
    uniqueness: [],
    validity: [],
    freshness: [],
    volume: [],
    uncategorized: [],
  };

  for (const check of checks) {
    const dimension =
      check.dimension && QUALITY_DIMENSIONS.includes(check.dimension)
        ? check.dimension
        : 'uncategorized';
    grouped[dimension].push(check);
  }
  return grouped;
};

/** The compliance score as a whole percentage to show, or null when no check
 * ran. Rounding never reaches 100 or 0 unless the score is exactly that, so a
 * product with one failed check never reads 100%. */
export const displayComplianceScore = (
  score: number | null | undefined
): number | null => {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const rounded = Math.round(score);
  if (rounded === 100 && score < 100) return 99;
  if (rounded === 0 && score > 0) return 1;
  return rounded;
};

export type ComplianceLine =
  | {
      kind: 'score';
      passed: number;
      ran: number;
      score: number;
      notRun: number;
    }
  | { kind: 'none' };

/** What the quality header says about a run's compliance: "9 of 10 checks
 * passed · 90%" (with the checks that could not run named), or that no check
 * could run. Null for a result without the counts, which keeps its status. */
export const complianceLine = (
  result: Pick<
    ValidationResult,
    'compliance_score' | 'passed_checks' | 'ran_checks' | 'not_run_checks'
  >
): ComplianceLine | null => {
  const { passed_checks: passed, ran_checks: ran } = result;
  if (typeof ran !== 'number' || typeof passed !== 'number') return null;
  if (ran === 0) return { kind: 'none' };
  const score =
    displayComplianceScore(result.compliance_score) ??
    displayComplianceScore((passed * 100) / ran);
  return {
    kind: 'score',
    passed,
    ran,
    score: score ?? 0,
    notRun: result.not_run_checks ?? 0,
  };
};

/** How far apart, in points, the first and last scores of a period may be
 * and still read as steady. */
export const STEADY_POINTS = 2;

export interface HealthTrend {
  direction: 'improving' | 'worsening' | 'steady';
  /** The first and last scores of the period, as shown. */
  from: number;
  to: number;
}

/** Whether a product got better, worse or stayed steady over a period: its
 * first scored run against its last. Runs where no check could run have no
 * score and are skipped; fewer than two scored runs tell nothing. */
export const healthTrend = (
  points: { compliance_score: number | null }[]
): HealthTrend | null => {
  const scores = points
    .map((point) => point.compliance_score)
    .filter(
      (score): score is number =>
        typeof score === 'number' && Number.isFinite(score)
    );
  if (scores.length < 2) return null;
  const first = scores[0];
  const last = scores[scores.length - 1];
  const change = last - first;
  return {
    direction:
      Math.abs(change) <= STEADY_POINTS
        ? 'steady'
        : change > 0
          ? 'improving'
          : 'worsening',
    from: displayComplianceScore(first) ?? 0,
    to: displayComplianceScore(last) ?? 0,
  };
};
