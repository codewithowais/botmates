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

- **Keyboard**: everything is reached in a sensible order; focus is seen and not hidden under a fixed bar; dialogs keep it, close with Escape and give it back.
- **Names**: every field, button and picture has one. Prefer real buttons, links and labels over roles.
- **Colour**: text at least 4.5 to 1; large text (24 px, or 18.7 px bold), borders of fields and icons 3 to 1. Nothing is said by colour alone.
- **Size**: works at 200 % zoom and 320 px width. Targets at least 24 px, or that much room around them. What is dragged also works with single clicks.
- **Movement**: what moves by itself for more than 5 seconds can be stopped. Less of it when the system asks (AAA).
- **Forms**: errors and results are announced and stand at their field. Passwords and codes can be pasted, and nothing is asked twice.

Report each problem with who it stops, where it is, the WCAG rule and the exact fix, the ones that stop somebody completely first. A scan finds only part of it: say what you tested by hand and what you did not.
