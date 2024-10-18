import { Dialog } from '@headlessui/react';
import { IoClose } from 'react-icons/io5';
import { IoMdCloseCircle } from 'react-icons/io';

export default function DeleteTeamModal({
  isOpen,
  setIsOpen,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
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
                  size={25}
                />
              </div>
              <IoMdCloseCircle size={60} color="red" className="mx-auto" />
              <p className="font-semibold text-lg">Confirm Deletion</p>
              <p className="text-accent">
                Are you sure you want to delete this item? This action cannot be
                undone.
              </p>
              <div className="flex justify-center gap-4">
                <button
                  onClick={() => setIsOpen(false)}
                  className="px-6 py-2 text-sm text-white bg-primary rounded-md"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
