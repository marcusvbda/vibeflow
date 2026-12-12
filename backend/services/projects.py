"""The projects of the user. Each one is a folder of code that VibeFlow runs flows on.

They are saved in settings.json, like the providers. A project also gets its own folder inside
the workspace, where its flows are kept: <workspace>/projects/<id>/flows.
"""

import re
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from .filesystem import JsonData, set_json
from .settings import InvalidSettings, load_settings, settings_path

Text = Annotated[str, StringConstraints(strip_whitespace=True)]


class ProjectInput(BaseModel):
    """What the user fills in to create or change a project."""

    name: Annotated[Text, StringConstraints(min_length=1, max_length=60)]
    description: Annotated[Text, StringConstraints(max_length=200)] = ""
    # The folder of the project, as a full path.
    path: Annotated[Text, StringConstraints(min_length=1)]


class ProjectNotFound(Exception):
    """There is no project with this id."""


def _saved_projects() -> list[dict]:
    projects = load_settings().get("projects", [])
    return projects if isinstance(projects, list) else []


def _save(projects: list[dict]) -> JsonData:
    return set_json(settings_path(), {"projects": projects})


def _project_folder(path: str) -> str:
    folder = Path(path).expanduser()
    if not folder.is_absolute():
        raise InvalidSettings("The project folder must be a full path.")
    if not folder.is_dir():
        raise InvalidSettings("The project folder does not exist.")
    return str(folder)


def _project_folder_in_workspace(project_id: str) -> Path:
    if not any(project.get("id") == project_id for project in _saved_projects()):
        raise ProjectNotFound(project_id)
    workspace = load_settings().get("workspaceDir")
    if not workspace:
        raise InvalidSettings("Choose a workspace folder first.")
    return Path(workspace) / "projects" / project_id


def project_workspace_folder(project_id: str) -> Path:
    """The folder of the project inside the workspace: its flows and its additional context."""
    return _project_folder_in_workspace(project_id)


def project_flows_folder(project_id: str) -> Path:
    """The folder where the flows of the project are kept."""
    return _project_folder_in_workspace(project_id) / "flows"


def project_context_folder(project_id: str) -> Path:
    """The folder where the additional context of the project is kept."""
    return _project_folder_in_workspace(project_id) / "context"


def get_project(project_id: str) -> dict:
    """The saved project with this id (name, description, path...)."""
    for project in _saved_projects():
        if project.get("id") == project_id:
            return project
    raise ProjectNotFound(project_id)


def project_code_folder(project_id: str) -> str:
    """The folder with the code of the project, as saved by the user."""
    for project in _saved_projects():
        if project.get("id") == project_id:
            return _project_folder(project.get("path", ""))
    raise ProjectNotFound(project_id)


def _new_id(name: str, taken: set[str]) -> str:
    """A name that is safe to use as the name of a folder: "E-commerce Agents" -> "e-commerce-agents".
    Gets a number if it is already used."""
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "project"
    candidate, number = base, 2
    while candidate in taken:
        candidate, number = f"{base}-{number}", number + 1
    return candidate


def create_project(data: ProjectInput) -> JsonData:
    """Add the project and create its folder of flows. Return the new content of settings.json."""
    settings = load_settings()
    workspace = settings.get("workspaceDir")
    if not workspace:
        raise InvalidSettings("Choose a workspace folder first.")
    path = _project_folder(data.path)

    projects = _saved_projects()
    project_id = _new_id(data.name, {project.get("id") for project in projects})
    flows = Path(workspace) / "projects" / project_id / "flows"
    try:
        flows.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        raise InvalidSettings(f"The flows folder cannot be created: {error.strerror}.") from error

    project = {
        "id": project_id,
        "name": data.name,
        "description": data.description,
        "path": path,
    }
    return _save([*projects, project])


def update_project(project_id: str, data: ProjectInput) -> JsonData:
    """Change the project. Its id stays, so that its folder of flows stays too."""
    projects = _saved_projects()
    if not any(project.get("id") == project_id for project in projects):
        raise ProjectNotFound(project_id)
    path = _project_folder(data.path)
    return _save(
        [
            {**project, "name": data.name, "description": data.description, "path": path}
            if project.get("id") == project_id
            else project
            for project in projects
        ]
    )


def delete_project(project_id: str) -> JsonData:
    """Remove the project from VibeFlow. Its folders stay on the disk."""
    projects = _saved_projects()
    remaining = [project for project in projects if project.get("id") != project_id]
    if len(remaining) == len(projects):
        raise ProjectNotFound(project_id)
    return _save(remaining)
