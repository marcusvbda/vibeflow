from fastapi import APIRouter, Response

from ..services import memory
from ..services.memory import MemoryInput, MemoryItem

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("")
def list_all() -> list[MemoryItem]:
    return memory.list_memory()


@router.post("")
def create(data: MemoryInput) -> MemoryItem:
    return memory.create_item(data)


@router.put("/{item_id}")
def update(item_id: str, data: MemoryInput) -> MemoryItem:
    return memory.update_item(item_id, data)


@router.delete("/{item_id}", status_code=204)
def delete(item_id: str) -> Response:
    memory.delete_item(item_id)
    return Response(status_code=204)
