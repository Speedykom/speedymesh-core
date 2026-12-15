const OUTCOME_VARIANTS: Record<string, readonly string[]> = {
  POLICY_TEAM_MEMBER_REMOVED: ['unknown', 'attempted'],
};

export function wordsKey(
  eventType: string,
  field: 'title' | 'message',
  params?: Record<string, unknown>
) {
  const outcome = params?.outcome;
  const variant =
    typeof outcome === 'string' &&
    OUTCOME_VARIANTS[eventType]?.includes(outcome)
      ? `${field}_${outcome}`
      : field;
  return `homeDashboard.eventType.${eventType}.${variant}`;
}
