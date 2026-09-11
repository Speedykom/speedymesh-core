import React, { ReactNode, useRef } from 'react';
import ReactDom from 'react-dom';
import { FiX } from 'react-icons/fi';
import Button from '@/common/components/ui/Button';

interface DrawerProps {
  children: ReactNode;
  title: string | React.ReactNode;
  isOpen: boolean;
  onClose: () => void;
  placement?: 'left' | 'right' | 'top' | 'bottom';
  width?: number;
  footer?: ReactNode;
  customHeader?: ReactNode;
}

const Portal = ({ children }: Pick<DrawerProps, 'children'>) => {
  return ReactDom.createPortal(children, document.body);
};

const Drawer: React.FC<DrawerProps> = ({
  children,
  title,
  isOpen,
  onClose,
  placement = 'left',
  footer,
  customHeader,
  width,
}) => {
  const drawerRef = useRef<HTMLDivElement>(null);

  const checkAndCloseDrawer = (e: React.MouseEvent) => {
    if (drawerRef.current?.contains(e.target as Node)) return;
    onClose();
  };

  const wrapperClasses = () => {
    if (isOpen) return 'top-0 bottom-0 left-0 right-0';
    switch (placement) {
      case 'right':
        return 'w-0 top-0 bottom-0 right-0';
      case 'left':
        return 'w-0 top-0 bottom-0 left-0';
      case 'top':
        return 'h-0 left-0 right-0 top-0';
      case 'bottom':
        return 'h-0 left-0 right-0 bottom-0';
    }
  };

  const drawerClasses = () => {
    switch (placement) {
      case 'right':
        return `right-0 h-full ${!isOpen ? 'translate-x-full' : ''}`;
      case 'left':
        return `left-0 h-full ${!isOpen ? '-translate-x-full' : ''}`;
      case 'top':
        return `top-0 w-full ${!isOpen ? '-translate-y-full' : ''}`;
      case 'bottom':
        return `bottom-0 w-full ${!isOpen ? 'translate-y-full' : ''}`;
    }
  };

  return (
    <Portal>
      <div
        className={`fixed z-[1000] mt-16 ${wrapperClasses()}`}
        onClick={checkAndCloseDrawer}
      >
        <div className="absolute w-full h-full bg-black bg-opacity-30" />
        <div
          ref={drawerRef}
          className={`
            absolute flex
            w-[420px]
            flex-col bg-white transition duration-500 overflow-auto
            ${drawerClasses()}
          `}
          style={width ? { width } : undefined}
        >
          {customHeader ? (
            <div className="p-0">{customHeader}</div>
          ) : (
            <div className="flex justify-between items-center p-6">
              <div className="font-semibold text-lg">{title}</div>
              <Button
                variant="ghost"
                size="sm"
                icon={FiX}
                aria-label="Close"
                onClick={onClose}
              />
            </div>
          )}

          <div className="p-6 flex-1 overflow-auto">{children}</div>

          {footer && (
            <footer className="mt-auto border-t py-2 px-6">{footer}</footer>
          )}
        </div>
      </div>
    </Portal>
  );
};

export default Drawer;
