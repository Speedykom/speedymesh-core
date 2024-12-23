import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, TextInput, Button } from '@tremor/react';

interface TagDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (newTagName: string) => Promise<void>;
}

const TagDialog: React.FC<TagDialogProps> = ({ isOpen, onClose, onCreate }) => {
  const [tagName, setTagName] = useState('');
  const { t } = useTranslation();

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
        <h2 className="text-xl font-semibold mb-4">
          {t('tagDialog.createNewTag')}
        </h2>
        <TextInput
          value={tagName}
          placeholder={t('tagDialog.enterTagName')}
          onChange={(e) => setTagName(e.target.value)}
        />
        <div className="flex justify-end mt-4 space-x-2">
          <Button variant="secondary" onClick={handleCancel}>
            {t('tagDialog.cancel')}
          </Button>
          <Button onClick={handleSave}>{t('tagDialog.save')}</Button>
        </div>
      </Card>
    </div>
  );
};

export default TagDialog;
