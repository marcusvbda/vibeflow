import contextlib
import os
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.routes import (
    actions,
    context,
    flows,
    health,
    media,
    memory,
    projects,
    shells,
    system,
    terminal,
)
from backend.services.actions import ActionNotFound
from backend.services.auth import require_token
from backend.services.context import ContextItemNotFound
from backend.services.flows import FlowNotFound
from backend.services.media import MediaNotFound
from backend.services.memory import MemoryNotFound
from backend.services.projects import ProjectNotFound
from backend.services.settings import InvalidSettings
from backend.services.shells import ShellNotFound, close_all
from backend.services.system import PickerUnavailable, TerminalUnavailable


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    # The terminals that the user opened do not outlive the app.
    close_all()


app = FastAPI(title="VibeFlow", lifespan=lifespan)


@app.exception_handler(ShellNotFound)
def shell_not_found(_: Request, error: ShellNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Terminal not found"})


@app.exception_handler(PickerUnavailable)
def picker_unavailable(_: Request, error: PickerUnavailable) -> JSONResponse:
    return JSONResponse(status_code=501, content={"detail": str(error)})


@app.exception_handler(TerminalUnavailable)
def terminal_unavailable(_: Request, error: TerminalUnavailable) -> JSONResponse:
    return JSONResponse(status_code=501, content={"detail": str(error)})


@app.exception_handler(ProjectNotFound)
def project_not_found(_: Request, error: ProjectNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Project not found"})


@app.exception_handler(FlowNotFound)
def flow_not_found(_: Request, error: FlowNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Flow not found"})


@app.exception_handler(ContextItemNotFound)
def context_item_not_found(_: Request, error: ContextItemNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Item not found"})


@app.exception_handler(ActionNotFound)
def action_not_found(_: Request, error: ActionNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Action not found"})


@app.exception_handler(MemoryNotFound)
def memory_not_found(_: Request, error: MemoryNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Note not found"})


@app.exception_handler(MediaNotFound)
def media_not_found(_: Request, error: MediaNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": "Image not found"})


@app.exception_handler(InvalidSettings)
def invalid_settings(_: Request, error: InvalidSettings) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(error)})


# The desktop WebView calls the backend from another origin (the browser setup
# does not: it goes through the Vite proxy).
origins = ["tauri://localhost", "http://tauri.localhost"]  # macOS/Linux, Windows
if dev_origin := os.environ.get("VIBEFLOW_DEV_ORIGIN"):
    origins.append(dev_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)

# Public routes: no token required.
app.include_router(health.router, prefix="/api")

# Protected routes: include new routers here so that they require the token.
api = APIRouter(prefix="/api", dependencies=[Depends(require_token)])
api.include_router(system.router)
api.include_router(projects.router)
api.include_router(flows.router)
api.include_router(flows.active_router)
api.include_router(context.router)
api.include_router(actions.router)
api.include_router(memory.router)
api.include_router(media.router)
api.include_router(actions.runs_router)
api.include_router(shells.router)

app.include_router(api)

# The terminal asks for the token in its address (a WebSocket cannot send a header).
app.include_router(terminal.router)
