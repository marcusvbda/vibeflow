"""The plan of a flow: the plan.md that the AI writes, read as waves of tasks.

The format is the one of backend/prompts/plan-template.md:

    ## Wave 1: <title>
    **Goal:** ...
    ### Task 1.1: <title>
    - **Status:** todo
    - **Progress:** 0%
    - **Depends on:** none            (or the tasks that must be done first: "1.1, 1.2")
    **Guidance** ...  **Steps** (- [ ] ...)  **Done when** (- ...)

The reading is forgiving about spaces, case and the dash after the number, because the AI is not
a machine, but it needs the headings of waves and tasks.
"""

import hashlib
import json
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class Camel(BaseModel):
    """Keys in camelCase on the wire, like the rest of the API."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Step(Camel):
    text: str
    done: bool = False


class Task(Camel):
    id: str
    title: str
    status: Literal["todo", "doing", "done"] = "todo"
    tags: list[str] = []
    # How much of the task is done, from 0 to 100.
    progress: int = 0
    # Markdown: what to do, with everything that is needed to do it.
    guidance: str = ""
    steps: list[Step] = []
    done_when: list[str] = []
    # "validation": it checks the work of the others. "change request": asked in the code review.
    type: str = ""
    # Of a task that a validation added: "new finding", or "rework of task 1.2".
    origin: str = ""
    # What a validation found: "approved" or "rejected".
    result: str = ""
    # The tasks that must be done before this one can start. Empty: it is independent, and can
    # run at the same time as any other. See _resolve_dependencies.
    depends_on: list[str] = []


class Wave(Camel):
    id: str
    title: str
    goal: str = ""
    tasks: list[Task] = []


WAVE = re.compile(r"^##\s+Wave\s+(\d+)\s*[:.\-–—]?\s*(.*?)\s*$", re.IGNORECASE)
TASK = re.compile(r"^###\s+Task\s+(\d+(?:\.\d+)*)\s*[:.\-–—]?\s*(.*?)\s*$", re.IGNORECASE)
FIELD = re.compile(
    r"^\s*[-*]\s+\*\*(Status|Progress|Type|Origin|Result|Depends\s+on):?\*\*:?\s*(.*?)\s*$",
    re.IGNORECASE,
)
TASK_ID = re.compile(r"\d+(?:\.\d+)+")
GOAL = re.compile(r"^\*\*Goal:?\*\*:?\s*(.*)$", re.IGNORECASE)
SUMMARY = re.compile(r"^##\s+Summary\s*$", re.IGNORECASE)
SECTION = re.compile(r"^\*\*(Guidance|Steps|Done when):?\*\*:?\s*$", re.IGNORECASE)
STEP = re.compile(r"^\s*[-*]\s+\[([ xX])\]\s+(.*?)\s*$")
BULLET = re.compile(r"^\s*[-*]\s+(.*?)\s*$")
FENCE = re.compile(r"^\s*(```|~~~)")


def _status(text: str) -> Literal["todo", "doing", "done"]:
    text = text.lower()
    if re.search(r"done|complete|finish", text):
        return "done"
    if re.search(r"doing|progress|start|wip", text):
        return "doing"
    return "todo"


class _Builder:
    """The task that is being read: its lines, until the next heading."""

    def __init__(self, id_: str, title: str) -> None:
        self.id = id_
        self.title = title
        self.status: Literal["todo", "doing", "done"] = "todo"
        self.progress: int | None = None
        self.guidance: list[str] = []
        self.steps: list[Step] = []
        self.done_when: list[str] = []
        self.fields = {"type": "", "origin": "", "result": ""}
        # None: the task has no "Depends on" line (a plan written before tasks had one).
        self.depends_on: list[str] | None = None
        self.section = ""

    def line(self, line: str) -> None:
        if match := FIELD.match(line):
            name = match.group(1).lower()
            if name == "status":
                self.status = _status(match.group(2))
            elif name.startswith("depends"):
                self.depends_on = list(dict.fromkeys(TASK_ID.findall(match.group(2))))
            elif name in self.fields:
                self.fields[name] = match.group(2).strip().lower()
            elif number := re.search(r"\d+", match.group(2)):
                self.progress = min(int(number.group()), 100)
        elif match := SECTION.match(line.strip()):
            self.section = match.group(1).lower()
        elif self.section == "guidance":
            self.guidance.append(line)
        elif self.section == "steps" and (match := STEP.match(line)):
            self.steps.append(Step(text=match.group(2), done=match.group(1) != " "))
        elif self.section == "done when" and (match := BULLET.match(line)):
            self.done_when.append(match.group(1))

    def build(self) -> tuple[Task, list[str] | None]:
        if self.status == "done":
            progress = 100
        elif self.progress is not None:
            progress = self.progress
        elif self.steps:
            progress = round(100 * sum(step.done for step in self.steps) / len(self.steps))
        else:
            progress = 0
        task = Task(
            id=self.id,
            title=self.title,
            status=self.status,
            progress=progress,
            guidance="\n".join(self.guidance).strip(),
            steps=self.steps,
            done_when=self.done_when,
            tags=_tags(**self.fields),
            **self.fields,
        )
        return task, self.depends_on


def _tags(type: str, origin: str, result: str) -> list[str]:
    """What the card of a task says about it."""
    tags = [type[:1].upper() + type[1:]] if type in ("validation", "change request") else []
    if origin:
        tags.append(origin[:1].upper() + origin[1:])
    if result in ("approved", "rejected"):
        tags.append(result.capitalize())
    return tags


def parse_plan(text: str) -> list[Wave]:
    """The waves of the plan, each with its tasks. Empty if the text has no wave."""
    waves: list[Wave] = []
    goal_lines: list[str] = []
    task: _Builder | None = None
    in_fence = False
    # What each task says that it depends on, as it is written.
    written: dict[str, list[str] | None] = {}

    def finish_task() -> None:
        nonlocal task
        if task is not None and waves:
            built, depends_on = task.build()
            waves[-1].tasks.append(built)
            written[built.id] = depends_on
        task = None

    def finish_goal() -> None:
        if waves and not waves[-1].goal:
            waves[-1].goal = " ".join(line.strip() for line in goal_lines if line.strip())
        goal_lines.clear()

    for line in text.splitlines():
        if FENCE.match(line):
            in_fence = not in_fence
        wave = None if in_fence else WAVE.match(line)
        new_task = None if in_fence or wave else TASK.match(line)
        if wave:
            finish_task()
            finish_goal()
            waves.append(Wave(id=wave.group(1), title=wave.group(2) or f"Wave {wave.group(1)}"))
        elif new_task and waves:
            finish_task()
            finish_goal()
            task = _Builder(new_task.group(1), new_task.group(2) or f"Task {new_task.group(1)}")
        elif task is not None:
            task.line(line)
        elif waves and not waves[-1].tasks:
            # Between the wave heading and its first task: the goal.
            goal = GOAL.match(line)
            goal_lines.append(goal.group(1) if goal else line)
    finish_task()
    finish_goal()
    _resolve_dependencies(waves, written)
    return waves


def _resolve_dependencies(waves: list[Wave], written: dict[str, list[str] | None]) -> None:
    """Fill in what each task depends on:

    - what its "Depends on" line says, without the tasks that are not in the plan or itself;
    - a task without that line (a plan written before it existed) depends on every task of the
      wave before, which is how those plans were run;
    - a validation also depends on every task that comes before it in the plan: it checks them.
    """
    tasks = all_tasks(waves)
    ids = {task.id for task in tasks}
    before: list[str] = []
    for index, wave in enumerate(waves):
        previous = [task.id for task in waves[index - 1].tasks] if index else []
        for task in wave.tasks:
            explicit = written.get(task.id)
            found = previous if explicit is None else explicit
            if is_validation(waves, task):
                found = [*before, *found]
            task.depends_on = [
                item for item in dict.fromkeys(found) if item in ids and item != task.id
            ]
            before.append(task.id)


def waiting_for(waves: list[Wave], task: Task) -> list[str]:
    """The tasks that the task depends on and that are not done yet."""
    done = {item.id for item in all_tasks(waves) if item.status == "done"}
    return [item for item in task.depends_on if item not in done]


def mark_task(text: str, task_id: str, status: Literal["todo", "doing"]) -> str | None:
    """The plan with the status of one task changed. None if it has no such task."""
    lines = text.split("\n")
    start, end = None, len(lines)
    fields: dict[str, int] = {}
    in_fence = False
    for index, line in enumerate(lines):
        if FENCE.match(line):
            in_fence = not in_fence
        if in_fence:
            continue
        heading = TASK.match(line)
        if start is None:
            if heading and heading.group(1) == task_id:
                start = index
        elif heading or WAVE.match(line):
            end = index
            break
        elif match := FIELD.match(line):
            fields.setdefault(match.group(1).lower(), index)
    if start is None:
        return None
    written = f"- **Status:** {status}"
    if "status" in fields and fields["status"] < end:
        lines[fields["status"]] = written
    else:
        lines[start + 1 : start + 1] = ["", written]
    return "\n".join(lines)


def plan_version(waves: list[Wave]) -> str:
    """What the plan asks to be done, as a short code. It stays the same while the tasks are done
    (status, progress and ticked steps do not count) and changes when the plan is rewritten, so
    that an approval is only of the plan that was read."""
    content = [
        [
            wave.title,
            wave.goal,
            [
                [
                    task.id,
                    task.title,
                    task.guidance,
                    [step.text for step in task.steps],
                    task.done_when,
                    # Only when there are any, so that the plans that were approved before tasks
                    # had dependencies stay approved.
                    *([task.depends_on] if task.depends_on else []),
                ]
                for task in wave.tasks
            ],
        ]
        for wave in waves
    ]
    return hashlib.sha256(json.dumps(content, ensure_ascii=False).encode()).hexdigest()[:16]


def all_tasks(waves: list[Wave]) -> list[Task]:
    return [task for wave in waves for task in wave.tasks]


def is_validation(waves: list[Wave], task: Task) -> bool:
    """Whether the task checks the work of the others. Plans that were written before tasks had a
    type end with a wave of one task, which is that check."""
    if task.type:
        return task.type == "validation"
    if any(item.type for item in all_tasks(waves)) or len(waves) < 2:
        return False
    last = waves[-1].tasks
    return len(last) == 1 and last[0].id == task.id


def plan_summary(text: str) -> str:
    """The "Summary" section of the plan: what the flow delivers and how."""
    found: list[str] = []
    inside = False
    for line in text.splitlines():
        if line.startswith(("## ", "# ")):
            if inside:
                break
            inside = bool(SUMMARY.match(line))
        elif inside:
            found.append(line)
    return "\n".join(found).strip()


# A change that the user asked for in the code review: what to do, and the files it is about.
Change = tuple[str, list[str]]


def _title(text: str) -> str:
    """The first line of what was asked, short enough to be the title of a task."""
    first = next((line for line in text.splitlines() if line.strip(" #>*-`~\t")), "Change")
    first = " ".join(first.strip(" #>*-`~\t").replace("**", "").split())
    return first if len(first) <= 80 else f"{first[:77].rstrip()}..."


def _change_task(task_id: str, text: str, files: list[str]) -> str:
    # Quoted: nothing that the user wrote is read as a heading or a field of the plan.
    quoted = "\n".join(f"> {line}".rstrip() for line in text.strip().splitlines())
    about = ""
    if files:
        listed = "\n".join(f"- `{' '.join(path.split())}`" for path in files)
        about = f"\n\nThe request is about these files:\n\n{listed}"
    return f"""### Task {task_id}: {_title(text)}

- **Status:** todo
- **Progress:** 0%
- **Depends on:** none
- **Type:** change request

**Guidance**

The user asked for this change in the code review:

{quoted}{about}

**Steps**

- [ ] Make the requested change
- [ ] Run the checks of the project that cover it

**Done when**

- What the user asked for is in the code, and nothing else changed
- The checks of the project pass
"""


def append_changes(text: str, changes: list[Change], validation: bool) -> str:
    """The plan with one more wave, which does the changes that were asked for: one task for each
    and, with "validation", a last one that checks them."""
    number = max((int(wave.id) for wave in parse_plan(text)), default=0) + 1
    tasks = [
        _change_task(f"{number}.{index}", request, files)
        for index, (request, files) in enumerate(changes, 1)
    ]
    if validation:
        checked = ", ".join(f"{number}.{index}" for index in range(1, len(changes) + 1))
        tasks.append(f"""### Task {number}.{len(changes) + 1}: Validate the requested changes

- **Status:** todo
- **Progress:** 0%
- **Depends on:** {checked}
- **Type:** validation

**Guidance**

Check that each change that the user asked for in tasks {checked} is in the code, as asked, and
that nothing else was broken.

**Done when**

- Each requested change was verified in the code
- The checks of the project pass
""")
    wave = (
        f"## Wave {number}: Review adjustments\n\n"
        "**Goal:** The changes that were asked for in the code review are in the code.\n\n"
    )
    return f"{text.rstrip()}\n\n{wave}" + "\n".join(tasks)
