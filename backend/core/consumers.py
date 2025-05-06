import json
from channels.generic.websocket import AsyncWebsocketConsumer
from .handlers.hop_handler import HopHandler
from .handlers.notification_handler import NotificationHandler
import logging

class Consumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user_id = self.scope['url_route']['kwargs']['user_id']
        self.room_name = f'user_{self.user_id}'
        self.data_product_groups = set()
        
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
            'notifications',
            self.channel_name
        )
        
        await self.accept()
        print(f"WebSocket connection established for user: {self.user_id}")

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(
            self.room_name,
            self.channel_name
        )
        await self.channel_layer.group_discard(
            'notifications',
            self.channel_name
        )
        for group in self.data_product_groups:
            await self.channel_layer.group_discard(group, self.channel_name)
        
        await self.hop_handler.cleanup_user_instance()

    async def receive(self, text_data):
        data = json.loads(text_data)
        message_type = data.get('type')
        payload = data.get('payload', {})

        if message_type.startswith('HOP_'):
            await self.hop_handler.handle_message(message_type[4:], payload)
        elif message_type.startswith('NOTIFICATION_'):
            await self.notification_handler.handle_message(message_type[13:], payload)
        elif message_type == 'SUBSCRIBE_DATA_PRODUCT':
            # Frontend requests to join a data-product group
            data_product_id = payload.get('data_product_id')
            if data_product_id:
                group_name = f'data_product_{data_product_id}'
                self.data_product_groups.add(group_name)
                await self.channel_layer.group_add(group_name, self.channel_name)
                logging.info(f"User {self.user_id} subscribed to {group_name}")
            else:
                logging.error("Invalid SUBSCRIBE_DATA_PRODUCT payload: No data_product_id found.")

    async def hop_message(self, event):
        await self.send(text_data=json.dumps(event['message']))

    async def broadcast_message(self, event):
        event_message = event['message']
        event_type = event.get('notification_type', 'INFO')

        # Ensure the frontend gets the type of notification
        await self.send(text_data=json.dumps({
            "type": "NOTIFICATION",
            "message": event_message,
            "notification_type": event_type
        }))

    async def validation_update(self, event):
        try:
            message = {
                'type': 'VALIDATION_UPDATE',
                'payload': {
                    'data_product_id': event['payload']['data_product_id'],
                    'validation_id': event['payload']['validation_id'],
                }
            }
            await self.send(text_data=json.dumps(message))
        except KeyError as e:
            logging.error(f"KeyError in validation_update: {e}, event: {event}")