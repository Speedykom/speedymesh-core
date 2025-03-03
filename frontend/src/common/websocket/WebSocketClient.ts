import getConfig from 'next/config';

export type WebSocketEventType =
  | 'HOP_INSTANCE_AVAILABLE'
  | 'HOP_USER_LEFT'
  | 'HOP_JOIN_QUEUE'
  | 'HOP_QUEUE_POSITION'
  | 'HOP_ERROR'
  | 'NOTIFICATION';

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

class WebSocketClient {
  private socket: WebSocket | null = null;
  private eventHandlers: Map<WebSocketEventType, Set<Function>> = new Map();
  private connectionHandlers: { open: Set<Function>; close: Set<Function> } = {
    open: new Set(),
    close: new Set(),
  };
  private baseUrl: string;
  private userId: string | null = null;
  private messageHandlers: { [key: string]: ((data: any) => void)[] } = {};

  constructor() {
    const { publicRuntimeConfig } = getConfig();
    this.baseUrl = publicRuntimeConfig.NEXT_PUBLIC_BASE_URL || '';

    if (!this.baseUrl) {
      // console.error('WebSocket base URL is not set. Cannot connect.');
    }
  }

  connect(userId: string) {
    if (!this.baseUrl || this.socket) return;

    this.userId = userId;
    const wsUrl = `${this.baseUrl}/ws/${userId}/`;
    this.socket = new WebSocket(wsUrl);

    this.socket.onopen = () => {
      this.connectionHandlers.open.forEach((handler) => handler());
    };

    this.socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        const handlers = this.messageHandlers[data.type];
        if (handlers) {
          handlers.forEach((handler) => handler(data));
        }
      } catch (error) {
        /* eslint-disable no-console */
        console.error('Error parsing WebSocket message:', error);
      }

      const message: WebSocketMessage = JSON.parse(event.data);
      const handlers = this.eventHandlers.get(message.type);
      handlers?.forEach((handler) => handler(message.payload));
    };

    this.socket.onclose = () => {
      this.connectionHandlers.close.forEach((handler) => handler());
      this.socket = null;
      if (this.userId) {
        setTimeout(() => this.connect(this.userId!), 5000);
      }
    };
  }

  subscribe(type: string, handler: (data: any) => void) {
    if (!this.messageHandlers[type]) {
      this.messageHandlers[type] = [];
    }
    this.messageHandlers[type].push(handler);
  }

  unsubscribe(event: WebSocketEventType, handler: Function) {
    this.eventHandlers.get(event)?.delete(handler);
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

  send(message: WebSocketMessage) {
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
  }
}

export const websocketClient = new WebSocketClient();
