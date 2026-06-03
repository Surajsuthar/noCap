from fastapi import WebSocket
from pydantic import BaseModel


class RoomSchema(BaseModel):
    user_id: str
    ws: WebSocket
