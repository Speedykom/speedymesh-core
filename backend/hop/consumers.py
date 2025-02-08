import json
import asyncio
from utils.docker_container_manager import stop_docker_container
from channels.generic.websocket import AsyncWebsocketConsumer
from hop.views import trigger_start_hop_next_user, waiting_queue, user_instances

class HopQueueConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user_id = self.scope['url_route']['kwargs']['user_id']
        self.room_group_name = f'hop_queue_{self.user_id}'
        self.streaming = True

        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )

        await self.accept()
        print(f"WebSocket connection established for user: {self.user_id}")

    async def disconnect(self, close_code):
        await self.remove_user_from_queue(self.user_id)
        print(f"WebSocket connection closed for user: {self.user_id} with close code: {close_code}")

        await self.channel_layer.group_discard(
            self.room_group_name,
            self.channel_name
        )

    async def receive(self, text_data):
        text_data_json = json.loads(text_data)
        message = text_data_json['message']
        print(f"Received message: {message}")

        if message == 'USER_LEFT':
            user_id = text_data_json['userId']
            self.remove_user_from_queue(user_id)

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'hop_message',
                'message': message
            }
        )

    def remove_user_from_queue(self, user_id):
        if user_id in waiting_queue:
            waiting_queue.remove(user_id)
            print(f"User removed from queue: {user_id}")
            print(waiting_queue)

    async def hop_message(self, event):
        message = event['message']
        await self.send(text_data=json.dumps({
            'message': message
        }))

class HopUserInstanceConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.user_id = self.scope['url_route']['kwargs']['user_id']
        self.room_group_name = f'hop_user_instance_{self.user_id}'
        self.streaming = True

        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )

        await self.accept()
        print(f"WebSocket connection established for user: {self.user_id}")

    async def disconnect(self, close_code):
        await self.remove_user_instance(self.user_id)
        print(f"WebSocket connection closed for user: {self.user_id} with close code: {close_code}")

        await self.channel_layer.group_discard(
            self.room_group_name,
            self.channel_name
        )

    async def receive(self, text_data):
        text_data_json = json.loads(text_data)
        message = text_data_json['message']
        print(f"Received message: {message}")

        if message == 'USER_LEFT':
            user_id = text_data_json['userId']
            self.remove_user_instance(user_id)

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'hop_message',
                'message': message
            }
        )

    async def remove_user_instance(self, user_id):
        if user_id in user_instances:
            container_identifier = user_instances[user_id]
            del user_instances[user_id]
            stop_docker_container(user_instances, container_identifier)
            
            print(f"User removed from user instances: {user_id}")
            print(user_instances)

            next_user_id, assigned_hop_id = trigger_start_hop_next_user()

            await self.channel_layer.group_send(
                f'hop_queue_{next_user_id}',
                {
                    'type': 'hop_message',
                    'message': 'AVAILABLE',
                    'instance': assigned_hop_id
                }
            )

    async def hop_message(self, event):
        message = event['message']
        await self.send(text_data=json.dumps({
            'message': message
        }))

