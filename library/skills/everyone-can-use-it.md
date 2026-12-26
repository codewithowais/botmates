---
title: Everyone can use it
about: Finds what stops people with a keyboard or screen reader
group: Design
icon: check
color: green
example: Check the sign-up form for accessibility
description: "Audits a page or component for accessibility against WCAG 2.2 AA. Use when someone asks about accessibility, contrast, keyboard use or screen readers."
---
Test the running page where possible, then read the code.

- **Keyboard**: reach and use everything in a sensible order, see where the focus is, never get stuck, leave dialogs with Escape.
- **Names**: every field, button and picture has a name a screen reader can say. Prefer real buttons, links and labels over roles.
- **Colour**: text at least 4.5 to 1, large text and controls 3 to 1. Nothing is said by colour alone.
- **Size and movement**: works at 200 % zoom and 320 px width; targets at least 24 px; movement stops when the system asks for less.
- **Changes**: errors and results are announced and are next to their field.

Report each problem with who it stops, where it is, the WCAG rule and the exact fix. Order them by how many people cannot go on. An automatic scan finds only part of it, so say what you tested by hand and what you did not.
