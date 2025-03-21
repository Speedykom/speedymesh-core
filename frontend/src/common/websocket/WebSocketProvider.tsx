import { createContext, useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../modules/auth/auth';
import { websocketClient } from './WebSocketClient';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useMarkReadMutation } from '../redux/notificationsApi';
import { useRefetchDataProductsMutation } from '../../modules/data-product/data-product';
interface WebSocketContextProps {
  isConnected: boolean;
}

const WebSocketContext = createContext<WebSocketContextProps | undefined>(
  undefined
);

export const WebSocketProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [isConnected, setIsConnected] = useState(false);
  const userId = useSelector(selectCurrentUserId);
  const dispatch = useDispatch();
  const [markRead] = useMarkReadMutation();

  const [refetchDataProducts] = useRefetchDataProductsMutation();

  useEffect(() => {
    if (!userId) return;

    const handleOpen = () => setIsConnected(true);
    const handleClose = () => setIsConnected(false);

    const handleNotification = (data: any) => {
      const notification = data?.message;
      const notificationType = data?.notification_type;

      if (!notification) {
        return;
      }
      if (notificationType === 'DataProductChanged') {
        refetchDataProducts(); // Trigger the refetch
      } else {
        toast.success(notification, {
          position: 'top-right',
          autoClose: 5000,
          hideProgressBar: false,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: true,
          progress: undefined,
          theme: 'light',
          onClose: () => {
            if (data?.id) {
              markRead(data.id);
            }
          },
        });
      }
    };

    websocketClient.connect(userId);
    websocketClient.onOpen(handleOpen);
    websocketClient.onClose(handleClose);
    websocketClient.subscribe('NOTIFICATION', handleNotification);
    websocketClient.subscribe('DATA_PRODUCT_CHANGED', handleNotification);

    return () => {
      websocketClient.offOpen(handleOpen);
      websocketClient.offClose(handleClose);
      websocketClient.unsubscribe('NOTIFICATION', handleNotification);
      websocketClient.unsubscribe('DATA_PRODUCT_CHANGED', handleNotification);
      websocketClient.disconnect();
    };
  }, [userId, dispatch]);

  return (
    <WebSocketContext.Provider value={{ isConnected }}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within WebSocketProvider');
  }
  return context;
};
