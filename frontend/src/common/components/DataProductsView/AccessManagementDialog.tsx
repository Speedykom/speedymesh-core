import {
  Button,
  Callout,
  Card,
  Select,
  SelectItem,
  Textarea,
} from '@tremor/react';
import React, { useState } from 'react';
import Modal from 'react-modal';
import { HiSquare3Stack3D } from 'react-icons/hi2';
import { FaUserCircle } from 'react-icons/fa';
import { HiUserGroup } from 'react-icons/hi';
import { Slide, toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

interface AccessManagementDataProductDialogProps {
  isAccessManagementDialogOpen: boolean;
  setIsAccessManagementDialogOpen: React.Dispatch<
    React.SetStateAction<boolean>
  >;
}

export default function AccessManagementDataProductDialog({
  isAccessManagementDialogOpen,
  setIsAccessManagementDialogOpen,
}: AccessManagementDataProductDialogProps) {
  function closeModalSuccess() {
    setIsAccessManagementDialogOpen(false);
    setTimeout(() => {
      toast.info(t('accessManagement.successNotif'), {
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
    }, 1200);
  }

  function closeModal() {
    setIsAccessManagementDialogOpen(false);
  }

  const { t } = useTranslation();

  const [consumerChoice, setConsumerChoice] = useState<number>(1);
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
              <div className="flex flex-row gap-x-2">
                <Card
                  className={`mx-auto max-w-xs m-0 p-3 cursor-pointer ${
                    consumerChoice === 1
                      ? 'border-blue-600'
                      : 'border-transparent'
                  } border-[.2rem]`}
                  onClick={() => setConsumerChoice(1)}
                >
                  <div className="border-dashed h-full w-full border-[#575757] border-[.3px] rounded px-3 py-5">
                    <div className="flex flex-row items-center text-lg gap-x-3">
                      <HiSquare3Stack3D size={50} />
                      <p>{t('accessManagement.dataProduct')}</p>
                    </div>
                    <p className="text-[.7rem] text-[#575757] italic">
                      {t('accessManagement.dataProductDesc')}
                    </p>
                  </div>
                </Card>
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
            {consumerChoice === 1 ? (
              <div className="space-y-1">
                <div className="flex flex-row justify-between">
                  <p className="text-[#575757] text-sm">
                    {t('accessManagement.consumerDataProduct')}
                  </p>
                  <p className="text-[#575757] text-sm">
                    {t('accessManagement.required')}
                  </p>
                </div>
                <div>
                  <Select
                    defaultValue="0"
                    placeholder={t(
                      'accessManagement.consumerDataProductPlaceholder'
                    )}
                  >
                    <SelectItem value="1">
                      Products Latest (Team Products)
                    </SelectItem>
                    <SelectItem value="2">
                      One Health Analytics (Team Marketing)
                    </SelectItem>
                    <SelectItem value="3">Orders (Team Checkout)</SelectItem>
                  </Select>
                </div>
              </div>
            ) : consumerChoice === 2 ? (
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
                    defaultValue="0"
                    placeholder={t('accessManagement.teamPlaceholder')}
                  >
                    <SelectItem value="1">Team Products</SelectItem>
                    <SelectItem value="2">Team Marketing</SelectItem>
                    <SelectItem value="3">Team Checkout</SelectItem>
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
                  {t('accessManagement.purpose')}
                </p>
                <p className="text-[#575757] text-sm">
                  {t('accessManagement.required')}
                </p>
              </div>
              <div>
                <Textarea
                  id="description"
                  placeholder={t('accessManagement.purposePlaceholder')}
                  rows={3}
                  required
                />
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
              onClick={closeModalSuccess}
            >
              {t('accessManagement.applyButton')}
            </Button>
            <Button
              variant="secondary"
              className="hover:bg-gray-200"
              onClick={closeModal}
            >
              {t('accessManagement.cancel')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
