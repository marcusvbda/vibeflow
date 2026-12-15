"""The code review of a flow: which files its runs changed, and the user's approval of them.

The app takes a picture of the code folder before and after each run of a flow, in a git
repository of its own, kept in the workspace. The repository of the project is never written to,
and a project does not need to have one.

A run can also change other projects. So the pictures cover, besides the code folder, the git
repositories that sit next to it. Their files are listed as "../name/path". All the pictures share
one object store and keep one index file for each folder.

Each flow keeps in review.json:

    baseline   each file that a run changed, as it was before the first change
    open       the picture taken when each run that is going on started
    reviewed   the files that the user marked as viewed, and which version of each
    approved   the plan and the picture that the user approved
    error      why the changes could not be followed
"""

import json
import os
import re
import shutil
import subprocess
import threading
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from . import flows, projects
from .plan import plan_version
from .settings import InvalidSettings, load_settings

# The git repository of the pictures, in the folder of the project in the workspace.
SNAPSHOTS_FOLDER = ".snapshots"
# Not followed in a folder that has no git repository to say what to ignore.
IGNORED_FOLDERS = {
    ".git",
    ".next",
    ".nuxt",
    ".cache",
    ".turbo",
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    "build",
    "coverage",
    "dist",
    "target",
}
MAX_FILES = 20_000
# How many repositories next to the code folder are followed.
MAX_SIBLINGS = 40
MAX_FILE_BYTES = 5_000_000
# Above this a file is shown only around its changes, and a diff is cut.
WHOLE_FILE_LINES = 2_000
MAX_DIFF_LINES = 5_000
HUNK = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")
DELETED = "deleted"

# A file in a picture: its mode and the hash of its content.
Entry = tuple[str, str]

# Held to read and change review.json and the repositories of the pictures.
_lock = threading.RLock()


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class ReviewFile(Camel):
    path: str
    status: str  # added, modified or deleted
    additions: int
    deletions: int
    binary: bool = False
    reviewed: bool = False
    # Which version of the file this is: a new one means that it changed again.
    version: str


class Review(Camel):
    files: list[ReviewFile] = []
    approved: bool = False
    # A run of the flow is going on.
    busy: bool = False
    # Something to tell about the files, such as why they could not be followed.
    notice: str = ""


class DiffLine(Camel):
    type: str  # add, del, context or gap
    number: int | None = None
    text: str = ""


class FileDiff(Camel):
    path: str
    lines: list[DiffLine] = []
    binary: bool = False
    truncated: bool = False


class FileVersion(BaseModel):
    path: str
    version: str


class ReviewMarks(BaseModel):
    """Mark files as viewed, or not: one or many at once."""

    files: list[FileVersion] = Field(min_length=1, max_length=MAX_FILES)
    reviewed: bool


class ReviewError(Exception):
    """The changes cannot be followed."""


class _Pictures:
    """The git repository where the pictures of the code folder of a project are kept."""

    def __init__(self, project_id: str) -> None:
        if not shutil.which("git"):
            raise ReviewError("Git is not installed, so the changes cannot be followed.")
        self.work = Path(projects.project_code_folder(project_id)).resolve()
        if not self.work.is_dir():
            raise ReviewError("The project folder does not exist.")
        if self.work == Path.home().resolve() or Path.home().resolve().is_relative_to(self.work):
            raise ReviewError(
                "The project folder is your home folder or above it, so its changes are not "
                "followed. Point the project to the folder of its code."
            )
        self.repository = projects.project_workspace_folder(project_id) / SNAPSHOTS_FOLDER
        self.roots = {"": self.work}
        if not (self.repository / "HEAD").is_file():
            self.repository.mkdir(parents=True, exist_ok=True)
            self.git("init", "--quiet")
            self.git("config", "gc.auto", "0")
        # Where each picture is taken: "" is the code folder, the others are repositories near it.
        self.roots = {"": self.work, **self._siblings()}

    def _siblings(self) -> dict[str, Path]:
        """The git repositories that sit next to the code folder: a run may change them too."""
        found: dict[str, Path] = {}
        try:
            names = sorted(path for path in self.work.parent.iterdir() if path.is_dir())
        except OSError:
            return found
        for path in names:
            if path.resolve() == self.work or not (path / ".git").exists():
                continue
            if self.repository.resolve().is_relative_to(path.resolve()):
                continue  # The workspace is inside of it: its flows are not code.
            found[path.name] = path.resolve()
            if len(found) >= MAX_SIBLINGS:
                break
        return found

    @staticmethod
    def display(root: str, path: str) -> str:
        return f"../{root}/{path}" if root else path

    @staticmethod
    def root_of(path: str) -> str:
        """The root that a path of the review belongs to."""
        return path[3:].split("/", 1)[0] if path.startswith("../") else ""

    def _run(
        self,
        arguments: list[str],
        own: bool,
        data: bytes | None = None,
        cwd: Path | None = None,
        index: Path | None = None,
    ) -> bytes:
        environment = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        if own:
            # The settings of the user (filters, hooks...) are not for this repository.
            environment["GIT_CONFIG_GLOBAL"] = os.devnull
            environment["GIT_CONFIG_NOSYSTEM"] = "1"
        if index is not None:
            environment["GIT_INDEX_FILE"] = str(index)
        try:
            done = subprocess.run(
                ["git", *arguments],
                cwd=cwd or self.work,
                env=environment,
                input=data,
                stdin=subprocess.DEVNULL if data is None else None,
                capture_output=True,
                timeout=120,
                check=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise ReviewError(f"Git could not run: {error}.") from error
        if done.returncode != 0:
            raise ReviewError(f"Git failed: {done.stderr.decode(errors='replace').strip()[:300]}")
        return done.stdout

    def git(self, *arguments: str, data: bytes | None = None, root: str = "") -> bytes:
        work = self.roots.get(root, self.work)
        # One index file for each folder, so that the pictures of all share the same objects.
        index = self.repository / ("index" if not root else f"index-{root}")
        options = ["core.autocrlf=false", "core.safecrlf=false", "core.quotepath=false"]
        return self._run(
            [
                f"--git-dir={self.repository}",
                f"--work-tree={work}",
                "--literal-pathspecs",
                *[part for option in options for part in ("-c", option)],
                *arguments,
            ],
            own=True,
            data=data,
            cwd=work,
            index=index,
        )

    def _files(self, root: str = "") -> list[str]:
        """The files of a folder: those that its git does not ignore, if it has one."""
        work = self.roots[root]
        try:
            listed = self._run(
                ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                own=False,
                cwd=work,
            )
            if found := [os.fsdecode(path) for path in listed.split(b"\0") if path]:
                return found
        except ReviewError:
            pass  # Not a git repository.
        found = []
        for folder, folders, names in os.walk(work):
            folders[:] = [name for name in folders if name not in IGNORED_FOLDERS]
            for name in names:
                path = Path(folder) / name
                try:
                    if name == ".DS_Store" or path.lstat().st_size > MAX_FILE_BYTES:
                        continue
                except OSError:
                    continue
                found.append(path.relative_to(work).as_posix())
            if len(found) > MAX_FILES:
                raise ReviewError(
                    f"The project folder has more than {MAX_FILES} files and no git repository "
                    "to say which to ignore, so its changes are not followed."
                )
        return found

    def _take_root(self, root: str) -> str:
        work = self.roots[root]
        known = [os.fsdecode(p) for p in self.git("ls-files", "-z", root=root).split(b"\0") if p]
        workspace = Path(load_settings().get("workspaceDir") or "").resolve()
        paths = []
        for path in dict.fromkeys([*known, *self._files(root)]):
            full = work / path
            # The flows and notes of VibeFlow are not code, wherever the workspace is.
            if full.is_relative_to(workspace) and workspace != work:
                continue
            if full.is_symlink() or not full.is_dir():
                paths.append(os.fsencode(path))
        # Only what changed is read again. What is not there anymore leaves the picture.
        self.git(
            "update-index",
            "--add",
            "--remove",
            "--replace",
            "-z",
            "--stdin",
            data=b"".join(path + b"\0" for path in paths),
            root=root,
        )
        return self.git("write-tree", root=root).decode().strip()

    def take(self) -> dict[str, str]:
        """Take a picture of the code folder and of the repositories near it, and give their ids
        (git trees) by root. A folder near the code folder that cannot be read is left out."""
        trees = {"": self._take_root("")}
        for root in self.roots:
            if root:
                try:
                    trees[root] = self._take_root(root)
                except (ReviewError, OSError):
                    pass
        return trees

    def entries(self, trees: dict[str, str] | str | None) -> dict[str, Entry]:
        """The files of the pictures, by the path that the review shows."""
        found = {}
        for root, tree in _trees(trees).items():
            for record in self.git("ls-tree", "-r", "-z", "--full-tree", tree).split(b"\0"):
                if record:
                    about, path = record.split(b"\t", 1)
                    mode, _, sha = about.decode().split()
                    found[self.display(root, os.fsdecode(path))] = (mode, sha)
        return found

    def empty_blob(self) -> str:
        return self.git("hash-object", "-w", "--stdin", data=b"").decode().strip()


def _trees(value: dict[str, str] | str | None) -> dict[str, str]:
    """The pictures of a run by root. Those saved before there were roots are one tree."""
    if isinstance(value, str):
        return {"": value}
    return value if isinstance(value, dict) else {}


def _read(folder: Path) -> dict:
    try:
        data = json.loads((folder / flows.REVIEW_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    for key in ("baseline", "open", "reviewed"):
        if not isinstance(data.get(key), dict):
            data[key] = {}
    return data


def _write(folder: Path, data: dict) -> None:
    file = folder / flows.REVIEW_FILE
    temporary = file.with_name(file.name + ".tmp")
    try:
        temporary.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        temporary.replace(file)
    except OSError as error:
        raise InvalidSettings(f"The review cannot be saved: {error.strerror}.") from error


def _collect(pictures: _Pictures, data: dict, current: dict[str, Entry], live: set[str]) -> None:
    """Add to the review what changed since the runs that are open started. Those that ended
    are closed."""
    for run_id, tree in list(data["open"].items()):
        before = pictures.entries(tree)
        taken = set(_trees(tree))
        # A folder that was not followed when the run started has nothing to compare with.
        now = {p: e for p, e in current.items() if pictures.root_of(p) in taken}
        for path in before.keys() | now.keys():
            if before.get(path) != now.get(path):
                data["baseline"].setdefault(path, before.get(path))
        if run_id not in live:
            del data["open"][run_id]


def start_tracking(project_id: str, folder: Path, run_id: str) -> None:
    """A run is about to change the code. What was approved is not approved anymore.

    A run is never stopped by this: if the changes cannot be followed, the review says why.
    """
    with _lock:
        try:
            data = _read(folder)
            data.pop("approved", None)
            data.pop("error", None)
            try:
                data["open"][run_id] = _Pictures(project_id).take()
            except ReviewError as error:
                data["error"] = str(error)
            _write(folder, data)
        except (OSError, InvalidSettings):
            pass


def stop_tracking(project_id: str, folder: Path, run_id: str) -> None:
    """The run ended: keep what it changed."""
    with _lock:
        try:
            data = _read(folder)
            if run_id not in data["open"]:
                return
            try:
                pictures = _Pictures(project_id)
                current = pictures.entries(pictures.take())
                others = set(data["open"]) - {run_id}
                _collect(pictures, data, current, live=others)
            except ReviewError as error:
                data["error"] = str(error)
            _write(folder, data)
        except (OSError, InvalidSettings):
            pass


def _changed(data: dict, current: dict[str, Entry]) -> dict[str, tuple[Entry | None, Entry | None]]:
    """The files that are not as they were before the flow changed them: before and now."""
    changed = {}
    for path, saved in sorted(data["baseline"].items()):
        before = tuple(saved) if saved else None
        if before != current.get(path):
            changed[path] = (before, current.get(path))
    return changed


def _version(now: Entry | None) -> str:
    return f"{now[0]}:{now[1]}" if now else DELETED


def _state(
    project_id: str, folder: Path, live: set[str]
) -> tuple[_Pictures, dict, dict[str, tuple[Entry | None, Entry | None]]]:
    """The pictures, what review.json says (brought up to date and saved) and the files that
    changed. Those of an approved flow stay as they were approved. The lock must be held."""
    pictures = _Pictures(project_id)
    data = _read(folder)
    approved = data.get("approved")
    if approved:
        current = pictures.entries(approved["tree"]) if approved.get("tree") else {}
    elif data["baseline"] or data["open"]:
        current = pictures.entries(pictures.take())
        _collect(pictures, data, current, live)
        _write(folder, data)
    else:
        current = {}
    return pictures, data, _changed(data, current)


def view(project_id: str, folder: Path, live: set[str]) -> Review:
    with _lock:
        try:
            pictures, data, changed = _state(project_id, folder, live)
            empty = pictures.empty_blob() if changed else ""
            files = []
            for path, (before, now) in changed.items():
                stats = pictures.git(
                    "diff",
                    "--numstat",
                    "--no-ext-diff",
                    "--no-textconv",
                    before[1] if before else empty,
                    now[1] if now else empty,
                ).split(b"\t")
                additions, deletions = stats[:2] if len(stats) > 1 else (b"0", b"0")
                files.append(
                    ReviewFile(
                        path=path,
                        status="added"
                        if before is None
                        else "deleted"
                        if now is None
                        else "modified",
                        additions=0 if additions == b"-" else int(additions),
                        deletions=0 if deletions == b"-" else int(deletions),
                        binary=additions == b"-",
                        reviewed=data["reviewed"].get(path) == _version(now),
                        version=_version(now),
                    )
                )
        except ReviewError as error:
            return Review(notice=str(error), approved="approved" in _read(folder), busy=bool(live))
        notice = data.get("error", "")
        if not files and not notice:
            notice = (
                "No changes were recorded for this flow. Changes are followed from the runs "
                "that are made in the app."
            )
        return Review(files=files, approved="approved" in data, busy=bool(live), notice=notice)


def unviewed(project_id: str, folder: Path, live: set[str]) -> int:
    """How many changed files the user has not marked as viewed, of a review that is still to be
    approved. Cheaper than the whole review: nothing is counted line by line."""
    with _lock:
        try:
            _, data, changed = _state(project_id, folder, live)
        except ReviewError:
            return 0
        if "approved" in data:
            return 0
        return sum(
            data["reviewed"].get(path) != _version(now) for path, (_, now) in changed.items()
        )


def file_diff(project_id: str, folder: Path, live: set[str], path: str) -> FileDiff:
    with _lock:
        try:
            pictures, _, changed = _state(project_id, folder, live)
            if path not in changed:
                raise InvalidSettings("That file is not part of the changes anymore.")
            before, now = changed[path]
            empty = pictures.empty_blob()
            old = before[1] if before else empty
            new = now[1] if now else empty
            longest = max(pictures.git("cat-file", "blob", sha).count(b"\n") for sha in (old, new))
            patch = pictures.git(
                "diff",
                "--no-color",
                "--no-ext-diff",
                "--no-textconv",
                f"--unified={WHOLE_FILE_LINES if longest <= WHOLE_FILE_LINES else 8}",
                old,
                new,
            ).decode(errors="replace")
        except ReviewError as error:
            raise InvalidSettings(str(error)) from error

    diff = FileDiff(path=path)
    old_number = new_number = 0
    inside = False
    for line in patch.split("\n"):
        if match := HUNK.match(line):
            if inside:
                diff.lines.append(DiffLine(type="gap"))
            inside = True
            old_number, new_number = int(match.group(1)), int(match.group(2))
        elif not inside:
            diff.binary = diff.binary or line.startswith("Binary files")
        elif line.startswith("+"):
            diff.lines.append(DiffLine(type="add", number=new_number, text=line[1:].rstrip("\r")))
            new_number += 1
        elif line.startswith("-"):
            diff.lines.append(DiffLine(type="del", number=old_number, text=line[1:].rstrip("\r")))
            old_number += 1
        elif line.startswith(" "):
            diff.lines.append(
                DiffLine(type="context", number=new_number, text=line[1:].rstrip("\r"))
            )
            old_number += 1
            new_number += 1
        if len(diff.lines) >= MAX_DIFF_LINES:
            diff.truncated = True
            break
    return diff


def mark(project_id: str, folder: Path, live: set[str], data: ReviewMarks) -> Review:
    """Mark the files as viewed, or not. As viewed, only if all are still the versions that were
    on the screen."""
    with _lock:
        try:
            _, saved, changed = _state(project_id, folder, live)
        except ReviewError as error:
            raise InvalidSettings(str(error)) from error
        if data.reviewed:
            for file in data.files:
                if file.path not in changed or _version(changed[file.path][1]) != file.version:
                    raise InvalidSettings(f"{file.path} changed. Look at it again.")
        for file in data.files:
            if data.reviewed:
                saved["reviewed"][file.path] = file.version
            else:
                saved["reviewed"].pop(file.path, None)
        _write(folder, saved)
    return view(project_id, folder, live)


def approve(project_id: str, flow_id: str, folder: Path) -> Review:
    """Approve the changes of a flow whose tasks are all done. The caller made sure that no run
    of the flow is going on. Which files were marked as viewed is only a note of the user."""
    waves = flows.get_flow(project_id, flow_id).waves
    tasks = [task for wave in waves for task in wave.tasks]
    if not tasks or any(task.status != "done" for task in tasks):
        raise InvalidSettings("Finish all the tasks before approving.")
    with _lock:
        data = _read(folder)
        tree = None
        try:
            pictures, data, _ = _state(project_id, folder, set())
            tree = pictures.take()
        except ReviewError:
            pass  # The changes cannot be followed: there is nothing to look at here.
        data["approved"] = {"plan": plan_version(waves), "tree": tree}
        _write(folder, data)
    return view(project_id, folder, set())


def reopen(folder: Path) -> None:
    """The flow got more work to do: what was approved is not approved anymore."""
    with _lock:
        data = _read(folder)
        if data.pop("approved", None):
            _write(folder, data)
