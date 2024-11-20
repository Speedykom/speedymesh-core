import { useState } from 'react';

interface TagDialogProps {
  hideModal: () => void;
  onTagCreate: (newTag: string) => void;
}

export const TagDialog = ({ hideModal, onTagCreate }: TagDialogProps) => {
  const [newTagName, setNewTagName] = useState('');

  const handleCreateTag = () => {
    if (newTagName.trim() !== '') {
      onTagCreate(newTagName.trim());
      hideModal();
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
      <div className="bg-white p-6 rounded-lg shadow-lg w-1/3">
        <h2 className="text-xl font-semibold text-gray-800 mb-4">
          Create New Tag
        </h2>

        <input
          type="text"
          className="w-full px-4 py-2 border border-gray-300 rounded-lg mb-4"
          placeholder="Enter new tag name"
          value={newTagName}
          onChange={(e) => setNewTagName(e.target.value)}
        />

        <div className="flex justify-end space-x-4">
          <button
            className="bg-gray-200 text-gray-700 px-4 py-2 rounded-md"
            onClick={hideModal}
          >
            Cancel
          </button>
          <button
            className="bg-blue-500 text-white px-4 py-2 rounded-md"
            onClick={handleCreateTag}
          >
            Create New Tag
          </button>
        </div>
      </div>
    </div>
  );
};
