class BaseHandler:
    def __init__(self, consumer):
        self.consumer = consumer
        self.user_id = consumer.user_id
        self.channel_layer = consumer.channel_layer

    async def handle_message(self, message_type, payload):
        handler = getattr(self, f"handle_{message_type.lower()}", None)
        if handler:
            await handler(payload)
