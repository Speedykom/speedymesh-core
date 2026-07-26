import React, { ReactNode, useRef, useEffect } from 'react';
import ReactDom from 'react-dom';
import { FiX } from 'react-icons/fi';

interface ModalProps {
  children: ReactNode;
  title?: string | React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
  width?: string;
  height?: string;
  footer?: ReactNode;
  customHeader?: ReactNode;
}

const Portal = ({ children }: { children: ReactNode }) => {
  return ReactDom.createPortal(children, document.body);
};

const Modal: React.FC<ModalProps> = ({
  children,
  title,
  isOpen,
  onClose,
  width = '800px',
  height = 'auto',
  footer,
  customHeader,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  // Close modal when clicking outside
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
      onClose();
    }
  };

  // Close modal when pressing Escape key
  useEffect(() => {
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscapeKey);
      document.body.style.overflow = 'hidden'; // Prevent scrolling when modal is open
    }

    return () => {
      document.removeEventListener('keydown', handleEscapeKey);
      document.body.style.overflow = 'auto'; // Restore scrolling when modal is closed
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-[10000] flex items-center justify-center bg-black bg-opacity-50"
        onClick={handleBackdropClick}
      >
        <div
          ref={modalRef}
          className="bg-white rounded-lg shadow-xl overflow-hidden"
          style={{ width, height, maxWidth: '95vw', maxHeight: '95vh' }}
        >
          {/* Header */}
          {customHeader || (
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200">
              <h2 className="text-xl font-semibold">{title}</h2>
              <button
                onClick={onClose}
                className="text-gray-500 hover:text-gray-700 focus:outline-none"
              >
                <FiX size={24} />
              </button>
            </div>
          )}

          {/* Content */}
          <div
            className="p-6 overflow-y-auto"
            style={{ maxHeight: 'calc(95vh - 130px)' }}
          >
            {children}
          </div>

          {/* Footer */}
          {footer && (
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
};

export default Modal;
