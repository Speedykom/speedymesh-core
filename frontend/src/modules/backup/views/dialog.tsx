import { Dialog, Transition } from '@headlessui/react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import punycode from 'punycode';
import { DagDetails } from '../interface';
import { FaPlay } from 'react-icons/fa';
import { AiOutlineStop } from 'react-icons/ai';
import { Button } from '@tremor/react';
import Orchestration from '../components/StepperElements/Orchestration';

export default function ProcessChainDialog({
  isOpen,
  setIsOpen,
  tab,
  backupData,
  reportTabIsActive,
  setReportTabIsActive,
  handleRunBackup,
  handleToggleBackupStatus,
  handleViewReport,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tab: number;
  setTab: React.Dispatch<React.SetStateAction<number>>;
  backupData: DagDetails;
  reportTabIsActive: boolean;
  setReportTabIsActive: React.Dispatch<React.SetStateAction<boolean>>;
  handleRunBackup: (dagId: string) => void;
  handleToggleBackupStatus: (dagId: string) => void;
  handleViewReport: (dagId: string) => void;
}) {
  const backupName = punycode.toUnicode(backupData?.dag_id ?? '');
  function closeModal() {
    setIsOpen(false);
    setReportTabIsActive(false);
  }
  const { t } = useTranslation();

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
                  {t('processChainDialog.backupChainText')} {backupName}
                </h1>

                <div className="py-4">
                  <Button
                    title={t('backupDialog.startBackup')}
                    onClick={() => handleRunBackup(backupData?.dag_id)}
                    className="p-2 bg-green-600 text-white rounded-md"
                  >
                    <FaPlay size="24" className="mr-2" />
                    {t('backupDialog.startBackup')}
                  </Button>
                  <Button
                    title={t('backupDialog.disableBackup')}
                    onClick={() => handleToggleBackupStatus(backupData?.dag_id)}
                    className="p-2 bg-red-600 text-white rounded-md ml-4"
                  >
                    <AiOutlineStop size="24" className="mr-2" />
                    {t('backupDialog.disableBackup')}
                  </Button>
                  <Button
                    title={t('backupDialog.viewReport')}
                    onClick={() => handleViewReport(backupData?.dag_id)}
                    className="p-2 bg-blue-600 text-white rounded-md ml-4"
                  >
                    {t('backupDialog.viewReport')}
                  </Button>
                </div>

                {reportTabIsActive && tab === 0 && (
                  <Orchestration
                    dagId={backupData?.dag_id}
                    description={backupData?.description ?? ''}
                    lastParsedTime={backupData?.last_parsed_time ?? ''}
                    nextDagRun={backupData?.next_dagrun ?? ''}
                  />
                )}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
