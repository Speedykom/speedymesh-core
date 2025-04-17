import { createContext, useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../modules/auth/auth';
import { websocketClient } from './WebSocketClient';
import { useDispatch } from 'react-redux';
import { dataProductApi } from '@/modules/data-product/data-product';
import { dataContractApi } from '@/modules/data-contract/data-contract';
import { notificationsApi } from '../redux/notificationsApi';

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
        dispatch(
          dataProductApi.util.invalidateTags([
            { type: 'DataProduct', id: 'LIST' },
          ])
        );
      }
      if (notificationType === 'DataContractChanged') {
        dispatch(dataContractApi.util.invalidateTags(['DataContract']));
      }
      dispatch(
        notificationsApi.util.invalidateTags(['Notifications', 'UnreadCount'])
      );
    };

    websocketClient.connect(userId);
    websocketClient.onOpen(handleOpen);
    websocketClient.onClose(handleClose);
    websocketClient.subscribe('NOTIFICATION', handleNotification);

    return () => {
      websocketClient.offOpen(handleOpen);
      websocketClient.offClose(handleClose);
      websocketClient.unsubscribe('NOTIFICATION', handleNotification);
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
