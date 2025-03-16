import React from 'react';
import {
  useMarkReadMutation,
  useMarkAllReadMutation,
  useClearMutation,
} from '../redux/notificationsApi';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  created_at: string;
}

interface NotificationPopupProps {
  isOpen: boolean;
  notifications: Notification[];
}

const NotificationPopup: React.FC<NotificationPopupProps> = ({
  isOpen,
  notifications,
}) => {
  const [markRead] = useMarkReadMutation();
  const [markAllRead] = useMarkAllReadMutation();
  const [clear] = useClearMutation();

  if (!isOpen) return null;

  const handleMarkAllRead = async () => {
    try {
      await markAllRead({}).unwrap();
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  return (
    <div className="absolute right-0 mt-8 w-80 bg-white rounded-lg shadow-lg z-50">
      <div className="p-4 border-b">
        <div className="items-center">
          <h3 className="text-lg font-semibold">Notifications</h3>
          {notifications.length > 0 && (
            <button
              className="items-end text-sm text-blue-500"
              onClick={handleMarkAllRead}
            >
              Mark all as read
            </button>
          )}
        </div>
      </div>
      <div className="max-h-96 overflow-y-auto">
        {notifications.length === 0 ? (
          <div className="p-4 text-center text-gray-500">No notifications</div>
        ) : (
          notifications.map((notification) => (
            <div
              key={notification.id}
              className={`p-4 flex justify-between border-b hover:bg-gray-50 ${!notification.read ? 'bg-blue-50' : ''}`}
            >
              <div>
                <h4 className="font-semibold overflow-hidden">
                  {notification.title}
                </h4>
                <p className="text-sm text-gray-600 overflow-hidden">
                  {notification.message}
                </p>
                <span className="text-xs text-gray-400">
                  {new Date(notification.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <button
                  className="hover:text-gray-700"
                  onClick={() => markRead(notification.id)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 16 16"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="currentColor"
                    className="bi bi-eye"
                  >
                    <path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z" />
                    <path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0z" />
                  </svg>
                </button>
                <button
                  className="hover:text-gray-700"
                  onClick={() => clear(notification.id)}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 384 512"
                  >
                    <path
                      fill="currentColor"
                      d="M342.6 150.6c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L192 210.7L86.6 105.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L146.7 256L41.4 361.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L192 301.3l105.4 105.3c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3L237.3 256z"
                    />
                  </svg>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default NotificationPopup;
