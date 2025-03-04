import { Dialog } from '@headlessui/react';
import { IoClose } from 'react-icons/io5';
import { IoMdCloseCircle } from 'react-icons/io';
import { useTranslation } from 'react-i18next';
import { useDeleteMemberMutation } from '@/modules/admin/admin';
import { Dispatch, SetStateAction } from 'react';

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
  const [deleteMember] = useDeleteMemberMutation();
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
      console.error(error);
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
          className="relative z-50 px-32"
        >
          <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
          <div className="fixed inset-0 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 text-center space-y-4 relative">
              <div className="pb-2">
                <IoClose
                  className="absolute right-2 top-2 cursor-pointer"
                  onClick={() =>
                    setSidebar((prevState: any) => ({
                      ...prevState,
                      deleteMember: false,
                    }))
                  }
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
                  onClick={handleDelete}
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
