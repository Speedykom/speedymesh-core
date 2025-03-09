from .base import BaseHandler
from hop.views import trigger_start_hop_next_user
from hop.instances import waiting_queue, user_instances, container_threads
from utils.docker_container_manager import stop_docker_container

class HopHandler(BaseHandler):
    async def handle_user_left(self, payload):
        await self.cleanup_user_instance()
        
    async def handle_join_queue(self, payload):
        if self.user_id not in waiting_queue:
            waiting_queue.append(self.user_id)

    async def cleanup_user_instance(self):
        if self.user_id in user_instances:
            container_identifier = user_instances[self.user_id]
            del user_instances[self.user_id]
            if self.user_id in container_threads:
                del container_threads[self.user_id]
            stop_docker_container(container_identifier)
            
            print(f"User removed from user instances: {self.user_id}")
            
            next_user_id, assigned_hop_id = trigger_start_hop_next_user()
            if next_user_id:
                await self.channel_layer.group_send(
                    f'user_{next_user_id}',
                    {
                        'type': 'hop_message',
                        'message': {
                            'type': 'HOP_INSTANCE_AVAILABLE',
                        }
                    }
                )
