import json
from channels.generic.websocket import AsyncWebsocketConsumer
from .handlers.hop_handler import HopHandler
from .handlers.notification_handler import NotificationHandler
from hop.instances import waiting_queue, user_instances

class Consumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user_id = self.scope['url_route']['kwargs']['user_id']
        self.room_name = f'user_{self.user_id}'
        
        # Initialize handlers
        self.hop_handler = HopHandler(self)
        self.notification_handler = NotificationHandler(self)
        
        # Adding user to personal room
        await self.channel_layer.group_add(
            self.room_name,
            self.channel_name
        )
        
        # Adding user to broadcast room for general notifications
        await self.channel_layer.group_add(
            'hop_broadcast',
            self.channel_name
        )
        
        await self.accept()
        print(f"WebSocket connection established for user: {self.user_id}")

    async def disconnect(self, close_code):
        # Removing user from waiting queue if present
        if self.user_id in waiting_queue:
            waiting_queue.remove(self.user_id)
        
        if self.user_id in user_instances:
            await self.hop_handler.cleanup_user_instance()
        
        await self.channel_layer.group_discard(
            self.room_name,
            self.channel_name
        )
        await self.channel_layer.group_discard(
            'hop_broadcast',
            self.channel_name
        )

    async def receive(self, text_data):
        data = json.loads(text_data)
        message_type = data.get('type')
        payload = data.get('payload', {})

        if message_type.startswith('HOP_'):
            await self.hop_handler.handle_message(message_type[4:], payload)
        elif message_type.startswith('NOTIFICATION_'):
            await self.notification_handler.handle_message(message_type[13:], payload)

    async def hop_message(self, event):
        await self.send(text_data=json.dumps(event['message']))

    async def broadcast_message(self, event):
        await self.send(text_data=json.dumps(event['message']))

