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
2. Choose only what helps the next change, and only in files that are yours to change.
3. After each step run the tests of this part, not all of them.
4. No new features or fixes in between. Write down bugs you find and leave them.
5. Keep public names, data formats, error texts and the order of results. If one must change, ask first.

Report what is simpler now, what you left alone, and which tests ran.
