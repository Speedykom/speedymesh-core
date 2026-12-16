import React from 'react';
import { Lock, Clock, Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import EntityCard from '@/common/components/ui/EntityCard';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';
import AccessTypeBadge from './AccessTypeBadge';
import { ConformityBadge } from './conformity/ConformityBadge';
import { QualityLine } from './quality/QualityLine';
import type { Conformity, LatestValidation } from '../interface';

interface CatalogCardProps {
  productId: string;
  name: string;
  purpose?: string;
  ownerName: string;
  teamName?: string;
  domainName?: string;
  formattedUpdate: string | null;
  version?: string;
  scheduleInterval?: string;
  tagNames: string[];
  accessType?: string;
  conformity?: Conformity | null;
  /** The latest validation run; null when never validated, left out when
   * the source does not carry it (search results). */
  latestValidation?: LatestValidation | null;
  enablePreview?: boolean;
  hasFullAccess: boolean;
  isPending: boolean;
  viewOnly: boolean;
  onRequestAccess: () => void;
  /** Off when the request endpoint is not offered for this product. */
  canRequestAccess?: boolean;
  variant?: 'grid' | 'list';
  /** Where a search hit matched, under the purpose. */
  matchLine?: React.ReactNode;
}

export default function CatalogCard({
  productId,
  name,
  purpose,
  ownerName,
  teamName,
  domainName,
  formattedUpdate,
  version,
  scheduleInterval,
  tagNames,
  accessType,
  conformity,
  latestValidation,
  enablePreview,
  hasFullAccess,
  isPending,
  viewOnly,
  onRequestAccess,
  canRequestAccess = true,
  variant = 'grid',
  matchLine,
}: CatalogCardProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const showPurpose = Boolean(purpose) && variant === 'grid';
  const isLocked = (accessType !== 'public' || viewOnly) && !hasFullAccess;

  // The badges get a row of their own so the title keeps its full width.
  const accessRow = {
    label: t('dataCatalog.visibilityLabel'),
    value: (
      <span className="flex flex-wrap gap-1">
        <AccessTypeBadge accessType={accessType} />
        <ConformityBadge conformity={conformity} />
        {isLocked && <Status status="locked" label={t('dataCatalog.locked')} />}
        {enablePreview && (
          <Status status="preview" label={t('dataCatalog.preview')} />
        )}
      </span>
    ),
  };

  const qualityRows =
    latestValidation === undefined
      ? []
      : [
          {
            label: t('dataCatalog.quality'),
            value: (
              <QualityLine
                latestValidation={latestValidation}
                testId="catalog-quality"
              />
            ),
          },
        ];

  const gridMetadata = [
    accessRow,
    ...qualityRows,
    { label: t('dataCatalog.owner'), value: ownerName },
    ...(teamName ? [{ label: t('dataCatalog.team'), value: teamName }] : []),
    ...(domainName
      ? [{ label: t('dataCatalog.domain'), value: domainName }]
      : []),
    ...(formattedUpdate
      ? [{ label: t('dataCatalog.updated'), value: formattedUpdate }]
      : []),
    ...(version ? [{ label: t('dataCatalog.version'), value: version }] : []),
    ...(scheduleInterval
      ? [{ label: t('dataCatalog.schedule'), value: scheduleInterval }]
      : []),
    ...(tagNames.length > 0
      ? [
          {
            label: t('dataCatalog.tagsLabel', { defaultValue: 'Tags' }),
            value: (
              <span className="flex flex-wrap gap-1">
                {tagNames.slice(0, 2).map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-full text-[12px] bg-primary-50 text-primary font-medium"
                  >
                    {tag}
                  </span>
                ))}
                {tagNames.length > 2 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[12px] bg-gray-100 text-gray-500 font-medium">
                    +{tagNames.length - 2} more
                  </span>
                )}
              </span>
            ),
          },
        ]
      : []),
  ];

  const listMetadata = [
    accessRow,
    ...qualityRows,
    { label: t('dataCatalog.owner'), value: ownerName },
    ...(teamName ? [{ label: t('dataCatalog.team'), value: teamName }] : []),
    ...(domainName
      ? [{ label: t('dataCatalog.domain'), value: domainName }]
      : []),
    ...(formattedUpdate
      ? [{ label: t('dataCatalog.updated'), value: formattedUpdate }]
      : []),
  ];

  const metadata = variant === 'list' ? listMetadata : gridMetadata;

  let secondaryAction: React.ReactNode;

  if (hasFullAccess) {
    secondaryAction = (
      <Button
        variant="primary"
        size="lg"
        icon={Eye}
        onClick={() => router.push(`/data-products/${productId}?from=catalog`)}
        className="flex-1"
      >
        {t('dataCatalog.viewProduct')}
      </Button>
    );
  } else if (isPending) {
    secondaryAction = (
      <Button
        variant="warning"
        size="lg"
        icon={Clock}
        disabled
        className="flex-1"
      >
        {t('dataCatalog.requestPending')}
      </Button>
    );
  } else if (viewOnly) {
    secondaryAction = (
      <div className="flex-1 flex gap-3">
        <Button
          variant="neutral"
          size="lg"
          icon={Eye}
          aria-label={t('dataCatalog.viewPreview')}
          onClick={() =>
            router.push(`/data-products/${productId}?from=catalog`)
          }
          className="shrink-0"
          title={t('dataCatalog.viewPreview')}
        />
        {canRequestAccess && (
          <Button
            variant="secondary"
            size="lg"
            icon={Lock}
            onClick={onRequestAccess}
            data-testid="catalog-request-access"
            className="flex-1"
          >
            {t('dataCatalog.requestAccess')}
          </Button>
        )}
      </div>
    );
  } else if (canRequestAccess) {
    secondaryAction = (
      <Button
        variant="secondary"
        size="lg"
        icon={Lock}
        onClick={onRequestAccess}
        data-testid="catalog-request-access"
        className="flex-1"
      >
        {t('dataCatalog.requestAccess')}
      </Button>
    );
  }

  return (
    <EntityCard
      data-testid="catalog-card"
      variant={variant}
      title={name}
      // Names that differ only in a suffix must stay apart: the title wraps
      // to two lines instead of one; EntityCard keeps the full name on hover.
      className="[&_h3]:line-clamp-2 [&_h3]:whitespace-normal [&_h3]:break-words"
      metadata={metadata}
      listContent={matchLine}
      secondaryAction={secondaryAction}
    >
      {/* One child or none: EntityCard spaces the body only when it has one. */}
      {(showPurpose || matchLine) && (
        <>
          {showPurpose && (
            <p className="text-[12px] text-gray-500 leading-[1.5] line-clamp-2">
              {purpose}
            </p>
          )}
          {matchLine}
        </>
      )}
    </EntityCard>
  );
}
