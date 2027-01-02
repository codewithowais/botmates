---
title: Motion with meaning
about: Small movements that show what happened, and nothing that is only in the way
group: Design
icon: spark
color: pink
example: Let the new appointment arrive in the list so that I see it
description: "Decides where a screen should move, how long and how, with code for view transitions and scrolling, and where it should stand still. Use when adding animations, transitions, hover effects or loading movements."
---
A movement answers one of these, or is left out: where did this come from, where did it go, did my press count, is it still working?

1. **Choose few.** In a tool: the answer to a press, things that open and close, an item that joins or leaves a list. On a page that sells: one well-made moment when it opens or at its one idea. Not every section that fades in while scrolling; that only makes people wait.
2. **Short.** Answer to a press 80 to 120 ms, small things 150 to 200, a panel or dialog 200 to 300. Leaving is faster than coming. What people see fifty times a day is nearly instant.
3. **Natural.** Coming in slows down at the end: `cubic-bezier(.2, .8, .2, 1)`. A small way, 4 to 12 px, from the place where it was pressed. No bouncing in what people use all day, unless the look says so. Parts that belong together move together, at most 40 ms apart, not beyond six.
4. **Light.** Move only transform and opacity. Give the size of things before they load.
5. **Never in the way.** People can press at once and can interrupt it. Content is there without scripts and without the movement; a picture of the page is never empty. Nothing runs for ever except a sign that work goes on.
6. **Calm for those who asked for it.** With `prefers-reduced-motion: reduce` nothing flies or grows; a short fade or nothing takes its place, and the information stays.

## Code to begin with
Everything that moves stands in `@media (prefers-reduced-motion: no-preference)`; then nothing has to be switched off.

```css
@media (prefers-reduced-motion: no-preference) {
  button { transition: background 120ms, scale 80ms } button:active { scale: .98 }
  /* from a list to its record and back, between real pages */
  @view-transition { navigation: auto }
  ::view-transition-group(*) { animation-duration: 220ms; animation-timing-function: cubic-bezier(.2, .8, .2, 1) }
  /* along the scroll, for the one idea: it ends in its finished state */
  @supports (animation-timeline: view()) {
    .idea { animation: settle linear both; animation-timeline: view(); animation-range: entry 0% cover 35% }
    @keyframes settle { from { transform: translateY(40px) scale(.96) } }
  }
}
```
- In one page: `const go = () => render(next); document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(go) : go()`. Only the one thing that travels gets a `view-transition-name`, and each name stands on the page once; give rows one only while a list changes its order. Not for what people do all day, such as opening the next message.
- What is on the first screen does not hang on the scroll: it would stand there half done. It gets one movement when the page opens, 400 to 700 ms.
- Never begin from `opacity: 0` along the scroll: what has not been scrolled to is then empty in a picture, on paper and for a search engine.
- A number may count up once when it is the idea; it stands there finished in the HTML.
- Each look has one movement of its own. Small joys: `modern-interface/joys.md`.
- A large success (first sale, all done) may have one second of its own. A usual "Saved" has a word and a tick.
