"""The images pasted in the markdown editors: sent as the bytes of the file, and read back to be
shown (the screens send the token, so an <img> cannot load them directly)."""

from pathlib import Path

from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse

from ..services import flows, media, memory, projects

router = APIRouter(tags=["media"])


async def _save(folder: Path, name: str, request: Request) -> Response:
    media.save(folder, name, await request.body())
    return Response(status_code=204)


def _read(folder: Path, name: str) -> FileResponse:
    file, kind = media.read(folder, name)
    return FileResponse(file, media_type=kind)


@router.put("/projects/{project_id}/flows/{flow_id}/media/{name}", status_code=204)
async def save_flow(project_id: str, flow_id: str, name: str, request: Request) -> Response:
    return await _save(flows.flow_folder(project_id, flow_id), name, request)


@router.get("/projects/{project_id}/flows/{flow_id}/media/{name}")
def read_flow(project_id: str, flow_id: str, name: str) -> FileResponse:
    return _read(flows.flow_folder(project_id, flow_id), name)


@router.put("/projects/{project_id}/context/media/{name}", status_code=204)
async def save_context(project_id: str, name: str, request: Request) -> Response:
    folder = projects.project_context_folder(project_id)
    folder.mkdir(parents=True, exist_ok=True)
    return await _save(folder, name, request)


@router.get("/projects/{project_id}/context/media/{name}")
def read_context(project_id: str, name: str) -> FileResponse:
    return _read(projects.project_context_folder(project_id), name)


@router.put("/memory/media/{name}", status_code=204)
async def save_memory(name: str, request: Request) -> Response:
    folder = memory.memory_folder()
    folder.mkdir(parents=True, exist_ok=True)
    return await _save(folder, name, request)


@router.get("/memory/media/{name}")
def read_memory(name: str) -> FileResponse:
    return _read(memory.memory_folder(), name)
