import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import punycode from 'punycode';
import Orchestration from '../components/StepperElements/Orchestration';
import History from '../components/StepperElements/History';
import { DagDetails } from '../interface';
import Tabs from '@/common/components/ui/Tabs';
import Modal from '@/common/components/ui/Modal';

export default function BackupRestoreDialog({
  isOpen,
  setIsOpen,
  backupData,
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
    <Modal
      isOpen={isOpen}
      onClose={closeModal}
      size="wide"
      title={`${t('backupRestoreDialog.chainText')} ${backupName}`}
    >
      <Tabs
        tabs={[
          {
            key: 'orchestration',
            label: t('backupRestoreDialog.orchestration'),
          },
          {
            key: 'history',
            label: t('backupRestoreDialog.history'),
          },
        ]}
        activeKey={activeTab}
        onChange={setActiveTab}
        className="mb-0"
      />
      <div className="pt-4">{renderTabContent()}</div>
    </Modal>
  );
}
