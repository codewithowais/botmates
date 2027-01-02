# A page that sells or informs

## The first screen
It shows the thing itself. A product for work: a built piece of its real interface, in HTML and with the values of the app, in the middle of the work that matters. A shop: its things, large, with prices, ready to be taken. A service: the next free hour, ready to be pressed. Never a fake picture, never three cards that describe it.

Choose the arrangement by the idea, not always the same one:
- **Stage:** heading and action in one line of two columns on top, below it the product over the full width, cut off by the lower edge. Good for a wide interface.
- **Seven to five:** words in the narrow part, the thing in the wide part, running out at the side of the window.
- **Field:** one full colour from edge to edge, one very large word or number, the things on it.
- **List as hero:** the timetable, menu or price list itself, set very large.

The product as hero:
- Real size, 13 to 14 px letters; cut it at an edge rather than make it smaller. On a phone show one part of it at full size, such as the one conversation, not the whole window squeezed.
- One moment with tension in it, that reads in three seconds: this question came in, she takes it, 12 minutes are left. Two or three things may lie over the edge of the window (a note, the answer on its way).
- Put its styles under a class of their own: a rule of the page for `header` or `p` pulls the piece apart. No scrollbars in it.
- It is a picture for most people: `inert` and a sentence in `aria-label`. Example people are example people.

```css
.stage { position: relative; height: min(560px, 62vh); overflow: clip; border-radius: 14px 14px 0 0; background: var(--c-surface); box-shadow: var(--lift), 0 40px 120px -40px oklch(20% .05 var(--hue) / .45) }
.stage::after { content: ""; position: absolute; inset: auto 0 0; height: 96px; background: linear-gradient(transparent, var(--c-page)) }
```

## The parts after it
- Three to five parts, each with another build: the rhythm is wide, split, dense, quiet. A part needs a reason: how it works, what it replaces, the price, the way there, the questions people ask before they pay.
- **Show, in place of saying.** Each claim stands beside the small piece of interface or the thing that proves it.
- **Bento:** for four to six things of different weight, never for three equal ones. One cell is twice as large, each has its own small piece of the product, text above and piece below, cut at the edge. Cells in two or three grounds, one of them in the accent or in deep ink. A large number has its words beside it.

```css
.bento { display: grid; gap: 12px; grid-template-columns: repeat(6, 1fr); grid-auto-rows: 260px }
.bento > * { container-type: inline-size; overflow: clip; border-radius: 20px; padding: 24px; grid-column: span 2 }
.bento > .wide { grid-column: span 4 } .bento > .tall { grid-row: span 2 }
@media (max-width: 800px) { .bento { grid-template-columns: 1fr; grid-auto-rows: auto } .bento > * { grid-column: auto !important; min-height: 240px } }
```
- The last part repeats the one action, large, on a full field; in dark the deep one, not the bright one. The footer is small and holds only what is there.

## Edges and room
One content width of 1160 to 1280 and one left edge for everything that is not meant to run out. Between parts 96 to 160 px, inside a part 24 to 40. No part is half empty: a heading on the left alone beside a list on the right is a hole.

## Without photos
Use no emoji and leave no grey boxes. Letters, colour, real lists, a map of hours and the product itself carry a page. Draw only as a system: pattern and figures made of basic forms with one line and few colours, as the look says, and looked at in the picture; a single clumsy drawing of food or a person is worse than none. Say in the report where a photo would help most, and in what size.

## The one movement
One moment when it opens or along the scroll, at the idea: see motion-with-meaning. Everything can be read without it.
