import json
import asyncio
from utils.docker_container_manager import stop_docker_container
from channels.generic.websocket import AsyncWebsocketConsumer
from hop.views import trigger_start_hop_next_user, waiting_queue, user_instances

class HopConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user_id = self.scope['url_route']['kwargs']['user_id']
        self.room_name = f'user_{self.user_id}'
        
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
            await self.cleanup_user_instance()
        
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

        handlers = {
            'HOP_USER_LEFT': self.handle_user_left,
            'HOP_JOIN_QUEUE': self.handle_join_queue,
        }

        handler = handlers.get(message_type)
        if handler:
            await handler(payload)

    async def handle_user_left(self, payload):
        await self.cleanup_user_instance()
        
    async def handle_join_queue(self, payload):
        if self.user_id not in waiting_queue:
            waiting_queue.append(self.user_id)

    async def cleanup_user_instance(self):
        if self.user_id in user_instances:
            container_identifier = user_instances[self.user_id]
            del user_instances[self.user_id]
            stop_docker_container(user_instances, container_identifier)
            
            print(f"User removed from user instances: {self.user_id}")
            
            # Notify next user in queue
            next_user_id, assigned_hop_id = trigger_start_hop_next_user()
            if next_user_id:
                await self.channel_layer.group_send(
                    f'user_{next_user_id}',
                    {
                        'type': 'hop_message',
                        'message': {
                            'type': 'HOP_INSTANCE_AVAILABLE',
                            'payload': {'instance': assigned_hop_id}
                        }
                    }
                )

    async def hop_message(self, event):
        await self.send(text_data=json.dumps(event['message']))

    async def broadcast_message(self, event):
        await self.send(text_data=json.dumps(event['message']))

