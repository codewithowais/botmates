---
title: Tidy safely
about: Cleans up code without changing what it does
group: Build
icon: layout
color: sky
example: Clean up src/cart.js without changing what it does
description: "Refactors code in small safe steps while behaviour stays the same. Use when someone asks to clean up, simplify or restructure code."
---
The behaviour before and after must be the same.

1. Find the tests for this part and run them. If there are none, first write a few that record what the code does now, also the odd cases.
2. List what is hard about the code: names, double code, long functions, tangled parts. Choose only what helps the next change.
3. Make one small change, run the tests, then the next one.
4. Do not mix in new features or fixes. Write down bugs you find and leave them.
5. Keep public names and data formats. If one must change, ask first.
6. At the end, read the whole diff and take back every line that does not help.

Report what is simpler now, what you left alone, and which tests ran.
