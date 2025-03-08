import React from 'react';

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
    onClose?: () => void;
}

const NotificationPopup: React.FC<NotificationPopupProps> = ({
    isOpen,
    notifications,
    onClose,
}) => {
    if (!isOpen) return null;

    return (
        <div className="absolute right-0 mt-8 w-80 bg-white rounded-lg shadow-lg z-50">
            <div className="p-4 border-b">
                <div className="flex justify-between items-center">
                    <h3 className="text-lg font-semibold">Notifications</h3>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        ✕
                    </button>
                </div>
            </div>
            <div className="max-h-96 overflow-y-auto">
                {notifications.length === 0 ? (
                    <div className="p-4 text-center text-gray-500">No notifications</div>
                ) : (
                    notifications.map((notification) => (
                        <div
                            key={notification.id}
                            className={`p-4 border-b hover:bg-gray-50 ${!notification.read ? 'bg-blue-50' : ''}`}
                        >
                            <h4 className="font-semibold">{notification.title}</h4>
                            <p className="text-sm text-gray-600">{notification.message}</p>
                            <span className="text-xs text-gray-400">
                                {new Date(notification.created_at).toLocaleDateString()}
                            </span>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default NotificationPopup;
