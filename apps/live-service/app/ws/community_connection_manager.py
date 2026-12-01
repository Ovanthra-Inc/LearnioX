import asyncio
import json
import logging
import random
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import WebSocket
from redis.asyncio import Redis, ConnectionPool
from app.core.config import settings

logger = logging.getLogger("live-service.community-ws")


class CommunityConnectionManager:
    """
    Horizontally scalable WebSocket Connection Hub for Community Channels.
    Maintains local WebSocket connections per community channel and fans out
    messages, typing indicators, and reactions using Redis Pub/Sub.
    """

    def __init__(self):
        # channel_id -> dict of connection_id -> (WebSocket, user_info dict)
        self.active_channels: Dict[str, Dict[str, tuple[WebSocket, Dict[str, Any]]]] = {}
        # connection_id -> { "channel_id": str, "last_seen": float }
        self.connection_meta: Dict[str, Dict[str, Any]] = {}
        # channel_id -> background redis subscription task
        self.pubsub_tasks: Dict[str, asyncio.Task] = {}
        self.redis_pool: Optional[ConnectionPool] = None

    def initialize_redis(self, pool: ConnectionPool):
        self.redis_pool = pool

    def get_redis(self) -> Optional[Redis]:
        if self.redis_pool:
            return Redis(connection_pool=self.redis_pool)
        return None

    def update_activity(self, connection_id: str):
        if connection_id in self.connection_meta:
            self.connection_meta[connection_id]["last_seen"] = asyncio.get_event_loop().time()

    async def connect(
        self,
        channel_id: str,
        connection_id: str,
        websocket: WebSocket,
        user_info: Dict[str, Any],
    ):
        await websocket.accept()

        from app.core.metrics import LIVE_ACTIVE_WEBSOCKETS
        LIVE_ACTIVE_WEBSOCKETS.inc()

        if channel_id not in self.active_channels:
            self.active_channels[channel_id] = {}
            if self.redis_pool:
                ready_event = asyncio.Event()
                self.pubsub_tasks[channel_id] = asyncio.create_task(
                    self._redis_channel_subscriber(channel_id, ready_event)
                )
                try:
                    await asyncio.wait_for(ready_event.wait(), timeout=2.0)
                except asyncio.TimeoutError:
                    logger.warning(f"Redis subscription wait timed out for community channel {channel_id}")

        self.active_channels[channel_id][connection_id] = (websocket, user_info)
        self.connection_meta[connection_id] = {
            "channel_id": channel_id,
            "last_seen": asyncio.get_event_loop().time(),
        }

        logger.info(
            f"Community WS connected: conn={connection_id} user={user_info.get('display_name')} "
            f"role={user_info.get('role')} channel={channel_id} (Active: {len(self.active_channels[channel_id])})"
        )

        # Send connection confirmation to client
        await websocket.send_text(
            json.dumps({
                "type": "COMMUNITY_CONNECTED",
                "channel_id": channel_id,
                "user_info": user_info,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
        )

    async def disconnect(self, channel_id: str, connection_id: str):
        self.connection_meta.pop(connection_id, None)
        if channel_id in self.active_channels and connection_id in self.active_channels[channel_id]:
            self.active_channels[channel_id].pop(connection_id, None)
            from app.core.metrics import LIVE_ACTIVE_WEBSOCKETS
            LIVE_ACTIVE_WEBSOCKETS.dec()
            logger.info(f"Community WS disconnected: conn={connection_id} channel={channel_id}")

            if not self.active_channels[channel_id]:
                del self.active_channels[channel_id]
                task = self.pubsub_tasks.pop(channel_id, None)
                if task and not task.done():
                    task.cancel()

    async def publish_event(self, channel_id: str, event: Dict[str, Any]):
        """Publish event to Redis for horizontal fanout across all live-service nodes."""
        redis = self.get_redis()
        redis_channel = f"community:{channel_id}:events"
        payload = json.dumps(event)

        if redis:
            try:
                await redis.publish(redis_channel, payload)
            except Exception as e:
                logger.error(f"Redis publish failed, falling back to local broadcast: {e}")
                await self.broadcast_local(channel_id, event)
            finally:
                await redis.aclose()
        else:
            await self.broadcast_local(channel_id, event)

    async def broadcast_local(self, channel_id: str, event: Dict[str, Any]):
        """Broadcast event to all WebSockets in this node's channel room."""
        if channel_id not in self.active_channels:
            return

        payload = json.dumps(event)
        stale_conns: List[str] = []

        for conn_id, (ws, _) in self.active_channels[channel_id].items():
            try:
                await ws.send_text(payload)
            except Exception:
                stale_conns.append(conn_id)

        for conn_id in stale_conns:
            self.active_channels[channel_id].pop(conn_id, None)
            self.connection_meta.pop(conn_id, None)

    async def _redis_channel_subscriber(self, channel_id: str, ready_event: Optional[asyncio.Event] = None):
        """
        Background coroutine listening to Redis community channel events.
        Implements bounded exponential backoff with jitter to recover from Redis disconnections.
        """
        redis_channel = f"community:{channel_id}:events"
        retry_delay = 0.5
        max_delay = 10.0

        while channel_id in self.active_channels and len(self.active_channels[channel_id]) > 0:
            redis = self.get_redis()
            if not redis:
                if ready_event and not ready_event.is_set():
                    ready_event.set()
                await asyncio.sleep(1.0)
                continue

            pubsub = redis.pubsub()
            try:
                await pubsub.subscribe(redis_channel)
                logger.info(f"Subscribed to Redis channel: {redis_channel}")
                if ready_event and not ready_event.is_set():
                    ready_event.set()
                retry_delay = 0.5

                while channel_id in self.active_channels and len(self.active_channels[channel_id]) > 0:
                    message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                    if message and message.get("type") == "message":
                        try:
                            data = json.loads(message["data"])
                            await self.broadcast_local(channel_id, data)
                        except Exception as e:
                            logger.error(f"Error handling Redis community event: {e}")
                    await asyncio.sleep(0.01)
            except asyncio.CancelledError:
                logger.debug(f"Redis community subscriber cancelled for channel: {channel_id}")
                try:
                    await pubsub.unsubscribe(redis_channel)
                    await pubsub.aclose()
                except Exception:
                    pass
                try:
                    await redis.aclose()
                except Exception:
                    pass
                raise
            except Exception as e:
                logger.warning(f"Redis subscriber exception on community channel {channel_id}: {e}. Retrying with backoff...")
                try:
                    await pubsub.unsubscribe(redis_channel)
                    await pubsub.aclose()
                except Exception:
                    pass
                try:
                    await redis.aclose()
                except Exception:
                    pass

                if channel_id not in self.active_channels or len(self.active_channels[channel_id]) == 0:
                    break

                jitter = random.uniform(0.8, 1.2)
                sleep_time = min(retry_delay * jitter, max_delay)
                await asyncio.sleep(sleep_time)
                retry_delay = min(retry_delay * 2, max_delay)
            finally:
                if channel_id not in self.active_channels or len(self.active_channels[channel_id]) == 0:
                    try:
                        await pubsub.unsubscribe(redis_channel)
                        await pubsub.aclose()
                    except Exception:
                        pass
                    try:
                        await redis.aclose()
                    except Exception:
                        pass

    async def shutdown(self):
        """Cancels all active community channel subscription tasks cleanly."""
        tasks = list(self.pubsub_tasks.values())
        for task in tasks:
            if task and not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*[t for t in tasks if t], return_exceptions=True)
        self.pubsub_tasks.clear()


community_ws_manager = CommunityConnectionManager()
