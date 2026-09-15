import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown, Users, User } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Slide, toast } from 'react-toastify';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useRequestAccessMutation } from '@/modules/data-product/data-product';
import { DataProduct } from '@/modules/data-product/interface';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import Button from '@/common/components/ui/Button';

const PURPOSES_EN = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
];

const PURPOSES_FR = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  "Projets d'innovation",
];

function InlineSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { label: string; value: string }[];
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-[40px] px-3 pr-9 rounded-[10px] border text-[14px] text-left bg-white outline-none transition-colors flex items-center relative ${
          open ? 'border-primary ring-1 ring-primary' : 'border-[#e5e7eb]'
        }`}
      >
        <span
          className={`flex-1 truncate ${selected ? 'text-[#111827]' : 'text-[#9ca3af]'}`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#9ca3af] shrink-0 absolute right-3 top-1/2 -translate-y-1/2 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mt-1 border border-[#e5e7eb] rounded-[10px] bg-white shadow-sm overflow-y-auto max-h-48">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-2.5 text-[14px] transition-colors ${
                value === opt.value
                  ? 'bg-primary-50 text-primary'
                  : 'text-[#111827] hover:bg-[#f9fafb]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function RequestAccessModal({
  product,
  onClose,
  onSuccess,
}: {
  product: DataProduct | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: teamsData } = useGetCurrentUserTeamsQuery();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isStandardUser = roleData?.user_data.role === 'standard_user';
  const [requestAccess] = useRequestAccessMutation();

  const [consumerChoice, setConsumerChoice] = useState<'SINGLE_USER' | 'TEAM'>(
    'SINGLE_USER'
  );
  const [selectedTeam, setSelectedTeam] = useState('');
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestedProduct, setRequestedProduct] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      setConsumerChoice(isStandardUser ? 'SINGLE_USER' : 'TEAM');
      setSelectedTeam('');
      setSelectedPurpose('');
    }
    // Clear any stale success state from a previous, now-closed or
    // now-different, request so a late-resolving request can't pop it back up.
    setRequestedProduct(null);
  }, [product, isStandardUser]);

  useEffect(() => {
    if (
      !isStandardUser &&
      consumerChoice === 'TEAM' &&
      teamsData?.teams?.length
    ) {
      setSelectedTeam(teamsData.teams[0].id);
    }
  }, [isStandardUser, consumerChoice, teamsData]);

  const handleSubmit = async () => {
    if (!product || !selectedPurpose) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
      return;
    }
    if (consumerChoice === 'TEAM' && !selectedTeam) {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
      return;
    }
    setSubmitting(true);
    try {
      const selectedTeamObj = teamsData?.teams?.find(
        (t) => t.id === selectedTeam
      );
      await requestAccess({
        id: product.id,
        access_scope: consumerChoice,
        purpose: selectedPurpose,
        ...(consumerChoice === 'TEAM' && selectedTeam
          ? {
              selected_team: selectedTeam,
              selected_team_name: selectedTeamObj?.name || '',
            }
          : {}),
      }).unwrap();
      setRequestedProduct(product.name);
      onSuccess?.();
    } catch {
      toast.error(t('dataCatalog.requestAccessModal.errorMessage'), {
        position: 'bottom-right',
        autoClose: 2000,
        theme: 'colored',
        transition: Slide,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const purposes = i18n.language === 'fr' ? PURPOSES_FR : PURPOSES_EN;

  const canSubmit =
    !!selectedPurpose && !(consumerChoice === 'TEAM' && !selectedTeam);

  if (requestedProduct && product) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('dataCatalog.requestAccessModal.successTitle')}
        message={t('dataCatalog.requestAccessModal.successMessage')}
        detail={requestedProduct}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          setRequestedProduct(null);
          onClose();
        }}
      />
    );
  }

  return (
    <AnimatePresence>
      {product && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[600] flex items-center justify-center bg-black/50 px-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="bg-white rounded-[14px] shadow-xl w-full max-w-lg p-6 space-y-5"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#111827]">
                  {t('dataCatalog.requestAccessModal.title')}
                </h2>
                <p className="text-[14px] text-[#6b7280] mt-0.5">
                  {t('dataCatalog.requestAccessModal.subtitle')}{' '}
                  <span className="font-semibold text-[#374151]">
                    {product.name}
                  </span>
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                aria-label={t('buttons.cancel')}
                onClick={onClose}
              />
            </div>

            {/* Scope — hidden for standard users */}
            {!isStandardUser && (
              <div className="space-y-2">
                <p className="text-[14px] font-medium text-[#374151]">
                  {t('dataCatalog.requestAccessModal.scopeLabel')}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      {
                        value: 'TEAM' as const,
                        Icon: Users,
                        label: t('dataCatalog.requestAccessModal.scopeTeam'),
                        sub: t('dataCatalog.requestAccessModal.scopeTeamDesc'),
                      },
                      {
                        value: 'SINGLE_USER' as const,
                        Icon: User,
                        label: t(
                          'dataCatalog.requestAccessModal.scopePersonal'
                        ),
                        sub: t(
                          'dataCatalog.requestAccessModal.scopePersonalDesc'
                        ),
                      },
                    ] as const
                  ).map(({ value, Icon, label, sub }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setConsumerChoice(value)}
                      className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                        consumerChoice === value
                          ? 'border-primary bg-primary/5'
                          : 'border-[#EBE6E8] bg-white hover:border-primary/40 hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${
                          consumerChoice === value
                            ? 'bg-primary/15 text-primary'
                            : 'bg-[#F3F4F6] text-[#717171]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p
                          className={`text-[13px] font-semibold leading-5 ${
                            consumerChoice === value
                              ? 'text-primary'
                              : 'text-[#0B0B0B]'
                          }`}
                        >
                          {label}
                        </p>
                        <p className="text-[11px] text-[#717171] leading-4 mt-0.5">
                          {sub}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Purpose */}
            <div className="space-y-1">
              <p className="text-[14px] font-medium text-[#374151]">
                {t('dataCatalog.requestAccessModal.purposeLabel')}
              </p>
              <InlineSelect
                value={selectedPurpose}
                onChange={setSelectedPurpose}
                placeholder={t(
                  'dataCatalog.requestAccessModal.purposePlaceholder'
                )}
                options={purposes.map((p) => ({ label: p, value: p }))}
              />
              {!selectedPurpose && (
                <p className="text-[12px] text-[#6b7280]">
                  {t('dataCatalog.requestAccessModal.purposeRequiredHint')}
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="neutral" size="lg" onClick={onClose}>
                {t('buttons.cancel')}
              </Button>
              <Button
                variant="primary"
                size="lg"
                loading={submitting}
                disabled={!canSubmit}
                onClick={handleSubmit}
              >
                {t('dataCatalog.requestAccessModal.submitButton')}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
