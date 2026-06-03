from fastapi import WebSocket

from core.ws.schema import RoomSchema


class SocketManager(WebSocket, RoomSchema):

    pass

class RoomSession:
    def __init__(self) -> None:
        self.room : dict = {}

    pass
