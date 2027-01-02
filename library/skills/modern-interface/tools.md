# Tools: lists, inboxes, dashboards, settings

The screen belongs to the work. At 1280 by 800 all bars together take at most a quarter of the height, and a list shows ten rows or more.

## The frame
- Navigation 200 to 232 px, one step darker or lighter than the work, no line of its own needed; rows of 32 px, letters 14, icons 16 in quiet ink. The chosen row: `--c-chosen` and full ink, not the accent and not a dot as well. Rare places (log, settings) at the bottom or in the menu of the person.
- List, then work, then facts about it. Each pane scrolls by itself. The pane with facts can be closed, and is closed by itself below 1200 px.
- On a wide screen nothing is stretched to fill: a form 560 px, text 680, a table as wide as its facts.

## One bar, 48 px
- On the left where I am and one filter as a menu or up to four tabs with the number beside the word. On the right at most three actions, one of them filled; the rest in a menu with a name ("More"). Never a second row of buttons, never counts under words.
- Search is the command palette: `Ctrl K` or `Cmd K` finds people, things and actions in one field. Show the key in the field. Single keys (`E` solve, `R` reply) only outside of fields; the menu shows them beside the words, and one place switches them off. Without a keyboard no hint is seen: `@media (hover: none) { kbd { display: none } }`.
- Filters in use appear as chips below the bar; without one there is no such row.
- Ticking many: the box comes in place of the picture on hover, on focus and when one is ticked; the actions then take the place of the bar.

## Rows
Facts people compare stand in columns; a row is 36 to 44 px on one line, 56 to 64 on two in a narrow pane. In a row: who, what, the one state that asks for something, when. Nothing else, no chip for what is normal. Unread is weight 600 and a dot, read is 450. What happens in a row (hand over, later) appears on hover and focus at its end; on a phone in its menu.

```html
<li class="row new"><a href="/c/12"><b>Nadia Hussain</b><time>13:52</time>
  <span class="what">Cups arrived broken <i>The box was wet on one side</i></span><span class="due">12 min</span></a></li>
```
```css
.row a { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 1px 12px; padding: 9px 12px; border-radius: 8px; font-size: 14px; line-height: 20px }
.row a:hover { background: var(--c-hover) } .row a[aria-current] { background: var(--c-chosen) }
.row b { font-weight: 450 } .new b { font-weight: 600 }
.what { overflow: hidden; white-space: nowrap; text-overflow: ellipsis } .what i, .row time { color: var(--c-quiet); font-style: normal; font-size: 13px }
.due { color: var(--c-warn); font: 500 12px/20px var(--mono, inherit); font-variant-numeric: tabular-nums }
```
A name is not cut; a preview may be. On a phone no row is marked as open, because nothing is open beside the list. Rows need no lines between them when the hover shows where one ends; a table of numbers does.

## State
A word with a dot or a small shape, colour only for what needs somebody. At most one chip in a row.

## A conversation or record
The title in the one bar; the facts (who has it, how urgent, by when) in the pane beside, each one a value that opens a menu when pressed, without a border until hover. The answer field is two lines and grows; its tools sit inside it, at the bottom. Messages without boxes around the customer's; only your own side has a soft ground.

## Settings
Sections at the side (a menu on a phone), each with its own address, one on the screen at a time. In it rows: words on the left, the control on the right, a fine line between, one frame around the group. A switch or choice is saved at once and says so beside it; text fields have one "Save" that appears when something changed. What cannot be undone stands last, as a quiet button with red letters.

## Numbers and charts
If the look has a chart of its own (tuning scale, shapes, poster), take that for the one number that matters. All others:
- First the one number that answers "is it going well", 40 px or more, with its change and the period; then two or three smaller ones without boxes. Never seven equal boxes.
- One colour for this period, a dashed grey for the one before. Line 2 px, its ground a wash of the accent fading to nothing, three lines in the grid at most, the last point marked with its value. Bars with 3 px corners, the best or worst one in the accent, the others grey. Words at the lines, no legend for two. A table behind it for those who want it. Words are HTML under the drawing, never letters in an SVG that shrinks: on a phone they become 5 px.

## Small windows
Use the platform: `<dialog>` for what must be answered, `popover` for menus and hints (closes by itself, lies on top), placed with anchors where the browser can, otherwise in the corner of its bar.

```css
.menu { position: fixed; inset: auto; margin: 4px 0; padding: 4px; border: 0; border-radius: 10px; background: var(--c-raised); box-shadow: var(--lift); right: 16px; top: 52px }
@supports (anchor-name: --a) { .more { anchor-name: --more } .menu { position-anchor: --more; top: anchor(bottom); right: anchor(right); position-try-fallbacks: flip-block } }
```
`container-type: inline-size` on a pane lets a row follow the pane, not the window. `:has(:checked)` shows the bar for many without a script.

## Waiting, empty, done
- Waiting: the shape of the rows, in `--c-hover`, after 300 ms, with one slow light over it. Better: the old content stays, and a thin line runs on top.
- Empty: at the place of the list, one sentence and the action that fills it, set at the start of the list and not in a dashed box in the middle. For a product: one example to play with.
- Done: the thing itself answers (the row slides out, the number goes down), with "Undo" at the lower edge for some seconds, never over the title.
