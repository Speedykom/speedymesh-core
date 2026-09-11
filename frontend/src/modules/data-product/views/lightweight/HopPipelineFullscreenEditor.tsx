import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { X, Save, ArrowLeft } from 'lucide-react';
import Button from '@/common/components/ui/Button';

interface HopPipelineFullscreenEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: () => void;
  pipelineName: string;
}

const HopPipelineFullscreenEditor: React.FC<
  HopPipelineFullscreenEditorProps
> = ({ isOpen, onClose, onSave, pipelineName }) => {
  const { t } = useTranslation();
  const [hasChanges, setHasChanges] = useState<boolean>(false);
  const [showExitWarning, setShowExitWarning] = useState<boolean>(false);

  // Reset state when editor opens
  useEffect(() => {
    if (isOpen) {
      setHasChanges(false);
      setShowExitWarning(false);
    }
  }, [isOpen]);

  // Simulate changes in the editor
  const handleEditorChange = () => {
    setHasChanges(true);
  };

  // Handle save action
  const handleSave = () => {
    onSave();
    setHasChanges(false);
  };

  // Handle close attempt
  const handleCloseAttempt = () => {
    if (hasChanges) {
      setShowExitWarning(true);
    } else {
      onClose();
    }
  };

  // Handle forced close (discard changes)
  const handleForceClose = () => {
    setShowExitWarning(false);
    onClose();
  };

  // Handle cancel exit
  const handleCancelExit = () => {
    setShowExitWarning(false);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[502] bg-white overflow-hidden flex flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* Header */}
          <div className="bg-primary text-white px-6 py-4 flex items-center justify-between shadow-md">
            <div className="flex items-center">
              <Button
                variant="ghost-round"
                icon={ArrowLeft}
                aria-label={t('buttons.close')}
                onClick={handleCloseAttempt}
                className="mr-4 text-white hover:bg-white/15 hover:text-white"
              />
              <h2 className="text-xl font-semibold">
                {t(
                  'dataProduct.lightweightWizard.pipelineEditor.title',
                  'Apache Hop Pipeline Editor'
                )}
                {pipelineName && ` - ${pipelineName}`}
              </h2>
            </div>
            <div className="flex items-center space-x-3">
              <Button
                variant="neutral"
                icon={Save}
                onClick={handleSave}
                disabled={!hasChanges}
              >
                {t('dataProduct.lightweightWizard.pipelineEditor.save', 'Save')}
              </Button>
              <Button
                variant="ghost-round"
                icon={X}
                aria-label={t('buttons.close')}
                onClick={handleCloseAttempt}
                className="text-white hover:bg-white/15 hover:text-white"
              />
            </div>
          </div>

          {/* Main editor area */}
          <div className="flex-grow relative">
            {/* Placeholder for Apache Hop editor interface */}
            <div
              className="absolute inset-0 bg-gray-100 p-4 flex flex-col"
              onClick={handleEditorChange}
            >
              {/* Toolbar */}
              <div className="bg-white border border-gray-300 p-2 mb-4 flex items-center space-x-2 rounded shadow-sm">
                {/* Simulated toolbar buttons */}
                {['Input', 'Output', 'Transform', 'Flow'].map((tool) => (
                  <button
                    key={tool}
                    className="px-3 py-1 bg-gray-200 hover:bg-gray-300 rounded text-sm"
                  >
                    {tool}
                  </button>
                ))}
              </div>

              {/* Canvas area */}
              <div className="flex-grow bg-white border border-gray-300 rounded shadow-sm flex items-center justify-center">
                <div className="text-center">
                  <p className="text-gray-500 mb-4">
                    {t(
                      'dataProduct.lightweightWizard.pipelineEditor.placeholder',
                      'This is a placeholder for the Apache Hop editor interface.'
                    )}
                  </p>
                  <p className="text-gray-500">
                    {t(
                      'dataProduct.lightweightWizard.pipelineEditor.instruction',
                      'Click anywhere in this area to simulate making changes to the pipeline.'
                    )}
                  </p>
                  {hasChanges && (
                    <p className="text-blue-500 mt-4 font-medium">
                      {t(
                        'dataProduct.lightweightWizard.pipelineEditor.unsavedChanges',
                        'You have unsaved changes'
                      )}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Exit warning modal */}
          <AnimatePresence>
            {showExitWarning && (
              <motion.div
                className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[502]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.div
                  className="bg-white rounded-lg shadow-xl p-6 max-w-md mx-4"
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                >
                  <h3 className="text-lg font-semibold mb-2">
                    {t(
                      'dataProduct.lightweightWizard.pipelineEditor.unsavedWarningTitle',
                      'Unsaved Changes'
                    )}
                  </h3>
                  <p className="text-gray-600 mb-4">
                    {t(
                      'dataProduct.lightweightWizard.pipelineEditor.unsavedWarningMessage',
                      'You have unsaved changes in your pipeline. Do you want to save before exiting?'
                    )}
                  </p>
                  <div className="flex justify-end space-x-3">
                    <Button variant="outline-danger" onClick={handleForceClose}>
                      {t(
                        'dataProduct.lightweightWizard.pipelineEditor.discardChanges',
                        'Discard Changes'
                      )}
                    </Button>
                    <Button variant="primary" onClick={handleSave}>
                      {t(
                        'dataProduct.lightweightWizard.pipelineEditor.save',
                        'Save'
                      )}
                    </Button>
                    <Button variant="neutral" onClick={handleCancelExit}>
                      {t(
                        'dataProduct.lightweightWizard.pipelineEditor.continueEditing',
                        'Continue Editing'
                      )}
                    </Button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default HopPipelineFullscreenEditor;
