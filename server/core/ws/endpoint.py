from fastapi import APIRouter

from dependencies import CurrentUser

router = APIRouter()

router.websocket("/ws")
async def webscoket_maanger(
    user: CurrentUser
):
    pass
