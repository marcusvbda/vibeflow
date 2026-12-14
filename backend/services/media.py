"""The images that the user pastes in the markdown of a flow, of the additional context of a
project or of the memory. Each is a file in the "media" folder beside the markdown that links it:

    <flow folder>/media/<name>             linked from description.md and plan.md as media/<name>
    <project context folder>/media/<name>  linked from the items of the additional context
    <workspace>/memory/media/<name>        linked from the notes of the memory

The link is relative ("media/<name>"), so it still works when the flow is renamed (its folder is
too) and in any editor that opens the markdown file. The prompts make it absolute (see
absolute_links), so that the AI provider can open the image.
"""

import re
from pathlib import Path

from .settings import InvalidSettings

FOLDER = "media"
# Images only, with a plain name: nothing else can be written or read here.
TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
}
NAME = re.compile(r"^[\w-]{1,100}\.(png|jpe?g|gif|webp)$", re.ASCII)
MAX_BYTES = 20 * 1024 * 1024
# A link to a file of the media folder, in markdown: ](media/<name>) or ](<media/<name>>)
_LINK = re.compile(r"\]\(\s*<?media/([\w.-]+)>?\s*\)")


class MediaNotFound(Exception):
    """There is no image with this name."""


def _file(folder: Path, name: str) -> Path:
    if not NAME.match(name):
        raise MediaNotFound(name)
    return folder / FOLDER / name


def save(folder: Path, name: str, data: bytes) -> None:
    """Write an image to the media folder of "folder" (which must exist)."""
    if not NAME.match(name):
        raise InvalidSettings("Only PNG, JPEG, GIF and WebP images can be added.")
    if not data:
        raise InvalidSettings("The image is empty.")
    if len(data) > MAX_BYTES:
        raise InvalidSettings("The image is too big: the limit is 20 MB.")
    file = _file(folder, name)
    try:
        file.parent.mkdir(exist_ok=True)
        file.write_bytes(data)
    except OSError as error:
        raise InvalidSettings(f"The image could not be saved: {error.strerror}.") from error


def read(folder: Path, name: str) -> tuple[Path, str]:
    """The file of an image, and its type."""
    file = _file(folder, name)
    if not file.is_file():
        raise MediaNotFound(name)
    return file, TYPES[file.suffix.lower()]


def absolute_links(text: str, folder: Path) -> str:
    """The text with each link to its media folder ("media/<name>") written as the whole path,
    for a reader that does not know where the text came from (the AI provider, in a prompt). The
    path is between <>: a folder name can have spaces."""
    media = folder / FOLDER
    return _LINK.sub(lambda match: f"](<{media / match.group(1)}>)", text)
