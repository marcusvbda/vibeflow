"""The additional context of a project (called "context base" in the code): what all its flows
need to know (information, references, decisions, guidelines...). Each item is a markdown file
with the name that the user gave to it:

    <workspace>/projects/<project id>/context/<name>.md

so that the AI provider can read them too.
"""

from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic.alias_generators import to_camel

from .names import check_name, is_file_name
from .projects import Text, project_context_folder
from .settings import InvalidSettings

EXTENSION = ".md"


class ContextItemInput(BaseModel):
    """What the user fills in to create or change an item."""

    name: Annotated[Text, StringConstraints(min_length=1, max_length=80)]
    # Markdown, and it can be long.
    content: Annotated[Text, StringConstraints(min_length=1, max_length=200_000)]


class ContextItem(BaseModel):
    # Sent as camelCase, like the keys of settings.json.
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    # The name of the file, without ".md": it is the name of the item too.
    id: str
    name: str
    content: str
    updated_at: str


class ContextItemNotFound(Exception):
    """There is no item with this id."""


def _file(folder: Path, item_id: str) -> Path:
    if not is_file_name(item_id):
        raise ContextItemNotFound(item_id)
    return folder / f"{item_id}{EXTENSION}"


def _read(file: Path) -> ContextItem:
    try:
        content = file.read_text(encoding="utf-8")
        modified = datetime.fromtimestamp(file.stat().st_mtime, UTC)
    except (OSError, ValueError) as error:
        raise ContextItemNotFound(file.stem) from error
    return ContextItem(
        id=file.stem,
        name=file.stem,
        content=content.strip(),
        updated_at=modified.isoformat(timespec="milliseconds"),
    )


def _write(file: Path, content: str) -> ContextItem:
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content + "\n", encoding="utf-8")
    except OSError as error:
        raise InvalidSettings(f"The item cannot be saved: {error.strerror}.") from error
    return _read(file)


def _check_free(folder: Path, name: str, own: Path | None = None) -> None:
    """Two items cannot have the same name. Case does not count: macOS and Windows would make
    "notes" and "Notes" the same file."""
    for file in folder.glob(f"*{EXTENSION}") if folder.is_dir() else []:
        if file.stem.lower() == name.lower() and file != own:
            raise InvalidSettings(f"There is already an item named {file.stem}.")


def list_items(project_id: str) -> list[ContextItem]:
    """The items of the project, in alphabetical order."""
    folder = project_context_folder(project_id)
    items: list[ContextItem] = []
    for file in folder.glob(f"*{EXTENSION}") if folder.is_dir() else []:
        try:
            items.append(_read(file))
        except ContextItemNotFound:
            continue
    return sorted(items, key=lambda item: item.name.lower())


def create_item(project_id: str, data: ContextItemInput) -> ContextItem:
    folder = project_context_folder(project_id)
    check_name(data.name, "item")
    _check_free(folder, data.name)
    return _write(folder / f"{data.name}{EXTENSION}", data.content)


def update_item(project_id: str, item_id: str, data: ContextItemInput) -> ContextItem:
    """Change the item. If the name changed, its file is renamed (and so is its id)."""
    folder = project_context_folder(project_id)
    file = _file(folder, item_id)
    _read(file)
    check_name(data.name, "item")
    _check_free(folder, data.name, own=file)
    target = folder / f"{data.name}{EXTENSION}"
    if file != target:
        try:
            file.rename(target)
        except OSError as error:
            raise InvalidSettings(f"The item cannot be renamed: {error.strerror}.") from error
    return _write(target, data.content)


def delete_item(project_id: str, item_id: str) -> None:
    file = _file(project_context_folder(project_id), item_id)
    _read(file)
    file.unlink()
