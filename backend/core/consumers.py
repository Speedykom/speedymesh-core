import asyncio
import json
import logging
from time import time
from uuid import UUID

from asgiref.sync import sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from .handlers.notification_handler import NotificationHandler
from .websocket_auth import (
    TOKEN_PROTOCOL_PREFIX,
    WEBSOCKET_PROTOCOL,
    authenticate_websocket,
    websocket_can_view_product,
)

logger = logging.getLogger(__name__)
# Each product a socket asks for costs one Keycloak permission check, so one socket may ask for only so many.
MAX_DATA_PRODUCT_SUBSCRIPTIONS = 50


class Consumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.room_name = None
        self.data_product_groups = set()
        self.requested_products = set()
        self.expiry_task = None
        self.authenticated = False
        protocols = self.scope.get("subprotocols", [])
        credentials = [
            value[len(TOKEN_PROTOCOL_PREFIX) :] for value in protocols if value.startswith(TOKEN_PROTOCOL_PREFIX)
        ]
        if WEBSOCKET_PROTOCOL not in protocols or len(credentials) != 1 or not credentials[0]:
            await self.close(code=4401)
            return
        self.token = credentials[0]
        claims = await sync_to_async(authenticate_websocket, thread_sensitive=False)(self.token)
        route_user = self.scope["url_route"]["kwargs"]["user_id"]
        if not claims or claims["sub"] != route_user or len(route_user) > 90:
            await self.close(code=4401)
            return
        self.user_id = claims["sub"]
        self.expires_at = claims["exp"]
        self.room_name = f"user_{self.user_id}"
        self.authenticated = True

        # Initialize handlers
        self.notification_handler = NotificationHandler(self)

        # Adding user to personal room
        await self.channel_layer.group_add(self.room_name, self.channel_name)

        # Adding user to broadcast room for general notifications
        await self.channel_layer.group_add("notifications", self.channel_name)

        await self.accept(subprotocol=WEBSOCKET_PROTOCOL)
        self.expiry_task = asyncio.create_task(self._expire())
        logger.info("WebSocket connection established")

    async def disconnect(self, close_code):
        self.authenticated = False
        if self.expiry_task and self.expiry_task is not asyncio.current_task():
            self.expiry_task.cancel()
        await self._leave_groups()

    async def _leave_groups(self) -> None:
        if self.room_name:
            await self.channel_layer.group_discard(self.room_name, self.channel_name)
        await self.channel_layer.group_discard("notifications", self.channel_name)
        for group in tuple(self.data_product_groups):
            await self.channel_layer.group_discard(group, self.channel_name)
        self.data_product_groups.clear()

    async def _expire(self) -> None:
        await asyncio.sleep(max(0, self.expires_at - time()))
        await self._deny(4401)

    async def _deny(self, code: int) -> None:
        self.authenticated = False
        if self.expiry_task and self.expiry_task is not asyncio.current_task():
            self.expiry_task.cancel()
        await self._leave_groups()
        await self.close(code=code)

    async def _is_active(self) -> bool:
        if not self.authenticated:
            return False
        if self.expires_at <= time():
            await self._deny(4401)
            return False
        return True

    async def send(self, text_data: str | None = None, bytes_data: bytes | None = None, close: bool = False) -> None:
        if await self._is_active():
            await super().send(text_data=text_data, bytes_data=bytes_data, close=close)

    async def receive(self, text_data=None, bytes_data=None):
        if not await self._is_active():
            return
        try:
            data = json.loads(text_data) if text_data is not None and len(text_data) <= 16384 else None
        except (ValueError, TypeError):
            data = None
        if (
            not isinstance(data, dict)
            or not isinstance(data.get("type"), str)
            or not isinstance(data.get("payload", {}), dict)
        ):
            await self._deny(4400)
            return
        message_type = data.get("type")
        payload = data.get("payload", {})

        if message_type.startswith("NOTIFICATION_"):
            if message_type == "NOTIFICATION_READ":
                try:
                    payload["notification_id"] = str(UUID(payload.get("notification_id")))
                except (ValueError, TypeError, AttributeError):
                    await self._deny(4400)
                    return
            await self.notification_handler.handle_message(message_type[13:], payload)
        elif message_type == "SUBSCRIBE_DATA_PRODUCT":
            # Frontend requests to join a data-product group
            data_product_id = payload.get("data_product_id")
            try:
                data_product_id = str(UUID(data_product_id))
            except (ValueError, TypeError, AttributeError):
                await self._deny(4400)
                return
            # A product already asked for on this socket is either subscribed or was refused; a new
            # permission only takes effect on the next connection.
            if data_product_id in self.requested_products:
                return
            if len(self.requested_products) >= MAX_DATA_PRODUCT_SUBSCRIPTIONS:
                logger.warning("WebSocket data product subscription limit reached")
                return
            self.requested_products.add(data_product_id)
            if not await sync_to_async(websocket_can_view_product, thread_sensitive=False)(self.token, data_product_id):
                group_name = f"data_product_{data_product_id}"
                await self.channel_layer.group_discard(group_name, self.channel_name)
                self.data_product_groups.discard(group_name)
                return
            if not await self._is_active():
                return
            group_name = f"data_product_{data_product_id}"
            self.data_product_groups.add(group_name)
            await self.channel_layer.group_add(group_name, self.channel_name)
            if not await self._is_active():
                await self.channel_layer.group_discard(group_name, self.channel_name)
                self.data_product_groups.discard(group_name)
                return
            logger.info("WebSocket subscribed to data product group")

    async def hop_message(self, event):
        await self.send(text_data=json.dumps(event["message"]))

    async def broadcast_message(self, event):
        event_message = event["message"]
        event_type = event.get("notification_type", "INFO")

        # Ensure the frontend gets the type of notification
        await self.send(
            text_data=json.dumps({"type": "NOTIFICATION", "message": event_message, "notification_type": event_type})
        )

    async def validation_update(self, event):
        try:
            product_id = str(event["payload"]["data_product_id"])
            if f"data_product_{product_id}" not in self.data_product_groups or not await self._is_active():
                return
            if not await sync_to_async(websocket_can_view_product, thread_sensitive=False)(self.token, product_id):
                group_name = f"data_product_{product_id}"
                await self.channel_layer.group_discard(group_name, self.channel_name)
                self.data_product_groups.discard(group_name)
                return
            message = {
                "type": "VALIDATION_UPDATE",
                "payload": {
                    "data_product_id": event["payload"]["data_product_id"],
                    "validation_id": event["payload"]["validation_id"],
                },
            }
            await self.send(text_data=json.dumps(message))
        except KeyError:
            logger.exception("Invalid validation update event")
