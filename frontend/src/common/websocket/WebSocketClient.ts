import { getPublicEnv } from '@/common/config/public-env';
import { getFreshAccessToken } from '@/common/redux/api';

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
  // The backend checks at most this many products per connection (MAX_DATA_PRODUCT_SUBSCRIPTIONS).
  private readonly maxDataProductSubscriptions = 50;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

  constructor() {
    this.baseUrl = getPublicEnv('NEXT_PUBLIC_BASE_URL') || '';

    if (!this.baseUrl) {
    }
  }

  async connect(userId: string) {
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
    const generation = this.generation;
    const wsUrl = `${this.baseUrl}/ws/${userId}/`;
    this.isConnecting = true;
    try {
      const token = await getFreshAccessToken();
      if (generation !== this.generation || this.userId !== userId) return;
      if (!token) {
        this.isConnecting = false;
        this.scheduleReconnect(userId);
        return;
      }
      this.socket = new WebSocket(wsUrl, ['speedymesh.v1', `bearer.${token}`]);
    } catch (error) {
      if (generation !== this.generation || this.userId !== userId) return;
      this.isConnecting = false;
      this.scheduleReconnect(userId);
      return;
    }

    const socket = this.socket;
    this.socket.onopen = () => {
      if (this.socket !== socket) return;
      this.isConnecting = false;
      this.reconnectAttempts = 0;
      this.connectionHandlers.open.forEach((handler) => handler());
      // A copy: subscribing moves the product to the end of the set.
      Array.from(this.dataProductSubscriptions).forEach((dataProductId) => {
        this.subscribeToDataProduct(dataProductId);
      });
    };

    this.socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      try {
        const data: WebSocketMessages = JSON.parse(event.data);
        const handlers = this.messageHandlers[data.type] || [];
        handlers.forEach((handler) => handler(data));
        const eventHandlers = this.eventHandlers.get(data.type) || new Set();
        eventHandlers.forEach((handler) => handler(data.payload));
      } catch (error) {}
    };

    this.socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.isConnecting = false;
      this.connectionHandlers.close.forEach((handler) => handler());
      if (event.code !== 4403 && event.code !== 4400) {
        this.scheduleReconnect(userId);
      }
    };
    this.socket.onerror = () => {
      if (this.socket !== socket) return;
      this.isConnecting = false;
    };
  }

  private scheduleReconnect(userId: string) {
    this.reconnectAttempts++;
    if (
      this.userId === userId &&
      this.reconnectAttempts < this.maxReconnectAttempts
    ) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        void this.connect(userId);
      }, this.reconnectTimeout);
    }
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
    // Keep the most recent products, so a reconnect does not fill the backend's limit with old pages.
    this.dataProductSubscriptions.delete(dataProductId);
    this.dataProductSubscriptions.add(dataProductId);
    if (this.dataProductSubscriptions.size > this.maxDataProductSubscriptions) {
      const oldest = this.dataProductSubscriptions.values().next().value;
      if (oldest !== undefined) this.dataProductSubscriptions.delete(oldest);
    }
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
    this.generation++;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.userId && this.socket) {
      this.send({
        type: 'HOP_USER_LEFT',
        payload: { userId: this.userId },
      });
    }
    const socket = this.socket;
    this.socket = null;
    socket?.close();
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
