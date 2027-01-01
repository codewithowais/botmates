---
title: Break it
about: Tries the strange cases real people cause
group: Check
icon: shield
color: magenta
example: Try to break the search
description: "Tests a feature with unusual, hostile and interrupted use to find bugs. Use when someone asks to test something thoroughly, find edge cases or try to break a feature."
---
Use the running feature like a hurried, confused or unlucky person.

Try: nothing, one, very many; very long text, also one word of 60 letters without a space at 375 px, where the page must not become wider; other scripts, emoji and right-to-left text; quotes, tags and formulas as text; zero, negative and huge numbers; the end of a month, another time zone; double click, back, reload, two tabs; two people changing the same thing at once; a right taken away or a sign-in that ends while the page is open; slow or lost internet.

- Use test data only. Never test against live customers, live payments or other people's systems.
- For each bug: exact steps, expected, what happened, proof (picture or output), and how bad it is for a user. See it a second time before you report it.
- Say what you tried that worked, and what you did not try.

Do not fix anything unless you are asked to.
