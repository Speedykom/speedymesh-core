import type {
  ConstraintLeftOperand,
  ConstraintOperator,
  CustomPolicyRule,
  Dataspace,
  OdrlAction,
  PolicyClauseType,
  PolicyConstraint,
  PublicationStatus,
  SharedPublication,
  Visibility,
} from './interface';
import type {
  ApiConstraint,
  ApiDataspace,
  ApiPublication,
  ApiPublicationStatus,
  ApiRule,
  ApiRuleType,
} from './dataspace-api';

// The one place that knows how the backend names things. A rule is stored with
// a list of constraints and an "obligation" type; the screens hold one
// constraint and call the same thing a "duty".

export function ruleTypeFromApi(type: ApiRuleType): PolicyClauseType {
  return type === 'obligation' || type === 'duty' ? 'duty' : type;
}

export function constraintFromApi(constraint: ApiConstraint): PolicyConstraint {
  return {
    leftOperand: constraint.leftOperand as ConstraintLeftOperand,
    operator: constraint.operator as ConstraintOperator,
    rightOperand: String(constraint.rightOperand),
  };
}

// A rule the backend did not give an id gets a stable one from its position,
// so the builder can still tell its rules apart. The rule as the server stored
// it is kept with the screen rule, so saving it can send back what the screen
// does not show (see ruleToApi).
export function ruleFromApi(rule: ApiRule, index: number): CustomPolicyRule {
  const first = rule.constraint?.[0];
  return {
    id: rule.id ?? `rule-${index}`,
    type: ruleTypeFromApi(rule.type),
    action: rule.action as OdrlAction,
    ...(first ? { constraint: constraintFromApi(first) } : {}),
    authoredBy: rule.authored_by ?? '',
    stored: rule,
  };
}

export function rulesFromApi(rules: ApiRule[] | undefined): CustomPolicyRule[] {
  return (rules ?? []).map(ruleFromApi);
}

// The constraint the screen shows, as it goes back to the server. A value the
// person did not change keeps the type the server gave it (a count stays a
// number); one they changed is sent as the text they typed.
function constraintToApi(
  shown: PolicyConstraint,
  stored: ApiConstraint | undefined
): ApiConstraint {
  const unchanged =
    stored !== undefined &&
    stored.leftOperand === shown.leftOperand &&
    stored.operator === shown.operator &&
    String(stored.rightOperand) === shown.rightOperand;
  return unchanged
    ? stored
    : {
        leftOperand: shown.leftOperand,
        operator: shown.operator,
        rightOperand: shown.rightOperand,
      };
}

// The author is never sent: the server takes it from the signed-in person and
// refuses it on input, so nobody can write a rule in someone else's name.
//
// The server replaces a publication's rules as a whole, so a rule read from it
// goes back as it was unless the person changed it: the constraints after the
// first (the screens only show one) are kept while the visible one is still
// there, and so is the type of every value the person did not touch. A person
// who clears the visible constraint clears all of them.
export function ruleToApi(rule: CustomPolicyRule): ApiRule {
  const stored = rule.stored;
  const storedConstraints = stored?.constraint ?? [];
  // The hidden constraints belong to the visible one. When the person clears
  // it, the whole condition is gone: sending the rest would keep a limit they
  // can no longer see (and the signed policy would still carry it).
  const constraints = rule.constraint
    ? [
        constraintToApi(rule.constraint, storedConstraints[0]),
        ...storedConstraints.slice(1),
      ]
    : [];
  // "obligation" and "duty" are the same thing on the screens: keep the word
  // the server used unless the person picked another kind of rule.
  const type =
    stored && ruleTypeFromApi(stored.type) === rule.type
      ? stored.type
      : (rule.type as ApiRuleType);
  return {
    id: rule.id,
    type,
    action: rule.action,
    constraint: constraints,
  };
}

export function rulesToApi(rules: CustomPolicyRule[]): ApiRule[] {
  return rules.map(ruleToApi);
}

export function visibilityFromApi(
  visibility: 'listed' | 'unlisted'
): Visibility {
  return visibility === 'unlisted' ? 'UNLISTED' : 'LISTED';
}

export function visibilityToApi(visibility: Visibility): 'listed' | 'unlisted' {
  return visibility === 'UNLISTED' ? 'unlisted' : 'listed';
}

// The backend only knows a dataspace by its id and a label. Nothing else about
// it is available yet, so the rest is left empty rather than invented.
export function dataspaceFromApi(dataspace: ApiDataspace): Dataspace {
  return {
    id: dataspace.id,
    name: dataspace.label,
    description: '',
    memberCount: 0,
  };
}

export function dataspaceNameById(
  dataspaces: ApiDataspace[] | undefined,
  id: string
): string {
  return dataspaces?.find((d) => d.id === id)?.label ?? id;
}

const STATUS_FROM_API: Record<ApiPublicationStatus, PublicationStatus> = {
  draft: 'DRAFT',
  pending_team_review: 'PENDING_TEAM_REVIEW',
  changes_requested: 'CHANGES_REQUESTED',
  pending_approval: 'PENDING_APPROVAL',
  approved: 'APPROVED',
  rejected: 'REJECTED',
  revoked: 'REVOKED',
  withdrawn: 'WITHDRAWN',
  dataspace_refused: 'DATASPACE_REFUSED',
};

// A status this screen doesn't know yet stays visible as its raw value (the
// badge shows it as unknown) rather than being guessed into another one.
export function publicationStatusFromApi(
  status: ApiPublicationStatus
): PublicationStatus {
  return STATUS_FROM_API[status] ?? (status as unknown as PublicationStatus);
}

export function publicationFromApi(api: ApiPublication): SharedPublication {
  const decision = api.latest_decision;
  return {
    id: api.id,
    assetId: api.asset_id,
    dataProductId: api.data_product.id,
    dataProductName: api.data_product.name,
    dataspaceId: api.dataspace_id,
    status: publicationStatusFromApi(api.status),
    visibility: visibilityFromApi(api.visibility),
    description: api.description,
    revision: api.revision,
    rules: rulesFromApi(api.rules),
    policyTemplateRef: api.policy_template_ref,
    manualReviewRequired: api.manual_review_required ?? false,
    draftedById: api.drafted_by_keycloak_user_id ?? '',
    draftedByName: api.drafted_by_display_name ?? null,
    createdAt: api.published_at,
    approvedAt: api.approved_at ?? null,
    revokedAt: api.revoked_at ?? null,
    revocationReason: api.revocation_reason ?? '',
    dataspaceRefusalReason: api.dataspace_refusal_reason ?? '',
    latestDecision: decision
      ? {
          stage: decision.stage,
          decision: decision.decision,
          reason: decision.reason,
          revision: decision.publication_revision,
          decidedAt: decision.decided_at,
        }
      : null,
  };
}
