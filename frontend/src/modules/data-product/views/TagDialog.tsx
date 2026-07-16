import type React from 'react';
import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Card, TextInput } from '@tremor/react';
import { Tag, X } from 'lucide-react';

interface TagDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (newTagName: string) => Promise<void>;
}

const TagDialog: React.FC<TagDialogProps> = ({ isOpen, onClose, onCreate }) => {
  const [tagName, setTagName] = useState('');
  const { t } = useTranslation();

  const handleSave = async () => {
    const trimmedTagName = tagName.trim();
    if (trimmedTagName.length === 0) {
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

  const overlayVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1 },
  };

  const modalVariants = {
    hidden: { opacity: 0, scale: 0.8, y: 50 },
    visible: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        type: 'spring',
        stiffness: 300,
        damping: 30,
      },
    },
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 flex items-center justify-center z-[10000] bg-black bg-opacity-50"
          variants={overlayVariants}
          initial="hidden"
          animate="visible"
          exit="hidden"
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="hidden"
          >
            <Card className="p-6 w-full max-w-md mx-auto bg-white rounded-xl shadow-2xl border-primary-200">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-primary-100 rounded-lg">
                    <Tag className="w-5 h-5 text-primary-600" />
                  </div>
                  <h2 className="text-xl font-semibold text-gray-900">
                    {t('tagDialog.createNewTag')}
                  </h2>
                </div>
                <motion.button
                  onClick={handleCancel}
                  className="p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>

              <div className="space-y-4">
                <TextInput
                  value={tagName}
                  placeholder={t('tagDialog.enterTagName')}
                  onChange={(e) => setTagName(e.target.value)}
                  className="transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') {
                      handleSave();
                    }
                  }}
                />

                <div className="flex justify-end space-x-3">
                  <motion.button
                    className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium transition-colors duration-200"
                    onClick={handleCancel}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {t('tagDialog.cancel')}
                  </motion.button>
                  <motion.button
                    className="px-4 py-2 bg-primary-600 text-white hover:bg-primary-700 rounded-lg font-medium transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    onClick={handleSave}
                    disabled={!tagName.trim()}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {t('tagDialog.save')}
                  </motion.button>
                </div>
              </div>
            </Card>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default TagDialog;
