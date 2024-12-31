import { Button, Callout, Card, Select, SelectItem } from '@tremor/react';
import React, { useState } from 'react';
import Modal from 'react-modal';
import { FaUserCircle } from 'react-icons/fa';
import { HiUserGroup } from 'react-icons/hi';
import { Slide, toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useRequestAccessMutation } from '@/modules/data-product/data-product';
import { useRouter } from 'next/router';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
interface AccessManagementDataProductDialogProps {
  isAccessManagementDialogOpen: boolean;
  setIsAccessManagementDialogOpen: React.Dispatch<
    React.SetStateAction<boolean>
  >;
}

const PurposesFR: Array<string> = [
  'Recherche',
  "Intégration de données (combiner ces données avec d'autres produits de données)",
  'Formation de modèles',
  'Rapports',
  'Assurance qualité',
  'Études de marché',
  'Utilisation éducative',
  'Projets d’innovation',
];

const PurposesEN: Array<string> = [
  'Research',
  'Data Integration (combine this data with other data products)',
  'Model Training',
  'Reporting',
  'Quality Assurance',
  'Market Research',
  'Educational Use',
  'Innovation Projects',
];

export default function AccessManagementDataProductDialog({
  isAccessManagementDialogOpen,
  setIsAccessManagementDialogOpen,
}: AccessManagementDataProductDialogProps) {
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [selectedAccessType, setSelectedAccessType] = useState<string>('');
  const [selectedPurpose, setSelectedPurpose] = useState<string>('');
  function closeModalSuccess() {
    setIsAccessManagementDialogOpen(false);
  }
  const [requestAccess] = useRequestAccessMutation();
  const router = useRouter();
  const { data: teamsList } = useGetCurrentUserTeamsQuery();

  const { id } = router.query;

  const handleRequestAccess = async () => {
    try {
      if (
        !selectedPurpose ||
        !selectedAccessType ||
        (consumerChoice === 2 && !selectedTeam)
      ) {
        toast.error(t('accessManagement.missingFields'), {
          position: 'bottom-right',
          autoClose: 2000,
          hideProgressBar: true,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: false,
          progress: undefined,
          theme: 'colored',
          transition: Slide,
        });
        return;
      }

      const access_scope =
        consumerChoice === 2
          ? 'TEAM'
          : consumerChoice === 3
            ? 'SINGLE_USER'
            : '';

      await requestAccess({
        id: id as string,
        selected_team: selectedTeam,
        access_type: selectedAccessType,
        purpose: selectedPurpose,
        access_scope,
      }).unwrap();

      toast.success(t('accessManagement.successNotif'), {
        position: 'bottom-right',
        autoClose: 2000,
        hideProgressBar: true,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: false,
        progress: undefined,
        theme: 'colored',
        transition: Slide,
      });
      setIsAccessManagementDialogOpen(false);
    } catch (error: any) {
      if (error?.message === 'Access request already exists.') {
        toast.warn(t('accessManagement.alreadyExists'), {
          position: 'bottom-right',
          autoClose: 2000,
          hideProgressBar: true,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: false,
          progress: undefined,
          theme: 'colored',
          transition: Slide,
        });
      } else {
        toast.error('Failed to request access', {
          position: 'bottom-right',
          autoClose: 2000,
          hideProgressBar: true,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: false,
          progress: undefined,
          theme: 'colored',
          transition: Slide,
        });
      }
    }
  };

  function closeModal() {
    setIsAccessManagementDialogOpen(false);
  }

  const { t, i18n } = useTranslation();

  const [consumerChoice, setConsumerChoice] = useState<number>(2);
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 absolute top-0 left-0 shadow-inner">
      <Modal
        isOpen={isAccessManagementDialogOpen}
        onRequestClose={closeModal}
        contentLabel="Access Management Modal"
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50"
        overlayClassName="fixed inset-0 bg-black bg-opacity-50"
        closeTimeoutMS={300}
        aria-labelledby="modal-title"
        aria-describedby="modal-description"
      >
        <div className="bg-white p-6 relative top-7 rounded shadow-lg w-[950px]">
          <div className="space-y-4">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold">
                {t('accessManagement.requestAccessH')}
              </h1>
              <div className="text-sm">
                <p>
                  {t('accessManagement.requestAccessDesc1')}
                  <span className="text-blue-600 font-bold">X</span>
                  {t('accessManagement.requestAccessDesc2')}
                  <span className="text-blue-600 font-bold">P1</span>
                </p>
                <p>
                  {t('accessManagement.requestAccessDesc3')}
                  <span className="text-blue-600 font-bold">Y</span>
                  {t('accessManagement.requestAccessDesc4')}
                </p>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-xs">
                  {t('accessManagement.consumer')}
                </p>
                <p className="text-[#575757] text-xs">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div className="flex flex-row gap-x-2 justify-center">
                <Card
                  className={`mx-auto max-w-xs m-0 p-3 cursor-pointer ${
                    consumerChoice === 2
                      ? 'border-blue-600'
                      : 'border-transparent'
                  } border-[.2rem]`}
                  onClick={() => setConsumerChoice(2)}
                >
                  <div className="border-dashed h-full w-full border-[#575757] border-[.3px] rounded px-3 py-5">
                    <div className="flex flex-row items-center text-lg gap-x-3">
                      <FaUserCircle size={50} />
                      <p>{t('accessManagement.team')}</p>
                    </div>
                    <p className="text-[.7rem] text-[#575757] italic whitespace-wrap">
                      {t('accessManagement.teamDesc')}
                    </p>
                  </div>
                </Card>
                <Card
                  className={`mx-auto max-w-xs m-0 p-3 cursor-pointer ${
                    consumerChoice === 3
                      ? 'border-blue-600'
                      : 'border-transparent'
                  } border-[.2rem]`}
                  onClick={() => setConsumerChoice(3)}
                >
                  <div className="border-dashed h-full w-full border-[#575757] border-[.3px] rounded px-3 py-5">
                    <div className="flex flex-row items-center text-lg gap-x-3">
                      <HiUserGroup size={50} />
                      <p>{t('accessManagement.user')}</p>
                    </div>
                    <p className="text-[.7rem] text-[#575757] italic">
                      {t('accessManagement.dataProductDesc')}
                    </p>
                  </div>
                </Card>
              </div>
            </div>
            {consumerChoice === 2 ? (
              <div className="space-y-1">
                <div className="flex flex-row justify-between">
                  <p className="text-[#575757] text-sm">
                    {t('accessManagement.team')}
                  </p>
                  <p className="text-[#575757] text-sm">
                    {t('accessManagement.required')}
                  </p>
                </div>
                <div>
                  <Select
                    defaultValue=""
                    placeholder={t('accessManagement.teamPlaceholder')}
                    onValueChange={(value) => setSelectedTeam(value)}
                  >
                    {teamsList?.teams.map((e, k) => (
                      <SelectItem value={e?.name} key={k}>
                        {e?.name}
                      </SelectItem>
                    ))}
                  </Select>
                  <p className="text-[#575757] text-xs py-[3px]">
                    {t('accessManagement.teamHit')}
                  </p>
                </div>
              </div>
            ) : consumerChoice === 3 ? (
              <div>
                <Callout
                  className="mt-4"
                  title={`${t('accessManagement.userAlert1')}XYZ${t(
                    'accessManagement.userAlert2'
                  )}`}
                  color="yellow"
                />
              </div>
            ) : (
              <div>error</div>
            )}
            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">
                  {t('accessManagement.accessType')}
                </p>
                <p className="text-[#575757] text-sm">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div>
                <Select
                  defaultValue=""
                  placeholder={t('accessManagement.accessTypePlaceholder')}
                  onValueChange={(value) => setSelectedAccessType(value)}
                >
                  <SelectItem value="View">
                    {t('accessManagement.view')}
                  </SelectItem>
                  <SelectItem value="Consume">
                    {t('accessManagement.consume')}
                  </SelectItem>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">
                  {t('accessManagement.purpose')}
                </p>
                <p className="text-[#575757] text-sm">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div>
                {i18n.language === 'fr' ? (
                  <Select
                    defaultValue=""
                    placeholder={t('accessManagement.purposePlaceholder')}
                  >
                    {PurposesFR.map((e, k) => (
                      <SelectItem value="0" key={k}>
                        {e}
                      </SelectItem>
                    ))}
                  </Select>
                ) : (
                  <Select
                    defaultValue=""
                    placeholder={t('accessManagement.purposePlaceholder')}
                    onValueChange={(value) => setSelectedPurpose(value)}
                  >
                    {PurposesEN.map((e, k) => (
                      <SelectItem value={e} key={k}>
                        {e}
                      </SelectItem>
                    ))}
                  </Select>
                )}
                <p className="text-[#575757] text-xs py-[3px]">
                  {t('accessManagement.purposePlaceholder')}
                </p>
              </div>
            </div>
          </div>
          <div className="py-2 flex justify-end space-x-1">
            <Button
              variant="primary"
              className="hover:bg-blue-600"
              onClick={handleRequestAccess}
            >
              {t('accessManagement.applyButton')}
            </Button>
            <Button
              variant="secondary"
              className="hover:bg-gray-200"
              onClick={closeModalSuccess}
            >
              {t('accessManagement.cancel')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
