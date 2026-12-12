## This is a replan

There is already a plan in the plan file above. The user read it and wants it changed. Rewrite it so
that it answers what the user asks below.

### What the user wants changed

{{feedback}}

### The current plan

~~~~markdown
{{current_plan}}
~~~~

### How to replan

- {{scope}}
- A task whose status is "done" is already in the code and is not replanned: copy it exactly as
  it is, even if it is in the wave being replanned. If what the user asks changes what it did, add
  a new task for that. Every new or changed task starts with status "todo" and progress "0%".
- Keep the "Type", "Origin" and "Result" lines of the tasks that you keep.
- Every task has its "Depends on" line, as "How to plan" says. Check it again in the tasks that you
  keep: a new or changed task may change what they depend on. Do not renumber the tasks.
- The validation wave stays the last one: new waves go before it. If anything in the plan changed,
  the last validation task is to do again (status "todo", progress "0%", without a "Result" line)
  and checks the new requests too.
- Write the whole plan in a single write of the plan file, replacing it, in the same format. Do
  not edit it piece by piece: the app takes a quiet moment after a change as the end.
