---
title: Code well
about: Writes code that is right, safe and easy to change
group: Build
icon: check
color: mint
example: Add an order export to the admin page, and code it well
description: "Good coding practice for each part of an app: data, server, screens, queues, tests. Use when you write or change code that is more than a few lines, or when you review it."
---
The project's own way always comes first. Look at two neighbouring files and write as they do. Then use only the part below that fits your change.

**Every change**
1. Say in one line what must be true afterwards. That line becomes the test.
2. Name things by what they mean. One function does one thing. Leave early instead of nesting deeply.
3. Look for a helper before you write one. Copying something twice is fine, a third time make it shared.
4. Decide what happens with nothing, one, very many, the same thing twice, and a wrong value.
5. An error is handled where something can be done about it. Never swallow one. The user reads what to do, the log says why.
6. Remove what your change leaves unused. Comments say why, not what.

**Server and data**
- Check every input at the edge, also from your own screens. Check on the server who may do this, for this very record.
- No question to the database inside a loop. Ask only for the fields you need, page long lists, and add an index for a new way of searching.
- Changes that belong together go into one transaction. Money is counted in whole small units, never in floating point. Times are saved in UTC.
- A change of the data structure works with the old code and the new code for a while, and can be taken back.
- No key, password or personal data in code, logs or error messages.

**Queues and other services**
- The same job may come twice: the second time changes nothing.
- Each call has a time limit, and a retry waits longer each time and stops at some point. Say what happens to work that never succeeds.

**Screens**
- Show loading, empty, error and very long content. A button that works is disabled meanwhile.
- Keep state in one place and work out the rest from it. Clean up timers and listeners.
- Everything works with the keyboard and on a phone.

**Before you report**
Read your diff once as a stranger would. For each line: is it needed, is it right, would a test notice if it broke?
