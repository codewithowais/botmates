---
title: Motion with meaning
about: Small movements that show what happened, and nothing that is only in the way
group: Design
icon: spark
color: pink
example: Let the new appointment arrive in the list so that I see it
description: "Decides where a screen should move, how long and how, and where it should stand still. Use when adding animations, transitions, hover effects or loading movements."
---
A movement must answer one of these: where did this come from, where did it go, did my press count, is it still working? If it answers none, leave it out.

1. **Choose few.** In a tool: the answer to a press, things that open and close, an item that joins or leaves a list. On a page that sells: one well-made moment when it opens or at its one idea. Not every section that fades in while scrolling; that only makes people wait.
2. **Short.** Answer to a press 80 to 120 ms, small things 150 to 200, a panel or dialog 200 to 300. Leaving is faster than coming. What people see fifty times a day is nearly instant.
3. **Natural.** Coming in slows down at the end: `cubic-bezier(.2, .8, .2, 1)`. A small way, 4 to 12 px, from the place where it was pressed. No bouncing in serious tools. Parts that belong together move together; at most 40 ms between items, and not beyond six.
4. **Light.** Move only transform and opacity. Give the size of things before they load. For a list that changes its order, use what the project already has, or the View Transitions of the browser with a plain change as the fallback.
5. **Never in the way.** People can press at once and can interrupt it. Content is there without scripts and without the movement; a picture of the page is never empty. Nothing runs for ever except a sign that work goes on.
6. **Calm for those who asked for it.** With `prefers-reduced-motion: reduce` nothing flies or grows; a short fade or nothing takes its place, and the information stays.

Try it three times in a row. If you wait for it the third time, it is too long.
