import { createContext, useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../modules/auth/auth';
import { websocketClient } from './WebSocketClient';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { addNotification } from '../redux/notificationSlice';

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

      if (!notification) {
        /* eslint-disable no-console */
        console.error('Invalid notification format:', data);
        return;
      }

      /* eslint-disable no-console */
      console.log('Processing notification:', notification);

      toast.success(notification.message, {
        position: 'top-right',
        autoClose: 5000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
        progress: undefined,
        theme: 'light',
      });

      dispatch(
        addNotification({
          id: notification.id || Date.now().toString(),
          title: notification.title || 'New Notification',
          message: notification.message,
          type: notification.type || 'INFO',
          read: false,
          created_at: notification.created_at || new Date().toISOString(),
        })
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
