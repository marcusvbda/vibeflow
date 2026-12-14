"""The memory: notes that the user writes once and that every run of the app reads, in every
project (planning, replanning, tasks, validations and actions). It is the additional context of all
the projects at once. Each note is a markdown file with the title that the user gave to it:

    <workspace>/memory/<title>.md
"""

from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints
from pydantic.alias_generators import to_camel

from .names import check_name, is_file_name
from .projects import Text
from .settings import InvalidSettings, load_settings

EXTENSION = ".md"


class MemoryInput(BaseModel):
    """What the user fills in to create or change a note."""

    title: Annotated[Text, StringConstraints(min_length=1, max_length=80)]
    # Markdown, and it can be long.
    content: Annotated[Text, StringConstraints(min_length=1, max_length=200_000)]


class MemoryItem(BaseModel):
    # Sent as camelCase, like the keys of settings.json.
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    # The name of the file, without ".md": it is the title of the note too.
    id: str
    title: str
    content: str
    updated_at: str


class MemoryNotFound(Exception):
    """There is no note with this id."""


def _folder() -> Path:
    workspace = load_settings().get("workspaceDir")
    if not workspace:
        raise InvalidSettings("Choose a workspace folder first.")
    return Path(workspace) / "memory"


def memory_folder() -> Path:
    """The folder of the notes (it may not exist yet)."""
    return _folder()


def _file(folder: Path, item_id: str) -> Path:
    if not is_file_name(item_id):
        raise MemoryNotFound(item_id)
    return folder / f"{item_id}{EXTENSION}"


def _read(file: Path) -> MemoryItem:
    try:
        content = file.read_text(encoding="utf-8")
        modified = datetime.fromtimestamp(file.stat().st_mtime, UTC)
    except (OSError, ValueError) as error:
        raise MemoryNotFound(file.stem) from error
    return MemoryItem(
        id=file.stem,
        title=file.stem,
        content=content.strip(),
        updated_at=modified.isoformat(timespec="milliseconds"),
    )


def _write(file: Path, content: str) -> MemoryItem:
    try:
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content + "\n", encoding="utf-8")
    except OSError as error:
        raise InvalidSettings(f"The note cannot be saved: {error.strerror}.") from error
    return _read(file)


def _check_free(folder: Path, title: str, own: Path | None = None) -> None:
    """Two notes cannot have the same title. Case does not count: macOS and Windows would make
    "rules" and "Rules" the same file."""
    for file in folder.glob(f"*{EXTENSION}") if folder.is_dir() else []:
        if file.stem.lower() == title.lower() and file != own:
            raise InvalidSettings(f"There is already a note titled {file.stem}.")


def list_memory() -> list[MemoryItem]:
    """The notes, in alphabetical order. None while no workspace was chosen."""
    try:
        folder = _folder()
    except InvalidSettings:
        return []
    found: list[MemoryItem] = []
    for file in folder.glob(f"*{EXTENSION}") if folder.is_dir() else []:
        try:
            found.append(_read(file))
        except MemoryNotFound:
            continue
    return sorted(found, key=lambda item: item.title.lower())


def create_item(data: MemoryInput) -> MemoryItem:
    folder = _folder()
    check_name(data.title, "note")
    _check_free(folder, data.title)
    return _write(folder / f"{data.title}{EXTENSION}", data.content)


def update_item(item_id: str, data: MemoryInput) -> MemoryItem:
    """Change the note. If the title changed, its file is renamed (and so is its id)."""
    folder = _folder()
    file = _file(folder, item_id)
    _read(file)
    check_name(data.title, "note")
    _check_free(folder, data.title, own=file)
    target = folder / f"{data.title}{EXTENSION}"
    if file != target:
        try:
            file.rename(target)
        except OSError as error:
            raise InvalidSettings(f"The note cannot be renamed: {error.strerror}.") from error
    return _write(target, data.content)


def delete_item(item_id: str) -> None:
    file = _file(_folder(), item_id)
    _read(file)
    file.unlink()
