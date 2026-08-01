import { Dialog } from '@headlessui/react';
import { X, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDeleteMemberMutation } from '@/modules/admin/admin';
import type { Dispatch, SetStateAction } from 'react';
import { logger } from '@/common/utils/logger';

interface DeleteUserProps {
  isOpen: boolean;
  userId: string;
  teamId: string;
  setSidebar: Dispatch<
    SetStateAction<{
      addMember: boolean;
      deleteMember: boolean;
      editTeamMember: boolean;
    }>
  >;
}

export default function DeleteUserDialog({
  isOpen,
  setSidebar,
  userId,
  teamId,
}: DeleteUserProps) {
  const { t } = useTranslation();
  const [deleteMember, { isLoading }] = useDeleteMemberMutation();

  async function deleteUserAction(userId: string) {
    try {
      await deleteMember({
        id: teamId,
        body: {
          user_id: userId,
        },
      });
    } catch (error) {
      // eslint-disable-next-line no-console
      logger.error(error);
    }
  }

  const handleDelete = () => {
    deleteUserAction(userId);
    setSidebar((prevState: any) => ({
      ...prevState,
      deleteMember: false,
    }));
  };

  return (
    <>
      {isOpen && (
        <Dialog
          open={isOpen}
          onClose={() =>
            setSidebar((prevState: any) => ({
              ...prevState,
              deleteMember: false,
            }))
          }
          className="relative z-[10000]"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            aria-hidden="true"
          />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 text-center space-y-6 relative border border-gray-100">
              <div className="absolute right-4 top-4">
                <button
                  onClick={() =>
                    setSidebar((prevState: any) => ({
                      ...prevState,
                      deleteMember: false,
                    }))
                  }
                  className="p-1 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <X size={20} className="text-gray-500" />
                </button>
              </div>

              <div className="w-16 h-16 mx-auto bg-red-100 rounded-full flex items-center justify-center">
                <AlertTriangle size={32} className="text-red-600" />
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-bold text-gray-900">
                  {t('adminModalsSidebars.confirmDel')}
                </h3>
                <p className="text-gray-600">
                  {t('adminModalsSidebars.textDel')}
                </p>
              </div>

              <div className="flex justify-center gap-3 pt-4">
                <button
                  onClick={() =>
                    setSidebar((prevState: any) => ({
                      ...prevState,
                      deleteMember: false,
                    }))
                  }
                  className="px-6 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  {t('adminModalsSidebars.cancelBtn')}
                </button>
                <button
                  onClick={handleDelete}
                  disabled={isLoading}
                  className="px-6 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  {isLoading ? 'Deleting...' : t('adminModalsSidebars.btnDel')}
                </button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
