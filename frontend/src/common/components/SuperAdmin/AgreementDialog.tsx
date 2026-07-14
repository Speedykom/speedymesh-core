import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { XMarkIcon } from '@heroicons/react/24/outline';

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

  const columns = [
    { key: 'resource_name', label: 'Resource Name' },
    { key: 'resource_type', label: 'Resource Type' },
    { key: 'access_scope', label: 'Access Scope' },
    { key: 'purpose', label: 'Purpose' },
    { key: 'direction', label: 'Direction' },
    { key: 'creation_date', label: 'Creation Date' },
  ];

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
              <Dialog.Panel className="w-full max-w-4xl transform overflow-hidden rounded-lg bg-white p-6 text-left align-middle shadow-xl transition-all">
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900 flex justify-between items-center mb-4"
                >
                  <span>{t('OrgMap.agreementDetails')}</span>
                  <button
                    type="button"
                    className="text-gray-400 hover:text-gray-500"
                    onClick={onClose}
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </Dialog.Title>

                <div className="mt-2">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-300">
                      <thead>
                        <tr>
                          {columns.map((column) => (
                            <th
                              key={column.key}
                              scope="col"
                              className="py-3.5 px-3 text-left text-sm font-semibold text-gray-900 bg-gray-50"
                            >
                              {column.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 bg-white">
                        {agreements.map((agreement, index) => (
                          <tr
                            key={index}
                            className={
                              index % 2 === 0 ? 'bg-white' : 'bg-gray-50'
                            }
                          >
                            {columns.map((column) => (
                              <td
                                key={column.key}
                                className="whitespace-nowrap py-4 px-3 text-sm "
                              >
                                {agreement[column.key]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
