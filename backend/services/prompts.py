"""The prompts that the AI providers receive.

The text of each prompt is a markdown file in backend/prompts/, so that it can be edited without
touching any code. The parts that change are written as {{name}} and are filled in here.
"""

import re
from pathlib import Path

from . import context, flows, media, memory, projects
from .plan import Task, Wave, all_tasks, is_validation, plan_summary, waiting_for

PROMPTS_FOLDER = Path(__file__).resolve().parent.parent / "prompts"
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


def _render(template_name: str, values: dict[str, str], flow_folder: Path | None = None) -> str:
    """The template with each {{name}} replaced. A name that has no value is left as it is.

    The template is read once: a {{name}} inside a value (such as a description that talks
    about templates) is text, and it is not replaced. With "flow_folder", the images that the
    values of the flow link ("media/<name>") are written with their whole path: those of the
    additional context and of the memory already are, so they do not change.
    """
    if flow_folder:
        values = {key: media.absolute_links(value, flow_folder) for key, value in values.items()}
    template = (PROMPTS_FOLDER / f"{template_name}.md").read_text(encoding="utf-8")
    return PLACEHOLDER.sub(lambda match: values.get(match.group(1), match.group(0)), template)


def _context_base(project_id: str) -> str:
    """The additional context of the project."""
    items = context.list_items(project_id)
    if not items:
        return "(The project has no additional context.)"
    folder = projects.project_context_folder(project_id)
    return "\n\n".join(
        f"### {item.name}\n\nFile: {folder / (item.id + context.EXTENSION)}\n\n"
        f"{media.absolute_links(item.content.strip(), folder)}"
        for item in items
    )


def _memory() -> str:
    """The section of the memory: the notes that every run of every project reads. Nothing when
    there are none. It ends with an empty line, so that the next section starts after it."""
    items = memory.list_memory()
    if not items:
        return ""
    folder = memory.memory_folder()
    notes = "\n\n".join(
        f"### {item.title}\n\n{media.absolute_links(item.content.strip(), folder)}"
        for item in items
    )
    return (
        "## Memory\n\n"
        "These notes were written by the user for all of their projects, and every run reads them: "
        "follow them, as the additional context above. Where a note of the additional context of "
        "this project says something different, the project's note wins.\n\n"
        f"{notes}\n\n"
    )


def _project_values(project_id: str) -> dict[str, str]:
    """What every prompt says: the project, its additional context and the memory."""
    project = projects.get_project(project_id)
    return {
        "project_name": project["name"],
        "project_folder": projects.project_code_folder(project_id),
        "project_description": project.get("description", "").strip(),
        "context_folder": str(projects.project_context_folder(project_id)),
        "context_base": _context_base(project_id),
        "memory": _memory(),
    }


def _common_values(project_id: str, flow_id: str) -> dict[str, str]:
    """What the prompts of a flow say: the project, the flow, the additional context and the
    memory."""
    flow = flows.get_flow(project_id, flow_id)
    folder = flows.flow_folder(project_id, flow_id)
    return {
        **_project_values(project_id),
        "flow_name": flow.name,
        "flow_folder": str(folder),
        "flow_description": flow.description.strip(),
        "plan_file": str(folder / flows.PLAN_FILE),
    }


def _outline(waves: list[Wave], task_id: str) -> str:
    """The whole plan in short, with where the task is."""
    blocks = []
    for wave in waves:
        lines = [f"Wave {wave.id}: {wave.title}"]
        if wave.goal:
            lines.append(f"Goal: {wave.goal}")
        for task in wave.tasks:
            mark = "your task" if task.id == task_id else task.status
            after = f" (depends on {', '.join(task.depends_on)})" if task.depends_on else ""
            lines.append(f"- [{mark}] Task {task.id}: {task.title}{after}")
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)


def _parallel(waves: list[Wave], task_id: str) -> str:
    """The tasks that other agents may be doing while this one runs: those that are "doing" now,
    and those that are not done and wait for nothing (the app may start them at any moment,
    even in the same second as this one). With what each will change, as far as the plan says."""
    blocks = []
    for task in all_tasks(waves):
        if task.id == task_id or task.status == "done":
            continue
        if task.status == "doing":
            when = "running now"
        elif not waiting_for(waves, task):
            when = "may start at any moment"
        else:
            continue
        parts = [f"### Task {task.id}: {task.title} ({when})"]
        if task.guidance:
            parts.append(task.guidance.strip())
        if task.steps:
            parts.append("\n".join(f"- {step.text}" for step in task.steps))
        blocks.append("\n\n".join(parts))
    if not blocks:
        return (
            "No other task of this plan is running or ready to start. Changes that you did not "
            "make can still come from the user or from an agent that the app starts later: they "
            "are not a reason to stop."
        )
    return "\n\n".join(blocks)


def _requirements(waves: list[Wave], task_id: str) -> str:
    """What each of the other tasks had to deliver: what a validation checks."""
    blocks = []
    for task in all_tasks(waves):
        if task.id == task_id or is_validation(waves, task):
            continue
        lines = [f"### Task {task.id}: {task.title} ({task.status})"]
        lines += [f"- {condition}" for condition in task.done_when]
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks) or "(There are no other tasks.)"


def _plan_summary(plan_file: str) -> str:
    try:
        summary = plan_summary(Path(plan_file).read_text(encoding="utf-8"))
    except OSError:
        summary = ""
    return summary or "(The plan has no summary.)"


def _task_text(task: Task) -> str:
    parts = [f"### Task {task.id}: {task.title}"]
    if task.guidance:
        parts.append(f"**Guidance**\n\n{task.guidance}")
    if task.steps:
        steps = "\n".join(f"- [{'x' if step.done else ' '}] {step.text}" for step in task.steps)
        parts.append(f"**Steps**\n\n{steps}")
    if task.done_when:
        conditions = "\n".join(f"- {condition}" for condition in task.done_when)
        parts.append(f"**Done when**\n\n{conditions}")
    return "\n\n".join(parts)


def _action_flow(project_id: str, flow_id: str) -> str:
    """The flow that an action is run on, with all of its plan: its waves and tasks."""
    values = _common_values(project_id, flow_id)
    try:
        plan = Path(values["plan_file"]).read_text(encoding="utf-8").strip()
    except OSError:
        plan = ""
    values["plan"] = plan or "(This flow has no plan yet.)"
    return _render("action-flow", values, Path(values["flow_folder"])).strip() + "\n\n"


def action_prompt(
    project_id: str, name: str, content: str, done_file: Path, flow_id: str = ""
) -> str:
    """The prompt that asks the AI to carry out an action on the project, or on one of its flows
    ("flow_id"). "done_file" is what it writes when it ends, so that the app knows."""
    values = _project_values(project_id)
    values["flow"] = _action_flow(project_id, flow_id) if flow_id else ""
    return _render(
        "action",
        {
            **values,
            "action_name": name,
            "action": content,
            "done_file": str(done_file),
        },
    )


def task_prompt(project_id: str, flow_id: str, task_id: str) -> str:
    """The prompt that asks the AI to do one task of the plan. It stands alone: what the project
    is, what was planned, where the task is in the plan and what has to be done. A task that
    validates the work has a prompt of its own."""
    waves = flows.get_flow(project_id, flow_id).waves
    tasks = all_tasks(waves)
    task = next(task for task in tasks if task.id == task_id)
    values = _common_values(project_id, flow_id)
    values |= {
        "summary": _plan_summary(values["plan_file"]),
        "outline": _outline(waves, task_id),
        "parallel": _parallel(waves, task_id),
        "task": _task_text(task),
        "task_id": task.id,
    }
    if is_validation(waves, task):
        wave = next(wave for wave in waves if task in wave.tasks)
        last = max(int(item.id.rsplit(".", 1)[-1]) for item in wave.tasks)
        return _render(
            "validate",
            {
                **values,
                "requirements": _requirements(waves, task_id),
                "wave_id": wave.id,
                "next_task_id": f"{wave.id}.{last + 1}",
            },
            Path(values["flow_folder"]),
        )
    # The task that a rework fixes: what it had to deliver.
    reworked = re.search(r"(\d+(?:\.\d+)+)", task.origin)
    original = next((item for item in tasks if reworked and item.id == reworked.group(1)), None)
    if original:
        values["task"] += (
            f"\n\n### What task {original.id} had asked for (it was not met)\n\n"
            f"{_task_text(original)}"
        )
    return _render("task", values, Path(values["flow_folder"]))


def _scope(waves: list[Wave], target: str) -> str:
    """Which part of the plan is replanned."""
    for wave in waves:
        if wave.id == target:
            return (
                f"Replan only Wave {wave.id} ({wave.title}): its goal and its tasks. Copy every "
                "other wave exactly as it is."
            )
        for task in wave.tasks:
            if task.id == target:
                return (
                    f"Replan only Task {task.id} ({task.title}). Copy every other task and wave "
                    "exactly as it is. If it has to become more than one task, add the new ones to "
                    "the same wave, after its last task, without renumbering the others."
                )
    return (
        "Change what the user asks for, and whatever that change affects. Keep the rest as it is."
    )


def plan_prompt(project_id: str, flow_id: str, feedback: str = "", target: str = "") -> str:
    """The prompt that asks the AI to split a flow into waves of tasks and to write the plan. With
    "feedback", it asks to change the plan that is there, as the user says: all of it, or only the
    wave or the task in "target"."""
    values = _common_values(project_id, flow_id)
    # The default content of the plan: the same shape for every flow.
    template = _render("plan-template", {"flow_name": values["flow_name"]})
    prompt = _render(
        "plan", {**values, "plan_template": template.strip()}, Path(values["flow_folder"])
    )
    plan_file = flows.flow_folder(project_id, flow_id) / flows.PLAN_FILE
    if not feedback or not plan_file.is_file():
        return prompt
    current = plan_file.read_text(encoding="utf-8").strip()
    scope = _scope(flows.get_flow(project_id, flow_id).waves, target)
    replan = _render(
        "replan",
        {"feedback": feedback, "current_plan": current, "scope": scope},
        Path(values["flow_folder"]),
    )
    return f"{prompt.strip()}\n\n{replan}"
