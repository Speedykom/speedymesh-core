import React, {
  ReactNode,
  useRef,
  useEffect,
  useState,
  useCallback,
} from 'react';
import ReactDom from 'react-dom';
import { X } from 'lucide-react';
import Button from '@/common/components/ui/Button';

interface ModalProps {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  title?: string | React.ReactNode;
  subtitle?: string;
  maxWidth?: string;
  height?: string;
  footer?: ReactNode;
  customHeader?: ReactNode;
}

const Portal = ({ children }: { children: ReactNode }) => {
  return ReactDom.createPortal(children, document.body);
};

const Modal: React.FC<ModalProps> = ({
  children,
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidth = '560px',
  height,
  footer,
  customHeader,
}) => {
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => {
    setVisible(false);
    setTimeout(onClose, 200);
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      document.body.style.overflow = 'hidden';
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    } else {
      setVisible(false);
      document.body.style.overflow = '';
      const timer = setTimeout(() => setMounted(false), 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) handleClose();
    };
    if (isOpen) document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [handleClose, isOpen]);

  if (!mounted) return null;

  return (
    <Portal>
      <div
        className={`fixed inset-0 z-[10000] flex items-center justify-center px-4 py-6 transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        <div
          className="absolute inset-0 bg-black/30 backdrop-blur-sm"
          onClick={handleClose}
        />
        <div
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          className={`relative bg-white rounded-2xl shadow-xl w-full flex flex-col transition-transform duration-200 ${visible ? 'translate-y-0' : 'translate-y-3'}`}
          style={{
            maxWidth,
            maxHeight: 'calc(100vh - 3rem)',
            ...(height ? { height } : {}),
          }}
        >
          {customHeader || (
            <div className="px-6 pt-6 pb-4 border-b border-gray-100 flex-shrink-0 rounded-t-2xl bg-white overflow-hidden">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-[18px] font-semibold text-gray-900 leading-tight">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-[13.5px] text-gray-500 mt-1">
                      {subtitle}
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  aria-label="Close"
                  onClick={handleClose}
                  className="mt-0.5 flex-shrink-0"
                />
              </div>
            </div>
          )}

          <div className="px-6 py-5 overflow-y-auto flex-1 min-h-0">
            {children}
          </div>

          {footer && (
            <div className="px-6 pb-6 pt-4 border-t border-gray-100 flex items-center justify-end gap-3 flex-shrink-0 rounded-b-2xl bg-white overflow-hidden">
              {footer}
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
};

export default Modal;
