import React, { useState } from 'react';
import { Card, TextInput, Button } from '@tremor/react';

interface TagDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (newTagName: string) => Promise<void>;
}

const TagDialog: React.FC<TagDialogProps> = ({ isOpen, onClose, onCreate }) => {
  const [tagName, setTagName] = useState('');

  if (!isOpen) {
    return null;
  }

  const handleSave = async () => {
    const trimmedTagName = tagName.trim();
    if (trimmedTagName.length === 0) {
      // Handle empty tag name if needed
      return;
    }
    await onCreate(trimmedTagName);
    setTagName('');
    onClose();
  };

  const handleCancel = () => {
    setTagName('');
    onClose();
  };

  return (
    // This is the overlay
    <div className="fixed inset-0 flex items-center justify-center z-50 bg-black bg-opacity-50">
      {/* Card acts as the modal window */}
      <Card className="p-4 w-full max-w-sm mx-auto bg-white rounded-md shadow-lg">
        <h2 className="text-xl font-semibold mb-4">Create New Tag</h2>
        <TextInput
          value={tagName}
          placeholder="Enter a tag name"
          onChange={(e) => setTagName(e.target.value)}
        />
        <div className="flex justify-end mt-4 space-x-2">
          <Button variant="secondary" onClick={handleCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </div>
      </Card>
    </div>
  );
};

export default TagDialog;
