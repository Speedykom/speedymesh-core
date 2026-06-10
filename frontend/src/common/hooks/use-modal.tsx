import { Dialog, Transition } from '@headlessui/react';
import { IoMdClose } from 'react-icons/io';
import type React from 'react';
import {
  createContext,
  type FC,
  Fragment,
  type ReactNode,
  type Reducer,
  useContext,
  useReducer,
} from 'react';

type ModalState = {
  title: string | null;
  Component: React.FC<any> | null;
  props?: any;
};

interface ModalContext {
  showModal: (modal: ModalState) => void;
  hideModal: () => void;
  isVisible: boolean;
}

const ModalContext = createContext<ModalContext>({
  showModal: () => undefined,
  hideModal: () => undefined,
  isVisible: false,
});

const { Provider, Consumer: ModalConsumer } = ModalContext;

type ModalAction = ({ type: 'openModal' } & ModalState) | { type: 'hideModal' };

const reducer: Reducer<ModalState, ModalAction> = (
  state: ModalState,
  action
) => {
  switch (action.type) {
    case 'openModal': {
      const { title, Component, props } = action;
      return { ...state, title, Component, props };
    }
    case 'hideModal':
      return { ...state, title: null, Component: null, props: {} };
    default:
      throw new Error('Unspecified reducer action');
  }
};

const ModalProvider: FC<{
  children: ReactNode;
  defaultWidth?: string;
  defaultHeight?: string;
}> = ({ children, defaultWidth = 'w-2/4', defaultHeight = 'h-[570px]' }) => {
  const initialState = {
    title: null,
    Component: null,
    props: {},
  };

  const [state, dispatch] = useReducer(reducer, initialState);
  const { title, Component, props } = state;
  const isVisible = !!Component;
  const modalWidth = props?.width || defaultWidth;
  const modalHeight = props?.height || defaultHeight;

  const showModal = (modal: ModalState) => {
    dispatch({ type: 'openModal', ...modal });
  };

  const hideModal = () => {
    dispatch({ type: 'hideModal' });
    props?.onClose && props?.onClose();
  };

  return (
    <Provider value={{ ...state, showModal, hideModal, isVisible }}>
      {children}
      <Transition appear show={isVisible} as={Fragment}>
        <Dialog
          as="div"
          className="relative z-[10000]"
          open={isVisible}
          onClose={hideModal}
        >
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div
              className="fixed inset-0 bg-black/30 backdrop-blur-[0.5px]"
              aria-hidden="true"
            />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex items-center justify-center p-4">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-200"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-150"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel
                  className={`relative p-5 mx-auto ${modalWidth} rounded-lg bg-white shadow-xl transition-all`}
                >
                  <div className="absolute top-0 right-0 cursor-pointer">
                    <IoMdClose
                      size={23}
                      onClick={hideModal}
                      className="m-2 text-gray-500"
                      data-testid="hideModal-button"
                    />
                  </div>
                  {title && (
                    <Dialog.Title className="text-xl font-semibold text-gray-900 title-font mb-3">
                      {title}
                    </Dialog.Title>
                  )}
                  {Component && (
                    <div
                      className={`w-full ${modalHeight} overflow-y-hidden scroll-smooth p-0 m-0`}
                    >
                      <Component {...props} />
                    </div>
                  )}
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>
    </Provider>
  );
};

const useModal = () => useContext(ModalContext);

export { ModalConsumer, ModalProvider, useModal };
