import getConfig from 'next/config';

export type WebSocketEventType =
  | 'HOP_INSTANCE_AVAILABLE'
  | 'HOP_USER_LEFT'
  | 'HOP_JOIN_QUEUE'
  | 'HOP_LEAVE_QUEUE'
  | 'HOP_QUEUE_POSITION'
  | 'HOP_ERROR'
  | 'NOTIFICATION';

export type WebSocketDataProductEventType =
  | 'VALIDATION_UPDATE'
  | 'SUBSCRIBE_DATA_PRODUCT';

export interface WebSocketMessage {
  type: WebSocketEventType;
  payload: {
    userId?: string;
    instance?: string;
    position?: number;
    error?: string;
    [key: string]: any; // Allow for additional payload properties
  };
}

// Interface for data product related messages
export interface WebSocketDataProductMessage {
  type: WebSocketDataProductEventType;
  payload: {
    data_product_id: string;
    validation_id?: string; // Optional for SUBSCRIBE_DATA_PRODUCT event
  };
}

export type WebSocketMessages = WebSocketMessage | WebSocketDataProductMessage;
export type WebSocketEventTypes =
  | WebSocketEventType
  | WebSocketDataProductEventType;
class WebSocketClient {
  private socket: WebSocket | null = null;
  private eventHandlers: Map<WebSocketEventTypes, Set<Function>> = new Map();
  private connectionHandlers: { open: Set<Function>; close: Set<Function> } = {
    open: new Set(),
    close: new Set(),
  };
  private baseUrl: string;
  private userId: string | null = null;
  private messageHandlers: { [key: string]: ((data: any) => void)[] } = {};
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;
  private reconnectTimeout: number = 5000;
  private isConnecting: boolean = false;
  private dataProductSubscriptions: Set<string> = new Set();

  constructor() {
    const { publicRuntimeConfig } = getConfig();
    this.baseUrl = publicRuntimeConfig.NEXT_PUBLIC_BASE_URL || '';

    if (!this.baseUrl) {
    }
  }

  connect(userId: string) {
    if (
      !this.baseUrl ||
      this.isConnecting ||
      this.socket?.readyState === WebSocket.OPEN
    )
      return;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    this.userId = userId;
    const wsUrl = `${this.baseUrl}/ws/${userId}/`;
    this.isConnecting = true;
    try {
      this.socket = new WebSocket(wsUrl);
    } catch (error) {
      this.isConnecting = false;
      return;
    }

    this.socket.onopen = () => {
      this.isConnecting = false;
      this.reconnectAttempts = 0;
      this.connectionHandlers.open.forEach((handler) => handler());
      this.dataProductSubscriptions.forEach((dataProductId) => {
        this.subscribeToDataProduct(dataProductId);
      });
    };

    this.socket.onmessage = (event) => {
      try {
        const data: WebSocketMessages = JSON.parse(event.data);
        const handlers = this.messageHandlers[data.type] || [];
        handlers.forEach((handler) => handler(data));
        const eventHandlers = this.eventHandlers.get(data.type) || new Set();
        eventHandlers.forEach((handler) => handler(data.payload));
      } catch (error) {}
    };

    this.socket.onclose = () => {
      this.socket = null;
      this.isConnecting = false;
      this.connectionHandlers.close.forEach((handler) => handler());
      this.reconnectAttempts++;
      if (this.reconnectAttempts < this.maxReconnectAttempts) {
        setTimeout(() => this.connect(userId), this.reconnectTimeout);
      }
    };
    this.socket.onerror = () => {
      this.isConnecting = false;
    };
  }

  subscribe(type: string, handler: (data: any) => void) {
    if (!this.messageHandlers[type]) {
      this.messageHandlers[type] = [];
    }
    this.messageHandlers[type].push(handler);
  }

  unsubscribe(type: string, handler: (data: any) => void) {
    const handlers = this.messageHandlers[type];
    if (handlers) {
      this.messageHandlers[type] = handlers.filter((h) => h !== handler);
      if (this.messageHandlers[type].length === 0) {
        delete this.messageHandlers[type];
      }
    }
  }

  subscribeToDataProduct(dataProductId: string) {
    if (!dataProductId) {
      return;
    }
    if (this.socket?.readyState === WebSocket.OPEN) {
      const message: WebSocketDataProductMessage = {
        type: 'SUBSCRIBE_DATA_PRODUCT',
        payload: {
          data_product_id: dataProductId,
        },
      };
      this.socket.send(JSON.stringify(message));
    } else {
    }
    this.dataProductSubscriptions.add(dataProductId);
  }

  on(eventType: WebSocketEventTypes, handler: (payload: any) => void) {
    const handlers = this.eventHandlers.get(eventType) || new Set();
    handlers.add(handler);
    this.eventHandlers.set(eventType, handlers);
  }

  off(eventType: WebSocketEventTypes, handler: Function) {
    const handlers = this.eventHandlers.get(eventType);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.eventHandlers.delete(eventType);
      } else {
        this.eventHandlers.set(eventType, handlers);
      }
    }
  }

  onOpen(handler: Function) {
    this.connectionHandlers.open.add(handler);
  }

  offOpen(handler: Function) {
    this.connectionHandlers.open.delete(handler);
  }

  onClose(handler: Function) {
    this.connectionHandlers.close.add(handler);
  }

  offClose(handler: Function) {
    this.connectionHandlers.close.delete(handler);
  }

  send(message: WebSocketMessage | WebSocketDataProductMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  disconnect() {
    if (this.userId && this.socket) {
      this.send({
        type: 'HOP_USER_LEFT',
        payload: { userId: this.userId },
      });
    }
    this.socket?.close();
    this.socket = null;
    this.userId = null;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.dataProductSubscriptions.clear();
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}

export const websocketClient = new WebSocketClient();
