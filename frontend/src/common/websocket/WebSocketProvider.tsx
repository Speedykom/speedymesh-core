import { createContext, useContext, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../modules/auth/auth';
import { websocketClient } from './WebSocketClient';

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

  useEffect(() => {
    if (!userId) return;

    const handleOpen = () => setIsConnected(true);
    const handleClose = () => setIsConnected(false);

    websocketClient.connect(userId);
    websocketClient.onOpen(handleOpen);
    websocketClient.onClose(handleClose);

    return () => {
      websocketClient.offOpen(handleOpen);
      websocketClient.offClose(handleClose);
      websocketClient.disconnect();
    };
  }, [userId]);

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
