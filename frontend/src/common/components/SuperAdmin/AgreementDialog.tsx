import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { ArrowRightIcon } from '@heroicons/react/20/solid';
import { useTranslation } from 'react-i18next';

type AgreementDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  agreements: any[];
};

export default function AgreementDialog({
  isOpen,
  onClose,
  agreements,
}: AgreementDialogProps) {
  const { t } = useTranslation();
  if (!agreements || agreements.length === 0) {
    return null;
  }

  const isSample = agreements[0]?.status === 'SAMPLE';

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[10000]" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black bg-opacity-25" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-2xl transform overflow-hidden rounded-2xl bg-white p-6 text-left align-middle shadow-xl transition-all">
                {/* Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Dialog.Title
                      as="h3"
                      className="text-lg font-semibold text-gray-900"
                    >
                      {t('OrgMap.agreementDetails')}
                    </Dialog.Title>
                    <span className="px-2 py-0.5 text-xs bg-primary/10 text-primary rounded-full font-semibold">
                      {agreements.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="text-gray-400 hover:text-gray-500 transition-colors"
                    onClick={onClose}
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </div>

                {/* Body */}
                <div className="max-h-[60vh] overflow-y-auto space-y-3 mt-4">
                  {isSample ? (
                    <p className="text-sm text-gray-500 italic text-center py-8">
                      {t('OrgMap.samplePreview')}
                    </p>
                  ) : (
                    agreements.map((agreement, index) => {
                      const directionParts = agreement.direction
                        ? agreement.direction.split(' → ')
                        : null;

                      return (
                        <div
                          key={index}
                          className="rounded-xl border border-gray-200 p-4 space-y-3 hover:border-primary/30 transition-colors"
                        >
                          {/* Top row: resource name + type badge */}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-gray-900 text-sm">
                              {agreement.resource_name}
                            </span>
                            {agreement.resource_type && (
                              <span className="px-2 py-0.5 text-[11px] rounded-full bg-gray-100 text-gray-600 font-medium">
                                {agreement.resource_type}
                              </span>
                            )}
                          </div>

                          {/* Direction row */}
                          {agreement.direction && (
                            <div className="text-sm text-gray-700 flex items-center flex-wrap gap-0.5">
                              {directionParts && directionParts.length === 2 ? (
                                <>
                                  <span>{directionParts[0]}</span>
                                  <span className="text-primary font-bold mx-1">
                                    <ArrowRightIcon className="inline h-3.5 w-3.5" />
                                  </span>
                                  <span>{directionParts[1]}</span>
                                </>
                              ) : (
                                <span>{agreement.direction}</span>
                              )}
                            </div>
                          )}

                          {/* Details grid */}
                          <div className="grid grid-cols-3 gap-3">
                            <div>
                              <p className="text-[10px] text-gray-400 uppercase tracking-wide">
                                {t('OrgMap.accessScope')}
                              </p>
                              <p className="text-xs text-gray-700 font-medium mt-0.5">
                                {agreement.access_scope || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-gray-400 uppercase tracking-wide">
                                {t('OrgMap.purpose')}
                              </p>
                              <p className="text-xs text-gray-700 font-medium mt-0.5 truncate">
                                {agreement.purpose || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-gray-400 uppercase tracking-wide">
                                {t('OrgMap.created')}
                              </p>
                              <p className="text-xs text-gray-700 font-medium mt-0.5">
                                {agreement.creation_date
                                  ? new Date(
                                      agreement.creation_date
                                    ).toLocaleDateString()
                                  : '—'}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
