import { Dialog, Transition } from '@headlessui/react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import punycode from 'punycode';
import Orchestration from '../components/StepperElements/Orchestration';
import History from '../components/StepperElements/History';
import { DagDetails } from '../interface';

export default function backupRestoreDialog({
  isOpen,
  setIsOpen,
  backupData,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  handleRunBackup,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  backupData: DagDetails;
  handleRunBackup: (dagId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState('orchestration');
  const backupName = punycode.toUnicode(backupData?.dag_id ?? '');
  const { t } = useTranslation();

  function closeModal() {
    setIsOpen(false);
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case 'orchestration':
        return (
          <Orchestration
            dagId={backupData?.dag_id}
            description={backupData?.description ?? ''}
            lastParsedTime={backupData?.last_parsed_time ?? ''}
            nextDagRun={backupData?.next_dagrun ?? ''}
          />
        );
      case 'history':
        return <History dagId={backupData?.dag_id} />;
      default:
        return null;
    }
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-10" onClose={closeModal}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/25" />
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
              <Dialog.Panel className="w-full max-w-7xl transform overflow-hidden rounded-md bg-white p-6 text-left align-middle shadow-xl transition-all">
                <h1 className="text-4xl text-center my-4 text-[#4B4B4B] font-semibold">
                  {t('backupRestoreDialog.backupChainText')} {backupName}
                </h1>
                <div className="flex space-x-4 py-4">
                  <button
                    className={`p-2 rounded-md ${activeTab === 'orchestration' ? 'bg-gray-200' : ''}`}
                    onClick={() => setActiveTab('orchestration')}
                  >
                    {t('backupRestoreDialog.orchestration')}
                  </button>
                  <button
                    className={`p-2 rounded-md ${activeTab === 'history' ? 'bg-gray-200' : ''}`}
                    onClick={() => setActiveTab('history')}
                  >
                    {t('backupRestoreDialog.history')}
                  </button>
                </div>
                <div className="pt-4">{renderTabContent()}</div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
