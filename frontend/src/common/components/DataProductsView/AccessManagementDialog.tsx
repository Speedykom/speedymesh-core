import { Button, Card, Select, SelectItem } from '@tremor/react';
import type React from 'react';
import { useState, useEffect } from 'react';
import Modal from 'react-modal';
import { FaUserCircle } from 'react-icons/fa';
import { HiUserGroup } from 'react-icons/hi';
import { Slide, toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useRequestAccessMutation } from '@/modules/data-product/data-product';
import { accessRequestApi } from '@/modules/access-request/access-request';
import { useDispatch } from 'react-redux';
import { useRouter } from 'next/router';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import { motion } from 'framer-motion';

interface AccessManagementDataProductDialogProps {
  isAccessManagementDialogOpen: boolean;
  setIsAccessManagementDialogOpen: React.Dispatch<
    React.SetStateAction<boolean>
  >;
  isTeamAdmin: boolean;
  requestInfo: { name?: string; team?: { name: string } | null };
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
  isTeamAdmin,
  requestInfo,
}: AccessManagementDataProductDialogProps) {
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [selectedPurpose, setSelectedPurpose] = useState<string>('');

  const [requestAccess] = useRequestAccessMutation();
  const dispatch = useDispatch();
  const router = useRouter();
  const { data: teamsList } = useGetCurrentUserTeamsQuery();
  const { id } = router.query;

  type ToastType = 'success' | 'error' | 'info' | 'warn';
  const showToast = (type: ToastType, message: string) => {
    toast[type](message, {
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
  };

  const handleRequestAccess = async () => {
    try {
      if (!selectedPurpose || (consumerChoice === 2 && !selectedTeam)) {
        showToast('error', t('accessManagement.missingFields'));
        return;
      }
      const access_scope = consumerChoice === 2 ? 'TEAM' : 'SINGLE_USER';
      const selectedTeamObj = teamsList?.teams.find(
        (team) => team.id === selectedTeam
      );
      const selectedTeamName = selectedTeamObj?.name || '';
      const requestData = {
        id: id as string,
        access_scope,
        purpose: selectedPurpose,
        ...(consumerChoice === 2 &&
          selectedTeam && {
            selected_team: selectedTeam,
            selected_team_name: selectedTeamName,
          }),
      };
      await requestAccess(requestData).unwrap();
      dispatch(accessRequestApi.util.invalidateTags(['AccessRequest']));
      showToast('success', t('accessManagement.successNotif'));
      setIsAccessManagementDialogOpen(false);
    } catch (error: any) {
      if (error?.message === 'Access request already exists.') {
        showToast('warn', t('accessManagement.alreadyExists'));
      } else {
        showToast('error', 'Failed to request access');
      }
    }
  };

  function closeModal() {
    setIsAccessManagementDialogOpen(false);
  }

  const { t, i18n } = useTranslation();
  const [consumerChoice, setConsumerChoice] = useState<number>(
    isTeamAdmin ? 2 : 3
  );

  useEffect(() => {
    if (isTeamAdmin && consumerChoice === 2 && teamsList?.teams?.length) {
      setSelectedTeam(teamsList.teams[0].id);
    }
  }, [isTeamAdmin, consumerChoice, teamsList]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 absolute top-0 left-0 shadow-inner">
      <Modal
        isOpen={isAccessManagementDialogOpen}
        appElement={document.getElementById('__next') || undefined}
        onRequestClose={closeModal}
        contentLabel="Access Management Modal"
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50"
        overlayClassName="fixed inset-0 bg-black bg-opacity-50"
        closeTimeoutMS={300}
        aria-labelledby="modal-title"
        aria-describedby="modal-description"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.2 }}
          className="bg-white p-6 relative top-7 rounded-lg shadow-xl w-[950px] max-w-[90vw] md:max-w-[800px] lg:max-w-[950px]"
        >
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-gray-900">
                {t('accessManagement.requestAccessH')}
              </h1>
              <div className="text-sm text-gray-600">
                <p>
                  {t('accessManagement.requestAccessDesc1')}
                  <span className="text-blue-600 font-bold">
                    {requestInfo.name}
                  </span>
                </p>
                <p>
                  {t('accessManagement.requestAccessDesc3')}
                  <span className="text-blue-600 font-bold">
                    {requestInfo.team?.name || ''}
                  </span>
                  {t('accessManagement.requestAccessDesc4')}
                </p>
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex flex-row justify-between items-center">
                <p className="text-gray-500 text-sm font-medium">
                  {t('accessManagement.consumer')}
                </p>
                <p className="text-gray-500 text-sm font-medium">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-x-4 gap-y-4 justify-center">
                {isTeamAdmin && (
                  <motion.div
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className={`flex-1 min-w-0 ${
                      consumerChoice === 2
                        ? 'border-blue-600 ring-2 ring-blue-600'
                        : 'border-gray-200'
                    } border-2 rounded-lg transition-all duration-200 ease-in-out cursor-pointer`}
                    onClick={() => setConsumerChoice(2)}
                  >
                    <Card className="h-full p-4 flex flex-col items-center text-center">
                      <div className="border-dashed h-full w-full border-gray-400 border-[1px] rounded px-3 py-5 flex flex-col items-center justify-center">
                        <FaUserCircle
                          size={50}
                          className="text-gray-700 mb-3"
                        />
                        <p className="text-lg font-semibold text-gray-800">
                          {t('accessManagement.team')}
                        </p>
                        <p className="text-xs text-gray-500 italic mt-1">
                          {t('accessManagement.teamDesc')}
                        </p>
                      </div>
                    </Card>
                  </motion.div>
                )}
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className={`flex-1 min-w-0 ${
                    consumerChoice === 3
                      ? 'border-blue-600 ring-2 ring-blue-600'
                      : 'border-gray-200'
                  } border-2 rounded-lg transition-all duration-200 ease-in-out cursor-pointer`}
                  onClick={() => setConsumerChoice(3)}
                >
                  <Card className="h-full p-4 flex flex-col items-center text-center">
                    <div className="border-dashed h-full w-full border-gray-400 border-[1px] rounded px-3 py-5 flex flex-col items-center justify-center">
                      <HiUserGroup size={50} className="text-gray-700 mb-3" />
                      <p className="text-lg font-semibold text-gray-800">
                        {t('accessManagement.user')}
                      </p>
                      <p className="text-xs text-gray-500 italic mt-1">
                        {t('accessManagement.dataProductDesc')}
                      </p>
                    </div>
                  </Card>
                </motion.div>
              </div>
            </div>
            {consumerChoice === 2 && isTeamAdmin ? (
              <div className="space-y-2">
                <div className="flex flex-row justify-between items-center">
                  <p className="text-gray-700 text-sm font-medium">
                    {t('accessManagement.team')}
                  </p>
                  <p className="text-gray-700 text-sm font-medium">
                    {t('accessManagement.required')}
                  </p>
                </div>
                <div>
                  {isTeamAdmin ? (
                    <p className="text-gray-500 text-xs py-1">
                      {teamsList?.teams[0]?.name}
                    </p>
                  ) : (
                    <Select
                      defaultValue=""
                      placeholder={t('accessManagement.teamPlaceholder')}
                      onValueChange={(value) => setSelectedTeam(value)}
                    >
                      {teamsList?.teams.map((e, k) => (
                        <SelectItem value={e?.id} key={k}>
                          {e?.name}
                        </SelectItem>
                      ))}
                    </Select>
                  )}

                  <p className="text-gray-500 text-xs py-1">
                    {t('accessManagement.teamHit')}
                  </p>
                </div>
              </div>
            ) : null}
            <div className="space-y-2">
              <div className="flex flex-row justify-between items-center">
                <p className="text-gray-700 text-sm font-medium">
                  {t('accessManagement.purpose')}
                </p>
                <p className="text-gray-700 text-sm font-medium">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div>
                {i18n.language === 'fr' ? (
                  <Select
                    defaultValue=""
                    placeholder={t('accessManagement.purposePlaceholder')}
                    onValueChange={(value) => setSelectedPurpose(value)} // Ensure purpose is set for FR as well
                    className="border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                  >
                    {PurposesFR.map((e, k) => (
                      <SelectItem value={e} key={k}>
                        {e}
                      </SelectItem>
                    ))}
                  </Select>
                ) : (
                  <Select
                    defaultValue=""
                    placeholder={t('accessManagement.purposePlaceholder')}
                    onValueChange={(value) => setSelectedPurpose(value)}
                    className="border-gray-300 focus:border-blue-500 focus:ring-blue-500"
                  >
                    {PurposesEN.map((e, k) => (
                      <SelectItem value={e} key={k}>
                        {e}
                      </SelectItem>
                    ))}
                  </Select>
                )}
                <p className="text-gray-500 text-xs py-1">
                  {t('accessManagement.purposePlaceholder')}
                </p>
              </div>
            </div>
          </div>
          <div className="py-4 flex justify-end space-x-3">
            <Button
              variant="secondary"
              className="hover:bg-gray-200 text-gray-700 transition-all duration-200 ease-in-out"
              onClick={closeModal}
            >
              {t('accessManagement.cancel')}
            </Button>
            <Button
              variant="primary"
              className="bg-primary hover:bg-primary/90 text-white transition-all duration-200 ease-in-out"
              onClick={handleRequestAccess}
            >
              {t('accessManagement.applyButton')}
            </Button>
          </div>
        </motion.div>
      </Modal>
    </div>
  );
}
