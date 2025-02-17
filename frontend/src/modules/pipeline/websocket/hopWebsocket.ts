import getConfig from 'next/config';

export type HopEventType =
  | 'HOP_INSTANCE_AVAILABLE'
  | 'HOP_USER_LEFT'
  | 'HOP_JOIN_QUEUE'
  | 'HOP_QUEUE_POSITION'
  | 'HOP_ERROR';

export interface HopWebSocketMessage {
  type: HopEventType;
  payload: {
    userId?: string;
    instance?: string;
    position?: number;
    error?: string;
  };
}

class HopWebSocketClient {
  private socket: WebSocket | null = null;
  private eventHandlers: Map<HopEventType, Set<Function>> = new Map();
  private baseUrl: string;
  private userId: string | null = null;

  constructor() {
    const { publicRuntimeConfig } = getConfig();
    this.baseUrl = publicRuntimeConfig.NEXT_PUBLIC_BASE_URL || '';

    if (!this.baseUrl) {
      /* eslint-disable no-console */
      console.error('WebSocket base URL is not set. Cannot connect.');
    }
  }

  connect(userId: string) {
    if (!this.baseUrl || this.socket) return;

    this.userId = userId;
    const wsUrl = `${this.baseUrl}/ws/${userId}/`;
    this.socket = new WebSocket(wsUrl);

    this.socket.onopen = () => {
      /* eslint-disable no-console */
      // console.log('HOP WebSocket connected');
    };

    this.socket.onmessage = (event) => {
      const message: HopWebSocketMessage = JSON.parse(event.data);
      const handlers = this.eventHandlers.get(message.type);
      handlers?.forEach((handler) => handler(message.payload));
    };

    this.socket.onclose = () => {
      /* eslint-disable no-console */
      // console.log('HOP WebSocket disconnected');
      this.socket = null;
      if (this.userId) {
        setTimeout(() => this.connect(this.userId!), 5000);
      }
    };
  }

  subscribe(event: HopEventType, handler: Function) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, new Set());
    }
    this.eventHandlers.get(event)?.add(handler);
  }

  unsubscribe(event: HopEventType, handler: Function) {
    this.eventHandlers.get(event)?.delete(handler);
  }

  send(message: HopWebSocketMessage) {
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

export const hopWebsocketClient = new HopWebSocketClient();
