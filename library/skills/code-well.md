---
title: Code well
about: Writes code that is right, safe and easy to change
group: Build
icon: check
color: mint
example: Add an order export to the admin page, and code it well
description: "The traps that reviews find again and again: data, server, queues, screens. Use when you write or review more than a few lines of code."
---
The project's own way comes first: write as two neighbouring files do.

**Every change**
1. Say in one line what must be true afterwards. That line becomes the test.
2. Decide what happens with nothing, one, very many, the same thing twice, and a wrong value.
3. Every text (button, e-mail, help) promises only what the code does. Nothing behind it: take the sentence out.

**Server and data**
- **Rights** count for this very record, at each request. When somebody loses one, the same change settles all that hangs on it: work assigned to them, sessions, links, waiting jobs.
- **Two at once.** A check and the write that relies on it are one step: the condition inside the write (then count the changed rows), a unique rule, or the row locked first. A transaction alone does not help. Test it with two calls at the same moment.
- **What goes out** (answers, e-mails, exports, logs) is built from named fields, never from the whole record. Internal notes go only to those who may read them in the app now.
- **Limits** by address: of IPv6 count the first 64 bits, not all; `::ffff:1.2.3.4` is an IPv4 address. Against guessing, count the account too.
- **Structure.** A change works with the old code and with the rows that are there: add empty, fill, then require. Try it on a filled database of the last version, its example data included.
- Money in whole small units. A moment in UTC; an appointment keeps its time zone too. Long lists are paged in an order that ends with a unique field.

**Queues and other services**
- A job is saved in the same transaction as its change, and looks up state and rights again when it runs. Running twice changes nothing.
- No call to another service inside a transaction. Each has a time limit; a retry waits longer and stops at some point, and somebody sees what failed.

**Screens**
- State in one place. A late answer never replaces a newer one. Timers and listeners are cleaned up.
- Loading, empty and error states, very long content, keyboard, phone. One word of 60 letters must not make the page wider than a phone: `overflow-wrap: anywhere` on what people write, `min-width: 0` on its flex or grid parents.
