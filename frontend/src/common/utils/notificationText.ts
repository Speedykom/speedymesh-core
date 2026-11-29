import { formatDateTime } from '@/common/utils/datetime';
import { complianceLine } from '@/modules/data-product/utils/quality';

/**
 * Writes a notification in the language the person chose.
 *
 * The server sends, with each notification, a label for the title, a label for
 * the message and the values to fill in (`metadata.title_i18n_key`,
 * `metadata.i18n_key`, `metadata.params`). Notifications stored before that
 * existed carry only English (or French) text, so the known wordings are
 * recognised and written the same way. Anything else is shown as it was stored.
 */

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface NotificationText {
  title: string;
  message: string;
  metadata?: Record<string, unknown> | null;
}

type Params = Record<string, unknown>;

interface Recognised {
  titleKey?: string;
  messageKey?: string;
  params?: Params;
}

export const NOTIFICATION_KEYS = {
  accessRequestNewTitle: 'notifications.accessRequest.newTitle',
  accessRequestNewOwner: 'notifications.accessRequest.newOwner',
  accessRequestNewTeamAdmin: 'notifications.accessRequest.newTeamAdmin',
  accessRequestDecisionTitle: 'notifications.accessRequest.decisionTitle',
  accessRequestApproved: 'notifications.accessRequest.approved',
  accessRequestDenied: 'notifications.accessRequest.denied',
  accessRequestRevokedTitle: 'notifications.accessRequest.revokedTitle',
  accessRequestRevoked: 'notifications.accessRequest.revoked',
  dataProductTitle: 'notifications.dataProduct.title',
  dataProductCreatedTitle: 'notifications.dataProduct.createdTitle',
  dataProductCreatedTeam: 'notifications.dataProduct.createdTeam',
  dataContractTitle: 'notifications.dataContract.title',
  dataContractValidationFailureTitle:
    'notifications.dataContract.validationFailureTitle',
  dataContractValidationFailure: 'notifications.dataContract.validationFailure',
  dataContractValidationFailureWithScore:
    'notifications.dataContract.validationFailureWithScore',
  dataContractNoReason: 'notifications.dataContract.noReason',
  dataContractNoSpecificReasons: 'notifications.dataContract.noSpecificReasons',
} as const;

const K = NOTIFICATION_KEYS;

// The Quality tab's own words, so the score line reads the same in both places
// (SPEED-1883). Two of them exist only as their singular and plural forms.
const QUALITY = {
  scoreLine: 'dataProductDetails.quality.scoreLine',
  notRun: 'dataProductDetails.quality.notRun',
  noScore: 'dataProductDetails.quality.noScore',
} as const;

// The titles the server wrote before it sent labels, in English and in French
// (the server wrote the language of the person's profile).
const KNOWN_TITLES: Record<string, string> = {
  'New Access Request': K.accessRequestNewTitle,
  "Nouvelle demande d'accès": K.accessRequestNewTitle,
  'Access request status update': K.accessRequestDecisionTitle,
  "Mise à jour du statut de la demande d'accès": K.accessRequestDecisionTitle,
  'Access revoked': K.accessRequestRevokedTitle,
  'Accès révoqué': K.accessRequestRevokedTitle,
  'New Data Product': K.dataProductCreatedTitle,
  'Data Product': K.dataProductTitle,
  'Data Contract': K.dataContractTitle,
  'Data Contract Validation Failure': K.dataContractValidationFailureTitle,
};

const VALIDATION_FAILURE =
  /^DATA PRODUCT '(.+)' \(ID: (.+?)\) failed validation\.\n\n❌ FAILURE REASONS: \n([\s\S]*?)\n\n🕒 VALIDATED ON: {2}(.+)$/;

// The messages the server wrote before it sent labels. Each pattern is exact,
// so a message that only looks similar is left as it was stored.
const KNOWN_MESSAGES: Array<{
  pattern: RegExp;
  recognise: (match: RegExpMatchArray) => Recognised;
}> = [
  {
    pattern: /^User (.+) has requested access to your data product (.+)\.$/,
    recognise: ([, user, product]) => ({
      messageKey: K.accessRequestNewOwner,
      params: { user, product },
    }),
  },
  {
    pattern:
      /^L'utilisateur (.+) a demandé l'accès à votre produit de données (.+)\.$/,
    recognise: ([, user, product]) => ({
      messageKey: K.accessRequestNewOwner,
      params: { user, product },
    }),
  },
  {
    pattern:
      /^An access request for data product (.+) has been made by (.+)\.$/,
    recognise: ([, product, user]) => ({
      messageKey: K.accessRequestNewTeamAdmin,
      params: { user, product },
    }),
  },
  {
    pattern:
      /^Une demande d'accès a été effectuée pour le produit de données (.+) par (.+)\.$/,
    recognise: ([, product, user]) => ({
      messageKey: K.accessRequestNewTeamAdmin,
      params: { user, product },
    }),
  },
  {
    pattern: /^Your access request for (.+) has been (approved|denied)$/,
    recognise: ([, product, decision]) => ({
      messageKey:
        decision === 'approved'
          ? K.accessRequestApproved
          : K.accessRequestDenied,
      params: { product },
    }),
  },
  {
    pattern: /^Votre demande d'accès pour (.+) a été (acceptée|refusée)$/,
    recognise: ([, product, decision]) => ({
      messageKey:
        decision === 'acceptée'
          ? K.accessRequestApproved
          : K.accessRequestDenied,
      params: { product },
    }),
  },
  {
    pattern: /^Your access to (.+) has been revoked$/,
    recognise: ([, product]) => ({
      messageKey: K.accessRequestRevoked,
      params: { product },
    }),
  },
  {
    pattern: /^Votre accès à (.+) a été révoqué$/,
    recognise: ([, product]) => ({
      messageKey: K.accessRequestRevoked,
      params: { product },
    }),
  },
  {
    pattern: /^New data product '(.+)' has been created in your team by (.+)$/,
    recognise: ([, name, username]) => ({
      messageKey: K.dataProductCreatedTeam,
      params: { name, username },
    }),
  },
  {
    pattern: VALIDATION_FAILURE,
    recognise: ([, product, productId, reasons, validatedOn]) => ({
      messageKey: K.dataContractValidationFailure,
      params: {
        product,
        productId,
        reasons: parseStoredReasons(reasons),
        validatedAt: parseStoredDate(validatedOn),
      },
    }),
  },
];

/** "name: reason" lines of a stored validation failure, as the server now sends them. */
function parseStoredReasons(text: string): Array<{
  name: string;
  reason: string | null;
}> {
  if (text.trim() === 'Validation failed without specific reasons.') {
    return [];
  }

  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const separator = line.indexOf(': ');
      if (separator === -1) return { name: line, reason: null };

      const reason = line.slice(separator + 2);
      return {
        name: line.slice(0, separator),
        reason: reason === 'No reason provided' ? null : reason,
      };
    });
}

/** "October 28, 2026 at 09:30 UTC" as an ISO date, or the text itself if it does not parse. */
function parseStoredDate(text: string): string {
  const parsed = new Date(text.replace(' at ', ' '));

  return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString();
}

function dateLocale(language: string): string {
  return language.toLowerCase().startsWith('fr') ? 'fr-FR' : 'en-GB';
}

function isObject(value: unknown): value is Params {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The values the server sent, turned into text for the translation. */
function prepareParams(raw: unknown, t: Translate, language: string): Params {
  const params: Params = isObject(raw) ? { ...raw } : {};

  // An older server sent the product name as `data_product_name`.
  if (params.name === undefined && params.data_product_name !== undefined) {
    params.name = params.data_product_name;
  }

  // The moments the server sends as ISO dates, written in the person's language.
  for (const name of ['validatedAt', 'switchedAt']) {
    const value = params[name];
    if (typeof value === 'string') {
      const parsed = new Date(value);
      params[name] = Number.isNaN(parsed.getTime())
        ? value
        : formatDateTime(value, dateLocale(language));
    }
  }

  // How close the product is (SPEED-1883), in the Quality tab's own words.
  if (typeof params.ran === 'number' && typeof params.passed === 'number') {
    const line = complianceLine({
      passed_checks: params.passed,
      ran_checks: params.ran,
      not_run_checks: typeof params.notRun === 'number' ? params.notRun : 0,
      compliance_score: typeof params.score === 'number' ? params.score : null,
    });
    params.scoreLine =
      line?.kind === 'score'
        ? [
            t(QUALITY.scoreLine, {
              count: line.ran,
              passed: line.passed,
              ran: line.ran,
              score: line.score,
            }),
            line.notRun > 0 ? t(QUALITY.notRun, { count: line.notRun }) : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : t(QUALITY.noScore);
  }

  if (Array.isArray(params.reasons)) {
    const lines = params.reasons.map((entry) => {
      const { name, reason } = isObject(entry)
        ? entry
        : { name: String(entry), reason: null };
      return `${String(name)}: ${
        reason ? String(reason) : t(K.dataContractNoReason)
      }`;
    });
    const none = t(K.dataContractNoSpecificReasons);
    // Older notifications show the checks one per line; the newer one as a
    // short list (SPEED-1883).
    params.failedChecks = lines.length
      ? lines.map((line) => `- ${line}`).join('\n')
      : none;
    params.reasons = lines.length ? lines.join('\n') : none;
  }

  return params;
}

function recognised(notification: NotificationText): Recognised {
  const titleKey = KNOWN_TITLES[notification.title.trim()];

  for (const { pattern, recognise } of KNOWN_MESSAGES) {
    const match = notification.message?.match(pattern);
    if (match) {
      return { titleKey, ...recognise(match) };
    }
  }

  return { titleKey };
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

export function notificationTitle(
  notification: NotificationText,
  t: Translate
): string {
  const key =
    text(notification.metadata?.title_i18n_key) ??
    recognised(notification).titleKey;

  return key ? t(key) : notification.title;
}

export function notificationMessage(
  notification: NotificationText,
  t: Translate,
  language: string
): string {
  const metadata = notification.metadata;
  const sentKey = text(metadata?.i18n_key);
  const known = sentKey ? undefined : recognised(notification);
  const key = sentKey ?? known?.messageKey;

  if (!key) return notification.message || '';

  const params = prepareParams(
    sentKey ? metadata?.params : known?.params,
    t,
    language
  );

  return t(key, params);
}
