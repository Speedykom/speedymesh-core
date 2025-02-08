import { Dialog } from '@headlessui/react';
import { IoClose } from 'react-icons/io5';
import { IoMdCloseCircle } from 'react-icons/io';
import { useTranslation } from 'react-i18next';
import {
  useDeleteOrganizationMutation,
  useDeleteTeamMutation,
} from '@/modules/admin/admin';

export default function DeleteTeamModal({
  isOpen,
  setIsOpen,
  teamId,
  orgId,
}: {
  isOpen: boolean;
  teamId: string | null;
  orgId: string | null;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const [deleteOrganization, { isLoading }] = useDeleteOrganizationMutation();
  const [deleteTeam] = useDeleteTeamMutation();

  async function deleteOrgAction(id: string | null) {
    try {
      if (id !== null) {
        await deleteOrganization({ id }).unwrap();
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
    }
  }

  async function deleteTeamAction(id: string | null) {
    try {
      if (id !== null) {
        await deleteTeam({ id });
      }
    } catch (error) {
      // eslint-disable-next-line prettier/prettier, no-console
      console.log(error);
    }
  }
  const { t } = useTranslation();
  return (
    <>
      {isOpen && (
        <Dialog
          open={isOpen}
          onClose={() => setIsOpen(false)}
          className="relative z-50 px-32"
        >
          <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 text-center space-y-4 relative">
              <div className="pb-2">
                <IoClose
                  className="absolute right-2 top-2 cursor-pointer"
                  onClick={() => setIsOpen(false)}
                  size={25}
                />
              </div>
              <IoMdCloseCircle size={60} color="red" className="mx-auto" />
              <p className="font-semibold text-lg">
                {t('adminModalsSidebars.confirmDel')}
              </p>
              <p className="text-accent">{t('adminModalsSidebars.textDel')}</p>
              <div className="flex justify-center gap-4">
                <button
                  onClick={() => {
                    deleteOrgAction(orgId);
                    deleteTeamAction(teamId);
                    setIsOpen(false);
                  }}
                  disabled={isLoading}
                  className="px-6 py-2 text-sm text-white bg-primary rounded-md"
                >
                  {t('adminModalsSidebars.btnDel')}
                </button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
