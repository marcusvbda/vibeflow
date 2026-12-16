"""Running the AI provider: on a flow, to plan it (it writes plan.md) or to do the tasks of a
wave, of one task, or of all the waves of the plan; or on a project, to carry out an action. The app follows each run
until it ends.

Each task has a session of its own, with a prompt of its own, in a terminal of its own. A task
can start only when the tasks that it depends on (its "Depends on" line in plan.md) are done. To
run a wave or all of them, a coordinator starts, as child runs, the tasks whose dependencies are
done, several at the same time (up to MAX_PARALLEL_TASKS), and each next one as soon as plan.md
says that what it waits for is done. A task whose dependency stops unfinished is not started. More
than one run can go at the same time (the screen warns about it first): only the same task cannot
be in two.

Every session is a new process of the provider, with an empty conversation and a prompt that has
all it needs. The provider works in a terminal inside the app (see terminals.py): the user sees it
work, can answer what it asks, and the app closes the terminal by itself when the work is done. The
one of an action stays open until the user closes it, so that its answer can be read. It
works on its own ("auto" mode), and what it should not do unless asked is in the prompts.

A run does not go on when the plan stops being the one that the user approved: such as when the
validation rejects the work and adds tasks to fix it.

Each run leaves its files in a hidden folder inside the folder of the flow:

    .run/<id>/prompt.md   the prompt of the session that is going on
    .run/<id>/run.json    the run (what it runs, the task that is being done)
    .run/<id>/exit        the exit code, written when the whole run ends

The runs of actions are not of a flow: they are kept in the .run folder of the project in the
workspace. An action has no plan to tell when it ends, so the provider writes .run/<id>/done.
"""

import json
import logging
import os
import re
import shlex
import shutil
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from . import actions, flows, notices, projects, prompts, review, settings, system, terminals
from .plan import Task, Wave, all_tasks, append_changes, mark_task, parse_plan, waiting_for
from .settings import InvalidSettings, Provider, find_provider, load_settings

RUN_FOLDER = ".run"
# What a model or an effort can look like. They go to the command of the provider.
CHOICE_PATTERN = r"^(?:[A-Za-z0-9][A-Za-z0-9._:/\[\]-]*)?$"
# The work counts as done when plan.md says so for this long.
PLAN_QUIET_SECONDS = 8
# A plan that is being changed may be written in more than one go.
REPLAN_QUIET_SECONDS = 15
TASK_QUIET_SECONDS = 10
ACTION_QUIET_SECONDS = 5
# How many tasks a run of a wave or of all the waves does at the same time, each in a terminal.
MAX_PARALLEL_TASKS = 3
# How often a coordinator looks at the plan and at its tasks.
COORDINATOR_TICK_SECONDS = 2
# What each provider is told to type to leave. It is typed only when the work is done.
EXIT_COMMANDS = {"claude": "/exit", "codex": "/quit"}

# What Claude asks the user before doing, even in "auto" mode.
CLAUDE_ASK_FIRST = [
    "Bash(git commit *)",
    "Bash(git push *)",
    "Bash(git reset --hard *)",
    "Bash(git clean *)",
]
# How Codex tells that it needs the user: a notification in the terminal (see terminals.py). The
# values have no double quotes, which the PowerShell of Windows would not pass on.
CODEX_NOTIFICATIONS = [
    "tui.notifications=['approval-requested','agent-turn-complete']",
    "tui.notification_method=osc9",
    "tui.notification_condition=always",
]

Kind = Literal["plan", "all", "wave", "task", "action"]


class RunRequest(BaseModel):
    """What to run, and with what. An empty model or effort leaves it to the provider."""

    model_config = ConfigDict(populate_by_name=True)

    kind: Kind
    # The wave ("2") or the task ("2.1") to do. To plan, the one to replan: empty for all of it.
    target: str = Field(default="", max_length=40, pattern=r"^[0-9.]*$")
    provider_id: str = Field(alias="providerId", min_length=1, max_length=100)
    model: str = Field(default="", max_length=100, pattern=CHOICE_PATTERN)
    effort: str = Field(default="", max_length=100, pattern=CHOICE_PATTERN)
    # What is wrong with the plan, to plan again.
    feedback: str = Field(default="", max_length=20_000)


class ChangeRequest(BaseModel):
    """One change asked for in the code review, which may be about some files."""

    text: str = Field(min_length=1, max_length=5_000)
    files: list[str] = Field(default=[], max_length=100)


class ChangesInput(BaseModel):
    requests: list[ChangeRequest] = Field(min_length=1, max_length=30)
    # Whether the new wave ends with a task that checks the changes.
    validation: bool = True


class ActionRequest(BaseModel):
    """What to run on a project, and with what: a saved action, or a text that was written only
    for this time."""

    model_config = ConfigDict(populate_by_name=True)

    action_id: str = Field(default="", alias="actionId", max_length=80)
    # The text of a "Custom" run. Markdown.
    content: str = Field(default="", max_length=200_000)
    provider_id: str = Field(alias="providerId", min_length=1, max_length=100)
    model: str = Field(default="", max_length=100, pattern=CHOICE_PATTERN)
    effort: str = Field(default="", max_length=100, pattern=CHOICE_PATTERN)


class Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class RunStatus(Camel):
    id: str
    # running: the provider is working. done / failed: how it ended.
    status: Literal["running", "done", "failed"]
    kind: Kind
    target: str = ""
    # The name of the action that is being run.
    title: str = ""
    # The task that is being done (or where the run stopped), and all the tasks of the run. Of a
    # run of a wave or of all the waves: no task, and the tasks that wait to start.
    task: str = ""
    queue: list[str] = []
    # Of a run of a wave or of all the waves: the tasks that its child runs are doing now.
    doing: list[str] = []
    # Of a task started by a run of a wave or of all the waves: that run.
    parent: str = ""
    exit_code: int | None = None
    started_at: str
    # There is a terminal inside the app to show (its output is still kept).
    terminal: bool = False
    # The provider waits for the user: to answer a question, or to allow something.
    waiting: bool = False
    # The user asked to stop after the task (or the tasks) that are being done.
    finishing: bool = False


class ActiveRun(Camel):
    """A run that is going on now, in any flow or project."""

    project_id: str
    # Empty for an action, which is not of a flow.
    flow_id: str
    kind: Kind
    task: str
    # The name of the action.
    title: str = ""
    waiting: bool = False


class Pending(Camel):
    """What a project has that waits for the user."""

    project_id: str
    # Runs, of its flows or actions, whose provider waits for an answer.
    attention: int = 0
    # Flows whose plan waits to be approved, and flows with all tasks done that wait for the
    # approval of their changes.
    plans: int = 0
    changes: int = 0
    # Flows and actions with a run that stopped with an error.
    stopped: int = 0
    # Its flows: those that a provider is working on now (on the plan or on the tasks), those
    # still open and not running, and those completed (the user approved what they changed).
    flows_running: int = 0
    flows_pending: int = 0
    flows_completed: int = 0
    # Prompts that a provider is running now, on the project or on any of its flows.
    prompts_running: int = 0


@dataclass
class _Run:
    id: str
    project_id: str
    flow_id: str
    folder: Path
    code_folder: str
    provider: Provider
    request: RunRequest
    state: dict = field(default_factory=dict)
    # The tasks that are being done or waiting for their turn.
    pending: list[str] = field(default_factory=list)
    # The prompt of an action. Those of a flow are written when each session starts.
    prompt: str = ""
    # Of a task started by a coordinator: the coordinator.
    parent: str = ""
    # Of a coordinator: the task that each of its child runs is doing, and the id of that run.
    children: dict[str, str] = field(default_factory=dict)
    # Of a coordinator: a task of it stopped unfinished, or could not start.
    failed: bool = False
    # Of a coordinator: the plan changed, and what is new waits for the user's approval.
    held: bool = False

    @property
    def key(self) -> str:
        """The key of its terminal."""
        return f"{self.folder}#{self.id}"

    @property
    def run_folder(self) -> Path:
        return self.folder / RUN_FOLDER / self.id

    @property
    def done_file(self) -> Path | None:
        """What an action writes when it ends."""
        return self.run_folder / "done" if self.request.kind == "action" else None

    @property
    def is_coordinator(self) -> bool:
        """It runs a wave or all of them: it starts their tasks as child runs, and has no
        terminal of its own."""
        return self.request.kind in ("all", "wave")

    @property
    def changes_code(self) -> bool:
        """Whether what it changes is part of the code review of its flow."""
        return self.request.kind == "task"

    @property
    def stopped(self) -> bool:
        return self.id not in _live


# The runs that this process is following, by their id. A run that is not here and has no exit
# code was cut in the middle (the app was closed).
_live: dict[str, _Run] = {}
# Held to start or stop a session, so that a run that is stopped does not start another one, and
# to write plan.md.
_lock = threading.RLock()


def _read_state(run_folder: Path) -> dict:
    try:
        state = json.loads((run_folder / "run.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return state if isinstance(state, dict) else {}


def _exit_code(run_folder: Path) -> int | None:
    try:
        return int((run_folder / "exit").read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return None


def _status(flow_folder: Path, run_folder: Path) -> RunStatus | None:
    # Asked before the exit code: a run writes its code and only then stops being followed.
    live = run_folder.name in _live
    code = _exit_code(run_folder)
    state = _read_state(run_folder)
    # Also the runs of kinds that an older version had.
    if state.get("kind") not in get_args(Kind):
        return None
    if code is None and not live:
        code = 1
    session = terminals.get(f"{flow_folder}#{run_folder.name}")
    return RunStatus(
        id=run_folder.name,
        status="running" if code is None else "done" if code == 0 else "failed",
        kind=state["kind"],
        target=state.get("target", ""),
        title=state.get("title", ""),
        task=state.get("task", ""),
        queue=state.get("queue", []),
        doing=state.get("doing", []) if live else [],
        parent=state.get("parent", ""),
        exit_code=code,
        started_at=state.get("startedAt", ""),
        terminal=session is not None,
        waiting=live and session is not None and session.waiting,
        finishing=live and bool(state.get("finishing")),
    )


def _runs_in(flow_folder: Path) -> list[RunStatus]:
    runs = flow_folder / RUN_FOLDER
    found = (
        [_status(flow_folder, item) for item in runs.iterdir() if item.is_dir()]
        if runs.is_dir()
        else []
    )
    return sorted((run for run in found if run), key=lambda run: run.started_at)


def list_runs(project_id: str, flow_id: str) -> list[RunStatus]:
    """The runs of the flow that are going on, and the last ones that ended, the oldest first."""
    return _runs_in(flows.flow_folder(project_id, flow_id))


def active_runs() -> list[ActiveRun]:
    return [
        ActiveRun(
            project_id=run.project_id,
            flow_id=run.flow_id,
            kind=run.request.kind,
            task=run.state.get("task", ""),
            title=run.state.get("title", ""),
            waiting=bool((session := terminals.get(run.key)) and session.waiting),
        )
        for run in list(_live.values())
        # What a coordinator does is in its child runs.
        if not run.is_coordinator
    ]


def pending() -> list[Pending]:
    """What waits for the user in each project, for the list of projects."""
    active = active_runs()
    # A plan that is being written cannot be approved yet.
    planning = {(run.project_id, run.flow_id) for run in active if run.kind == "plan"}
    running = {(run.project_id, run.flow_id) for run in active if run.kind != "action"}
    found = []
    for project in load_settings().get("projects", []):
        project_id = project["id"]
        item = Pending(
            project_id=project_id,
            attention=sum(run.waiting and run.project_id == project_id for run in active),
            prompts_running=sum(
                run.kind == "action" and run.project_id == project_id for run in active
            ),
        )
        try:
            listed = flows.list_flows(project_id)
            item.stopped = sum(run.status == "failed" for run in list_action_runs(project_id))
        except (OSError, InvalidSettings):
            listed = []  # A project that cannot be read does not hide the others.
        for flow in listed:
            tasks = all_tasks(as_it_runs(project_id, flow).waves)
            item.stopped += flow.stopped_with_error
            if flow.approved:
                item.flows_completed += 1
            elif (project_id, flow.id) in running:
                item.flows_running += 1
            else:
                item.flows_pending += 1
            if tasks and all(task.status == "done" for task in tasks):
                item.changes += not flow.approved
            elif flow.plan_version and not flow.plan_approved:
                item.plans += (project_id, flow.id) not in planning
        found.append(item)
    return found


def session_for(project_id: str, flow_id: str, run_id: str) -> terminals.Session | None:
    """The terminal of the run, if it has one."""
    return terminals.get(f"{flows.flow_folder(project_id, flow_id)}#{run_id}")


def _end_session(key: str) -> None:
    if session := terminals.get(key):
        session.stop()
        terminals.discard(key, session)


def _forget(flow_folder: Path, run_id: str) -> None:
    _end_session(f"{flow_folder}#{run_id}")
    _asking_file(run_id).unlink(missing_ok=True)
    _asking_file(run_id).with_suffix(".json").unlink(missing_ok=True)
    shutil.rmtree(flow_folder / RUN_FOLDER / run_id, ignore_errors=True)


def cancel(project_id: str, flow_id: str, run_id: str) -> list[RunStatus]:
    """Stop a run, or forget how it ended. A terminal that is working is ended, and the task
    that it left unfinished goes back to "todo"."""
    folder = flows.flow_folder(project_id, flow_id)
    with _lock:
        if found := next((run for run in _runs_in(folder) if run.id == run_id), None):
            run = _live.pop(run_id, None)
            # Stopping a run of a wave or of all the waves stops the tasks that it started.
            for child in run.children.values() if run else []:
                if child_status := _status(folder, folder / RUN_FOLDER / child):
                    _cancel_one(project_id, folder, child_status, _live.pop(child, None))
            _cancel_one(project_id, folder, found, run)
    return _runs_in(folder)


def _cancel_one(project_id: str, folder: Path, found: RunStatus, run: _Run | None) -> None:
    """End the terminal of the run and forget it. The lock must be held, and the run must not be
    followed anymore."""
    session = terminals.get(f"{folder}#{found.id}")
    _forget(folder, found.id)
    # The provider is waited for, so that it does not write in the plan after this.
    if session:
        terminals.wait_for_exit(session, 5)
    if run and run.changes_code:
        review.stop_tracking(project_id, folder, found.id)
    if found.task and found.task not in _taken(folder):
        _mark_todo(folder / flows.PLAN_FILE, found.task)


def finish_current(project_id: str, flow_id: str, run_id: str) -> list[RunStatus]:
    """Let the tasks that are being done end, and start no other task after them."""
    folder = flows.flow_folder(project_id, flow_id)
    with _lock:
        run = _live.get(run_id)
        if run and run.folder == folder and run.is_coordinator:
            # The tasks that waited are not waiting anymore: other runs can take them.
            run.pending = []
            run.state["finishing"] = True
            _write_state(run)
        elif run and run.folder == folder and run.changes_code:
            task = run.state.get("task", "")
            queue = run.state.get("queue", [])
            if task in queue:
                # The tasks after it are not waiting anymore: other runs can take them.
                run.pending = [task]
                run.state["queue"] = queue[: queue.index(task) + 1]
                run.state["finishing"] = True
                (run.run_folder / "run.json").write_text(json.dumps(run.state), encoding="utf-8")
    return _runs_in(folder)


def as_it_runs(project_id: str, flow: flows.Flow) -> flows.Flow:
    """The flow as the screens show it. The provider marks a task as done before its session ends,
    and can go on working: while it does, the task is still being done, so neither its wave nor
    the flow is completed."""
    folder = flows.flow_folder(project_id, flow.id)
    busy = {run.state.get("task") for run in list(_live.values()) if run.folder == folder}
    for wave in flow.waves:
        for task in wave.tasks:
            if task.id in busy and task.status == "done":
                task.status = "doing"
                task.progress = min(task.progress, 99)
                flow.approved = False
    flow.stopped_with_error = _stopped_with_error(folder, flow.waves)
    return flow


def _stopped_with_error(folder: Path, waves: list[Wave]) -> bool:
    """Whether the last try to plan or an action failed, or a task that is left stopped with an
    error and no run has it now."""
    runs = _runs_in(folder)  # The oldest first.
    plans = [run for run in runs if run.kind == "plan"]
    if plans and plans[-1].status == "failed":
        return True
    if any(run.kind == "action" and run.status == "failed" for run in runs):
        return True
    taken = {task for run in list(_live.values()) if run.folder == folder for task in run.pending}
    left = {task.id for task in all_tasks(waves) if task.status != "done"} - taken
    return any(run.kind != "plan" and run.status == "failed" and run.task in left for run in runs)


def _live_in(folder: Path) -> set[str]:
    """The runs of the flow that are going on."""
    return {run.id for run in list(_live.values()) if run.folder == folder}


def review_changes(project_id: str, flow_id: str) -> review.Review:
    folder = flows.flow_folder(project_id, flow_id)
    return review.view(project_id, folder, _live_in(folder))


def review_unviewed(project_id: str, flow_id: str) -> int:
    folder = flows.flow_folder(project_id, flow_id)
    return review.unviewed(project_id, folder, _live_in(folder))


def review_file(project_id: str, flow_id: str, path: str) -> review.FileDiff:
    folder = flows.flow_folder(project_id, flow_id)
    return review.file_diff(project_id, folder, _live_in(folder), path)


def mark_reviewed(project_id: str, flow_id: str, data: review.ReviewMarks) -> review.Review:
    folder = flows.flow_folder(project_id, flow_id)
    return review.mark(project_id, folder, _live_in(folder), data)


def approve_changes(project_id: str, flow_id: str) -> review.Review:
    folder = flows.flow_folder(project_id, flow_id)
    with _lock:
        if _live_in(folder):
            raise InvalidSettings("Something is running in this flow. Wait or stop it first.")
        return review.approve(project_id, flow_id, folder)


def list_action_runs(project_id: str) -> list[RunStatus]:
    """The runs of actions on the project that are going on, and the last ones that ended."""
    return _runs_in(projects.project_workspace_folder(project_id))


def action_session_for(project_id: str, run_id: str) -> terminals.Session | None:
    """The terminal of the run of an action, if it has one."""
    return terminals.get(f"{projects.project_workspace_folder(project_id)}#{run_id}")


def cancel_action(project_id: str, run_id: str) -> list[RunStatus]:
    """Stop the run of an action, or forget how it ended."""
    folder = projects.project_workspace_folder(project_id)
    with _lock:
        if any(run.id == run_id for run in _runs_in(folder)):
            _live.pop(run_id, None)
            _forget(folder, run_id)
    return _runs_in(folder)


def start_action(project_id: str, request: ActionRequest, flow_id: str = "") -> RunStatus:
    """Run an action on the project, or on one of its flows: the run is then kept with the flow,
    and its prompt has the flow, its waves and its tasks."""
    provider = find_provider(request.provider_id)
    if provider is None:
        raise InvalidSettings("That provider does not exist anymore.")
    if content := request.content.strip():
        name = "Custom"
    elif request.action_id:
        action = actions.get_action(request.action_id)
        name, content = action.name, action.content
    else:
        raise InvalidSettings("Write what the action should do.")
    code_folder = projects.project_code_folder(project_id)
    folder = (
        flows.flow_folder(project_id, flow_id)
        if flow_id
        else projects.project_workspace_folder(project_id)
    )
    with _lock:
        # The actions that ended are not needed anymore, except those whose terminal is still open:
        # the user closes them after reading.
        for old in _runs_in(folder):
            if old.kind != "action" or old.status == "running":
                continue
            session = terminals.get(f"{folder}#{old.id}")
            if old.status == "failed" or session is None or session.finished.is_set():
                _forget(folder, old.id)

        run = _Run(
            id=uuid.uuid4().hex,
            project_id=project_id,
            flow_id=flow_id,
            folder=folder,
            code_folder=code_folder,
            provider=provider,
            request=RunRequest(
                kind="action",
                provider_id=request.provider_id,
                model=request.model,
                effort=request.effort,
            ),
        )
        run.prompt = prompts.action_prompt(project_id, name, content, run.done_file, flow_id)
        run.state = {
            "kind": "action",
            "title": name,
            "startedAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
        }
        return _begin(run, "", [])


def delete_flow(project_id: str, flow_id: str) -> None:
    """Delete the flow, ending first what is running in it: a provider that goes on working would
    change the project with nothing on the screen to show it or to stop it."""
    folder = flows.flow_folder(project_id, flow_id)
    with _lock:
        for run in [run for run in _live.values() if run.folder == folder]:
            _live.pop(run.id, None)
        # The terminals of the runs that ended are closed too.
        for run_folder in (folder / RUN_FOLDER).glob("*"):
            _end_session(f"{folder}#{run_folder.name}")
        flows.delete_flow(project_id, flow_id)


def _taken(flow_folder: Path) -> set[str]:
    """The tasks of the flow that a run is doing or is going to do."""
    return {task for run in _live.values() if run.folder == flow_folder for task in run.pending}


def _is_planning(flow_folder: Path) -> bool:
    return any(run.folder == flow_folder and run.request.kind == "plan" for run in _live.values())


def _mark_doing(plan_file: Path, task_id: str) -> None:
    """Write in the plan that the task is being done. The rest of its status is of the provider."""
    try:
        text = mark_task(plan_file.read_text(encoding="utf-8"), task_id, "doing")
        if text is None:
            raise InvalidSettings("That task is not in the plan anymore.")
        plan_file.write_text(text, encoding="utf-8")
    except OSError as error:
        raise InvalidSettings(f"The plan cannot be changed: {error.strerror}.") from error


def _mark_todo(plan_file: Path, task_id: str) -> None:
    """Nobody is doing the task anymore. Its progress and ticked steps stay: that work is done.
    A task that the provider already marked as done is left as it is."""
    doing = any(
        task.id == task_id and task.status == "doing"
        for wave in _plan_waves(plan_file)
        for task in wave.tasks
    )
    if not doing:
        return
    try:
        text = mark_task(plan_file.read_text(encoding="utf-8"), task_id, "todo")
        if text is not None:
            plan_file.write_text(text, encoding="utf-8")
    except OSError:
        pass  # The run is stopped all the same.


def _plan_waves(plan_file: Path) -> list[Wave]:
    try:
        return parse_plan(plan_file.read_text(encoding="utf-8"))
    except OSError:
        return []


def _tasks_to_do(waves: list[Wave], kind: Kind, target: str, taken: set[str]) -> list[Task]:
    """The tasks of all the waves, of one wave, or the task, that are left to do and no run has."""
    if not waves:
        raise InvalidSettings("This flow has no plan to run. Plan it first.")
    if kind == "all":
        left = [task for wave in waves for task in wave.tasks if task.status != "done"]
        if not left:
            raise InvalidSettings("All the tasks are already done.")
        if free := [task for task in left if task.id not in taken]:
            return free
        raise InvalidSettings("The tasks that are left are already running.")
    for wave in waves:
        if kind == "wave" and wave.id == target:
            left = [task for task in wave.tasks if task.status != "done"]
            if not left:
                raise InvalidSettings("This wave is already done.")
            if free := [task for task in left if task.id not in taken]:
                return free
            raise InvalidSettings("The tasks of this wave are already running.")
        for task in wave.tasks:
            if kind == "task" and task.id == target:
                if task.status == "done":
                    raise InvalidSettings("This task is already done.")
                if task.id in taken:
                    raise InvalidSettings("This task is already running or waiting its turn.")
                if waiting := waiting_for(waves, task):
                    raise InvalidSettings(
                        f"This task depends on {_task_list(waiting)}, which "
                        f"{'is' if len(waiting) == 1 else 'are'} not done yet. Run "
                        f"{'it' if len(waiting) == 1 else 'them'} first."
                    )
                return [task]
    raise InvalidSettings(f"That {kind} is not in the plan anymore.")


def _task_list(ids: list[str]) -> str:
    """ "task 1.1", "tasks 1.1 and 1.2", "tasks 1.1, 1.2 and 1.3"."""
    if len(ids) == 1:
        return f"task {ids[0]}"
    return f"tasks {', '.join(ids[:-1])} and {ids[-1]}"


def _reachable(waves: list[Wave], candidates: list[Task], running: set[str]) -> list[Task]:
    """Those of the candidates that can start, now or later: each task that they depend on is
    done, is being done (or waits its turn) in another run, or is one of them that can start. In
    the order of the plan."""
    ready = {task.id for task in all_tasks(waves) if task.status == "done"} | running
    found: set[str] = set()
    changed = True
    while changed:
        changed = False
        for task in candidates:
            if task.id not in found and all(item in ready for item in task.depends_on):
                found.add(task.id)
                ready.add(task.id)
                changed = True
    return [task for task in candidates if task.id in found]


def _is_done(plan_file: Path, task_id: str) -> bool:
    return any(
        task.id == task_id and task.status == "done"
        for wave in _plan_waves(plan_file)
        for task in wave.tasks
    )


def _patterns(folder: Path) -> list[str]:
    """How the rules of Claude say "everything in the folder"."""
    found = []
    # The folder as it was saved, and where it really is if a link leads to it.
    for path in dict.fromkeys([folder, folder.resolve()]):
        posix = path.as_posix()
        if path.drive:  # Windows: "C:/Users" is written "/c/Users".
            posix = f"/{path.drive[0].lower()}{posix[len(path.drive) :]}"
        # Escaped: they are patterns, and a folder can have these in its name.
        pattern = re.sub(r"([*?\[\]])", r"\\\1", posix)
        # The second "/" says that the path starts at the root of the system.
        found.append(f"/{pattern}/**")
    return found


def _edit_rules(folder: Path) -> list[str]:
    return [f"Edit({pattern})" for pattern in _patterns(folder)]


def _read_and_edit_settings(folder: Path) -> str:
    """Claude settings that let it read and edit what is in the folder, without asking.

    Not "--add-dir": with it, Claude stops at every start to ask whether to trust the folder.
    Permission rules give the same access to the files, and nothing in the folder is run.
    """
    rules = [
        rule for pattern in _patterns(folder) for rule in (f"Read({pattern})", f"Edit({pattern})")
    ]
    return json.dumps({"permissions": {"allow": rules}})


def _asking_file(run_id: str) -> Path:
    """The file that Claude makes while it asks the user something."""
    return settings.config_dir() / "claude" / f"{run_id}.waiting"


def _claude_hooks(asking: Path) -> dict:
    """Hooks that make the file when Claude asks the user something, and remove it when Claude
    goes on. They print nothing and decide nothing: the question is still the user's."""
    if os.name == "nt":
        quoted = "'" + str(asking).replace("'", "''") + "'"
        make = f"New-Item -ItemType File -Force -Path {quoted} | Out-Null"
        remove = (
            f"if (Test-Path -LiteralPath {quoted}) {{ Remove-Item -Force -LiteralPath {quoted} }}"
        )
        shell = "powershell"
    else:
        quoted = shlex.quote(str(asking))
        make, remove, shell = f"touch {quoted}", f"rm -f {quoted}", "bash"

    def run(command: str, matcher: str = "") -> list[dict]:
        hook = {"type": "command", "command": command, "shell": shell}
        return [{**({"matcher": matcher} if matcher else {}), "hooks": [hook]}]

    return {
        # When the question appears, and again if it waits behind another one.
        "PermissionRequest": run(make),
        "Notification": run(make, "permission_prompt|elicitation_dialog"),
        # It ended its turn with the work not done: it is the user who has to say something.
        "Stop": run(make),
        "PostToolUse": run(remove),
        "PostToolUseFailure": run(remove),
        "UserPromptSubmit": run(remove),
    }


def _claude_settings_file(project_id: str, run_id: str) -> Path:
    """Write the settings that Claude is started with, and give the file.

    A file, because the PowerShell of Windows would break the quotes of a JSON text. It is kept
    outside of the folders that the provider may edit, so that it cannot change what it may do.
    """
    file = settings.config_dir() / "claude" / f"{run_id}.json"
    file.parent.mkdir(parents=True, exist_ok=True)
    allowed = _read_and_edit_settings(projects.project_workspace_folder(project_id))
    content = json.loads(allowed)
    content["permissions"]["ask"] = CLAUDE_ASK_FIRST
    content["permissions"]["deny"] = _edit_rules(file.parent)
    content["hooks"] = _claude_hooks(_asking_file(run_id))
    # A session knows only what its prompt gives it, not what other sessions saved.
    content["autoMemoryEnabled"] = False
    file.write_text(json.dumps(content), encoding="utf-8")
    return file


def _provider_arguments(
    provider: Provider,
    model: str,
    effort: str,
    flow_folder: Path,
    project_id: str,
    run_id: str,
    instruction: str,
) -> list[str]:
    """The arguments of the provider. The "instruction" is the first thing it is told."""
    if provider.icon == "claude":
        # "auto": it works on its own, and a classifier stops what goes beyond what was asked. The
        # flows and the additional context are in the workspace, outside of the code folder, so the
        # settings allow to read and edit there.
        arguments = ["--permission-mode", "auto"]
        arguments += ["--settings", str(_claude_settings_file(project_id, run_id))]
        if model:
            arguments += ["--model", model]
        if effort:
            arguments += ["--effort", effort]
        # "--": the instruction is not the value of an option.
        return [*arguments, "--", instruction]
    # "--approve-for-me": it works in a sandbox that writes only in the code folder (and the one
    # added here), and what needs more than that is reviewed by Codex itself.
    arguments = ["--approve-for-me", "--add-dir", str(flow_folder)]
    for setting in CODEX_NOTIFICATIONS:
        arguments += ["-c", setting]
    if model:
        arguments += ["--model", model]
    if effort:
        # No quotes around the value: Codex takes what is not TOML as the text it is.
        arguments += ["-c", f"model_reasoning_effort={effort}"]
    return [*arguments, "--", instruction]


def start(project_id: str, flow_id: str, request: RunRequest) -> RunStatus:
    provider = find_provider(request.provider_id)
    if provider is None:
        raise InvalidSettings("That provider does not exist anymore.")
    if request.kind == "action":
        raise InvalidSettings("An action is run on a project, not on a flow.")
    folder = flows.flow_folder(project_id, flow_id)
    with _lock:
        if _is_planning(folder):
            raise InvalidSettings("This flow is being planned. Wait or stop it first.")
        if request.kind == "plan" and any(
            run.folder == folder and run.request.kind != "action" for run in _live.values()
        ):
            raise InvalidSettings("This flow has tasks running. Wait or stop them first.")
        flow = flows.get_flow(project_id, flow_id)
        if request.kind != "plan" and not flow.plan_approved:
            raise InvalidSettings("Approve the plan before running it.")
        if request.kind == "plan":
            _check_replan(flow, request)
        tasks = (
            []
            if request.kind == "plan"
            else _tasks_to_do(
                _plan_waves(folder / flows.PLAN_FILE), request.kind, request.target, _taken(folder)
            )
        )
        if request.kind in ("all", "wave"):
            waves = _plan_waves(folder / flows.PLAN_FILE)
            reachable = _reachable(waves, tasks, _taken(folder))
            if not reachable:
                raise InvalidSettings(
                    "The tasks that are left depend on tasks that are not done yet. "
                    "Run those first."
                )
            tasks = reachable
        projects.project_context_folder(project_id).mkdir(parents=True, exist_ok=True)
        code_folder = projects.project_code_folder(project_id)
        queue = [task.id for task in tasks]

        # What ended is not needed anymore, unless it still says where something stopped.
        for old in _runs_in(folder):
            if old.status != "running" and (
                old.kind == "plan"
                or old.task in queue
                or (old.status == "done" and old.kind != "action")
                # A run of a wave or of all of them: where it stopped is in its tasks.
                or (old.kind in ("all", "wave") and not old.task)
            ):
                _forget(folder, old.id)

        run = _Run(
            id=uuid.uuid4().hex,
            project_id=project_id,
            flow_id=flow_id,
            folder=folder,
            code_folder=code_folder,
            provider=provider,
            request=request,
            pending=list(queue),
        )
        run.state = {
            "kind": request.kind,
            "target": request.target,
            "queue": queue,
            "startedAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
        }
        if run.is_coordinator:
            return _begin_coordinator(run)
        first, *rest = queue or [""]
        return _begin(run, first, rest)


def _check_replan(flow: flows.Flow, request: RunRequest) -> None:
    """A wave or a task is replanned: it must be in the plan and not done yet, and the user says
    what to change."""
    if not request.target:
        return
    ids = [wave.id for wave in flow.waves] + [task.id for task in all_tasks(flow.waves)]
    if flow.plan_version is None or request.target not in ids:
        raise InvalidSettings("That part of the plan is not there anymore.")
    # What is done is in the code already: it is changed by something new, not planned again.
    for wave in flow.waves:
        if wave.id == request.target and all(task.status == "done" for task in wave.tasks):
            raise InvalidSettings("That wave is done, so it cannot be replanned.")
        if any(task.id == request.target and task.status == "done" for task in wave.tasks):
            raise InvalidSettings("That task is done, so it cannot be replanned.")
    if not request.feedback.strip():
        raise InvalidSettings("Write what should change.")


def add_changes(project_id: str, flow_id: str, data: ChangesInput) -> flows.Flow:
    """Add to the plan a wave that does what was asked in the code review. The tasks are what the
    user wrote, so a plan that was approved stays approved."""
    folder = flows.flow_folder(project_id, flow_id)
    plan_file = folder / flows.PLAN_FILE
    with _lock:
        if _live_in(folder):
            raise InvalidSettings("Something is running in this flow. Wait or stop it first.")
        flow = flows.get_flow(project_id, flow_id)
        if flow.plan_version is None:
            raise InvalidSettings("This flow has no plan to add to.")
        changes = [(item.text.strip(), item.files) for item in data.requests if item.text.strip()]
        if not changes:
            raise InvalidSettings("Write what should change.")
        try:
            current = plan_file.read_text(encoding="utf-8")
            text = append_changes(current, changes, data.validation)
            # A plan with an unclosed block of code would swallow the new wave.
            if len(parse_plan(text)) <= len(flow.waves):
                raise InvalidSettings("The plan file cannot be changed: fix its format first.")
            plan_file.write_text(text, encoding="utf-8")
        except OSError as error:
            raise InvalidSettings(f"The plan cannot be changed: {error.strerror}.") from error
        review.reopen(folder)
        updated = flows.get_flow(project_id, flow_id)
        if flow.plan_approved and updated.plan_version:
            updated = flows.approve_plan(project_id, flow_id, updated.plan_version)
    return updated


def _begin(run: _Run, task_id: str, rest: list[str]) -> RunStatus:
    """Start the first session of the run, and follow it. The lock must be held."""
    try:
        run.run_folder.mkdir(parents=True)
    except OSError as error:
        raise InvalidSettings(f"The run cannot be started: {error.strerror}.") from error
    _live[run.id] = run
    try:
        # The picture of the code is taken before the provider can touch it.
        if run.changes_code:
            review.start_tracking(run.project_id, run.folder, run.id)
        wait = _launch(run, task_id)
    except Exception:
        _live.pop(run.id, None)
        if run.changes_code:
            review.stop_tracking(run.project_id, run.folder, run.id)
        _forget(run.folder, run.id)
        raise
    threading.Thread(target=_follow, args=(run, task_id, wait, rest), daemon=True).start()
    return _status(run.folder, run.run_folder)


def _write_state(run: _Run) -> None:
    try:
        (run.run_folder / "run.json").write_text(json.dumps(run.state), encoding="utf-8")
    except OSError:
        pass  # Its folder is gone: the run was stopped.


def _begin_coordinator(run: _Run) -> RunStatus:
    """Start the tasks of the run that can start now, and follow the rest. The lock must be
    held."""
    try:
        run.run_folder.mkdir(parents=True)
    except OSError as error:
        raise InvalidSettings(f"The run cannot be started: {error.strerror}.") from error
    _live[run.id] = run
    _write_state(run)
    try:
        # The first tasks start now, so that what keeps them from starting is told to the user.
        _coordinate_step(run, strict=True)
    except Exception:
        _live.pop(run.id, None)
        for child in run.children.values():
            if child_status := _status(run.folder, run.folder / RUN_FOLDER / child):
                _cancel_one(run.project_id, run.folder, child_status, _live.pop(child, None))
        _forget(run.folder, run.id)
        raise
    threading.Thread(target=_coordinate, args=(run,), daemon=True).start()
    return _status(run.folder, run.run_folder)


def _start_child(run: _Run, task_id: str) -> None:
    """Start one task of a coordinator, as a run of its own. The lock must be held."""
    child = _Run(
        id=uuid.uuid4().hex,
        project_id=run.project_id,
        flow_id=run.flow_id,
        folder=run.folder,
        code_folder=run.code_folder,
        provider=run.provider,
        request=RunRequest(
            kind="task",
            target=task_id,
            provider_id=run.request.provider_id,
            model=run.request.model,
            effort=run.request.effort,
        ),
        pending=[task_id],
        parent=run.id,
    )
    child.state = {
        "kind": "task",
        "target": task_id,
        "queue": [task_id],
        "parent": run.id,
        "startedAt": datetime.now(UTC).isoformat(timespec="milliseconds"),
    }
    # Taken by the child before it starts, so that no other run takes it in between.
    run.pending.remove(task_id)
    run.children[task_id] = child.id
    try:
        _begin(child, task_id, [])
    except Exception:
        del run.children[task_id]
        raise


def _coordinate_step(run: _Run, strict: bool = False) -> bool:
    """Take note of the tasks that ended, and start those that can start now. True when there is
    nothing left to do or to wait for. With "strict", a task that cannot start is an error. The
    lock must be held."""
    waves = _plan_waves(run.folder / flows.PLAN_FILE)
    tasks = {task.id: task for task in all_tasks(waves)}

    # The child runs that ended: a task that is not done stops what depends on it.
    for task_id, child_id in list(run.children.items()):
        if child_id not in _live:
            del run.children[task_id]
            if task_id not in tasks or tasks[task_id].status != "done":
                run.failed = True

    if run.held or run.state.get("finishing"):
        run.pending = []
    # What is done (by another run, or by hand) or left the plan does not wait anymore, and
    # neither does what can never start: a task that it depends on stopped unfinished.
    queued = [tasks[item] for item in run.pending if item in tasks and tasks[item].status != "done"]
    reachable = _reachable(waves, queued, _taken(run.folder) - set(run.pending))
    if len(reachable) < len(queued):
        run.failed = True
    run.pending = [task.id for task in reachable]

    ready = [task for task in reachable if not waiting_for(waves, task)]
    room = MAX_PARALLEL_TASKS - len(run.children)
    if ready and room > 0:
        # The plan changed (such as tasks that the validation added): what is new in it runs
        # only after the user approves it. The tasks that are running end as they are.
        if not _still_approved(run):
            run.held = True
            run.pending = []
        else:
            for task in ready[:room]:
                try:
                    _start_child(run, task.id)
                except Exception:
                    if strict:
                        raise
                    logging.getLogger(__name__).exception("Task %s could not start", task.id)
                    run.failed = True
                    if task.id in run.pending:
                        run.pending.remove(task.id)

    run.state["queue"] = list(run.pending)
    run.state["doing"] = list(run.children)
    _write_state(run)
    return not run.children and not run.pending


def _coordinate(run: _Run) -> None:
    """Follow the tasks of a coordinator until all of them ended."""
    try:
        while True:
            time.sleep(COORDINATOR_TICK_SECONDS)
            with _lock:
                if run.stopped:
                    return
                try:
                    if _coordinate_step(run):
                        return
                except Exception:  # A plan that cannot be read now may be readable at the next.
                    logging.getLogger(__name__).exception("The run could not go on")
    finally:
        with _lock:
            if not run.stopped:
                code = 1 if run.failed else 0
                _write_exit_code(run.run_folder / "exit", code)
                _tell_end(run, code, run.held)
                _live.pop(run.id, None)


def _launch(run: _Run, task_id: str) -> Callable[[], int]:
    """Start the provider on one task (with an empty "task_id", on the plan or on an action).
    Returns a function that waits for it to end and gives its exit code. The lock must be held."""
    plan_file = run.folder / flows.PLAN_FILE
    prompt_file = run.run_folder / "prompt.md"
    arguments = _provider_arguments(
        run.provider,
        run.request.model,
        run.request.effort,
        projects.project_workspace_folder(run.project_id)
        if run.request.kind == "action"
        else run.folder,
        run.project_id,
        run.id,
        f"Read the file {prompt_file} and do what it says, exactly. It is your whole task.",
    )

    if task_id:
        _mark_doing(plan_file, task_id)
    feedback = run.request.feedback.strip()
    if run.prompt:
        prompt = run.prompt
    elif task_id:
        prompt = prompts.task_prompt(run.project_id, run.flow_id, task_id)
    else:
        prompt = prompts.plan_prompt(run.project_id, run.flow_id, feedback, run.request.target)
    try:
        prompt_file.write_text(prompt, encoding="utf-8")
    except OSError as error:
        raise InvalidSettings(f"The run cannot be started: {error.strerror}.") from error

    wait = _start_in_app(run, arguments, task_id)
    run.state["task"] = task_id
    (run.run_folder / "run.json").write_text(json.dumps(run.state), encoding="utf-8")
    return wait


def _about(run: _Run, ended: bool = False) -> str:
    """The run in the words of the screens, with its project: "Task 2.1 · RP-1 · Demo". Of what
    has ended, what was asked to run: a wave or all of them, and not the last task."""
    name = next(
        (p["name"] for p in load_settings().get("projects", []) if p["id"] == run.project_id),
        run.project_id,
    )
    if run.request.kind == "action":
        what = f"Action {run.state.get('title', '')}"
        if run.flow_id:
            what += f" · {run.flow_id}"
    elif run.request.kind == "plan":
        what = f"Planning · {run.flow_id}"
    elif ended and run.request.kind != "task":
        wave = f"Wave {run.request.target} · " if run.request.kind == "wave" else ""
        what = f"{wave}{run.flow_id}"
    else:
        what = f"Task {run.state.get('task', '')} · {run.flow_id}"
    return f"{what} · {name}"


def _tell_end(run: _Run, code: int, held: bool) -> None:
    if run.parent:
        # A task of a run of a wave or of all the waves: that run tells when it ends.
        if code != 0:
            notices.publish("A task stopped before finishing", _about(run), urgent=True)
        return
    if code != 0 and run.is_coordinator:
        # Each task that stopped was already told.
        notices.publish("A run ended with tasks not done", _about(run, ended=True))
    elif code != 0:
        # Where it stopped matters: the task is named.
        notices.publish("A run stopped with an error", _about(run), urgent=True)
    elif held:
        notices.publish("New tasks wait for your approval", _about(run, ended=True), urgent=True)
    elif run.state.get("finishing"):
        notices.publish("A run stopped, as you asked", _about(run))
    elif run.request.kind == "plan":
        notices.publish("The plan is ready for your review", _about(run))
    else:
        notices.publish("A run finished", _about(run, ended=True))


def watch_waiting() -> None:
    """Tell when a provider starts to wait for the user. For the whole life of the process."""
    waiting: set[str] = set()
    told: dict[str, float] = {}
    while True:
        time.sleep(1)
        try:
            now = {
                run.id: run
                for run in list(_live.values())
                if (session := terminals.get(run.key)) and session.waiting
            }
            for run_id, run in now.items():
                # A provider that pauses and goes on again must not tell it over and over.
                if run_id not in waiting and time.monotonic() - told.get(run_id, -60) >= 20:
                    told[run_id] = time.monotonic()
                    notices.publish("Needs your attention", _about(run), urgent=True)
            waiting = set(now)
        except Exception:  # A notice that fails must not end the watch.
            logging.getLogger(__name__).exception("The runs could not be watched")


def _follow(run: _Run, task_id: str, wait: Callable[[], int], rest: list[str]) -> None:
    """Wait for the session, and go through the tasks that are left, one at a time."""
    plan_file = run.folder / flows.PLAN_FILE
    code = 1
    # Tasks are left that need the user's approval first.
    held = False
    try:
        while True:
            code = wait()
            if run.stopped:
                return
            if task_id:
                # The plan says whether the task was done, not the way the provider ended.
                code = 0 if _is_done(plan_file, task_id) else code or 1
            with _lock:
                if run.stopped:
                    return
                # One that was marked as done by hand while it waited is not done again.
                while rest and _is_done(plan_file, rest[0]):
                    rest = rest[1:]
                if code != 0 or not rest or run.state.get("finishing"):
                    return
                # The plan changed (such as tasks that the validation added): what is new in it
                # runs only after the user approves it.
                if not _still_approved(run):
                    held = True
                    return
                task_id, *rest = rest
                run.pending = [task_id, *rest]
                code = 1
                _end_session(run.key)
                wait = _launch(run, task_id)
    finally:
        with _lock:
            if not run.stopped:
                if run.changes_code:
                    review.stop_tracking(run.project_id, run.folder, run.id)
                _write_exit_code(run.run_folder / "exit", code)
                _tell_end(run, code, held)
                _live.pop(run.id, None)


def _still_approved(run: _Run) -> bool:
    try:
        return flows.get_flow(run.project_id, run.flow_id).plan_approved
    except flows.FlowNotFound:
        return False


def _write_exit_code(exit_file: Path, code: int) -> None:
    temporary = exit_file.with_name(exit_file.name + ".tmp")
    try:
        # No folder is created: if the run was stopped, its folder is gone and so is the result.
        temporary.write_text(f"{code}\n", encoding="utf-8")
        temporary.replace(exit_file)
    except OSError:
        pass


def _start_in_app(run: _Run, arguments: list[str], task_id: str) -> Callable[[], int]:
    """Run the provider in a terminal of the app, which is ended when the work is done (the one of
    an action stays open)."""
    command = system.interactive_shell_command(run.provider.alias, arguments)
    # The work of the session is over: the terminal ended, or an action said that it is done.
    over = threading.Event()
    try:
        session = terminals.start(run.key, command, run.code_folder, lambda *_: over.set())
    except OSError as error:
        raise InvalidSettings(f"The provider cannot be started: {error.strerror}.") from error
    if run.provider.icon == "claude":
        # What the task before was asking is not asked anymore.
        _asking_file(run.id).unlink(missing_ok=True)
        session.asking = _asking_file(run.id)
    else:
        session.notifies = True
    threading.Thread(
        target=_end_when_done,
        args=(
            session,
            run.folder / flows.PLAN_FILE,
            task_id,
            REPLAN_QUIET_SECONDS if run.request.feedback else PLAN_QUIET_SECONDS,
            EXIT_COMMANDS[run.provider.icon],
            time.time(),
            over,
            run.done_file,
        ),
        daemon=True,
    ).start()

    def wait() -> int:
        over.wait()
        if session.finished_well:
            return 0
        return session.exit_code if session.exit_code is not None else 1

    return wait


def _end_when_done(
    session: terminals.Session,
    plan_file: Path,
    task_id: str,
    plan_quiet: int,
    exit_command: str,
    started: float,
    over: threading.Event,
    done_file: Path | None = None,
) -> None:
    """An interactive provider does not end by itself: when plan.md says that the work is done
    (it has the waves of a new plan, or the task is done) for a moment, it is told to leave, and
    ended if it does not. When an action wrote "done_file", it is only taken as done: the provider
    stays, for the user to read what it says."""
    since: float | None = None
    last_seen = None
    while not session.finished.wait(1):
        if done_file:
            ready = done_file.is_file()
        elif task_id:
            # Other runs write in the plan too, so only what it says about the task counts.
            ready = _is_done(plan_file, task_id)
        else:
            # A new plan: written after the start, and quiet.
            try:
                modified = plan_file.stat().st_mtime
            except OSError:
                modified = 0
            ready = modified > started and bool(_plan_waves(plan_file))
            if modified != last_seen:
                last_seen, since = modified, None
        session.work_done = ready
        if not ready:
            since = None
            continue
        if since is None:
            since = time.monotonic()
        elif time.monotonic() - since >= (
            ACTION_QUIET_SECONDS if done_file else TASK_QUIET_SECONDS if task_id else plan_quiet
        ):
            session.finished_well = True
            if done_file:
                over.set()
                return
            # Enter goes apart: Codex takes text that arrives at once with it as pasted text.
            session.write(exit_command.encode())
            time.sleep(0.5)
            session.write(b"\r")
            if not terminals.wait_for_exit(session, 10):
                session.stop()
            return
