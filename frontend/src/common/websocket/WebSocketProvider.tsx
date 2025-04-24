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
  subscribeToDataProduct: (dataProductId: string) => void;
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
  const [subscribedDataProducts, setSubscribedDataProducts] = useState<
    Set<string>
  >(new Set());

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

    const handleValidationUpdate = (data: any) => {
      if (
        data.type === 'VALIDATION_UPDATE' &&
        subscribedDataProducts.has(data.data_product_id)
      ) {
        dispatch(
          dataProductApi.util.invalidateTags([
            { type: 'ValidationResult', id: data.data_product_id },
          ])
        );
      }
    };

    websocketClient.connect(userId);
    websocketClient.onOpen(handleOpen);
    websocketClient.onClose(handleClose);
    websocketClient.subscribe('NOTIFICATION', handleNotification);
    websocketClient.subscribe('VALIDATION_UPDATE', handleValidationUpdate);

    return () => {
      websocketClient.offOpen(handleOpen);
      websocketClient.offClose(handleClose);
      websocketClient.unsubscribe('NOTIFICATION', handleNotification);
      websocketClient.unsubscribe('VALIDATION_UPDATE', handleValidationUpdate);
      websocketClient.disconnect();
    };
  }, [userId, dispatch, subscribedDataProducts]);

  const subscribeToDataProduct = (dataProductId: string) => {
    if (!subscribedDataProducts.has(dataProductId)) {
      websocketClient.send({
        type: 'SUBSCRIBE_DATA_PRODUCT',
        payload: { data_product_id: dataProductId },
      });
      setSubscribedDataProducts((prev) => new Set(prev).add(dataProductId));
    }
  };

  return (
    <WebSocketContext.Provider value={{ isConnected, subscribeToDataProduct }}>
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
