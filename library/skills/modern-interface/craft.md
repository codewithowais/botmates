# Craft

Read only the parts you need.

## Fonts
- The project's own font first. Otherwise an open one: as a file in the project when you can get it (nothing is asked of Google then, it works offline, and the picture tool shows it), or from Google Fonts by a link with `display=swap`; say which in the report. Good today, for a page: Bricolage Grotesque, Schibsted Grotesk, Familjen Grotesk, Onest. For a tool: Geist, Instrument Sans, Hanken Grotesk, Figtree. Weights 400 to 700.
- The picture tool shows no fonts from the internet: name a fallback (`system-ui, sans-serif`), and leave room for headings 5% wider.
- Urdu and Arabic need their own font (Noto Nastaliq Urdu, Noto Naskh Arabic), more line height, and no letter spacing.

## Without photos
- Do not draw food, people or buildings, use no emoji, and leave no grey boxes. Real content takes the place: a panel with today's things and prices, a week with its hours, a large word on a tinted field.
- Say in the report where a photo would help most and in what size.

## A page that sells or informs
- First screen at 1280: on the left the promise in 56 to 80 px, one sentence, one main action and the useful facts; on the right, in the same height, real content to use at once, such as four things with prices and "Add". The next part already looks in at the bottom. On a phone: promise, action, then that content.
- Then what people look for, in this order: all things with prices, how it works, hours and the way there. Change the layout between parts: a full tinted band, a two-column part, a list. Items in rows or cards of 17 px and more, not tiny text in boxes.
- One main action with the same words everywhere, on a phone within reach of the thumb.

## Tools, lists and dashboards
- White and cool neutral greys, one accent for what can be pressed. No cream, no tinted cards.
- First what needs somebody now, in one strip across the full width: who is next, how many wait. Below it the list. When people add something all day, the form stands open beside the list on a wide screen, 320 px at most, so that the rows keep their room.
- State is a word with a small dot. A button stands in a row only where something is due.
- Search and filters stand on the same edges as the list.

Build every list on this pattern: one line of 52 px on a wide screen, two lines on a phone, the same HTML. Change the columns to the facts you have.

```html
<ol class="rows">
  <li class="row"><time>9:30</time><b>Ayesha Khan</b>
    <span class="more"><span>Blood pressure review</span><span class="keep">Dr. Imran Qureshi</span></span>
    <span class="state due">Waiting</span><button class="do">Mark arrived</button></li>
</ol>
<div class="bar"><button class="main">Add appointment</button></div>
```
```css
.rows { list-style: none; margin: 0; padding: 0; background: var(--surface); border: 1px solid var(--line); border-radius: 12px }
.row { display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; gap: 2px 12px; align-items: baseline; padding: 10px 16px }
.row + .row { border-top: 1px solid var(--line) }
.row time, .keep, .state, .do { white-space: nowrap; font-variant-numeric: tabular-nums }
.more { grid-area: 2 / 2; display: flex; flex-wrap: wrap; gap: 0 10px; color: var(--quiet); font-size: 14px }
.row:not(:has(.do)) .more { grid-column: 2 / -1 }
.state { grid-area: 1 / 3; justify-self: end; font-size: 14px; color: var(--quiet) }
.state::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: currentColor }
.state.due { color: var(--warn) }
.do { grid-area: 2 / 3; justify-self: end; min-height: 44px }
.bar { position: sticky; bottom: 0; padding: 12px 16px; background: var(--page); border-top: 1px solid var(--line) } .bar .main { width: 100% }
@media (min-width: 900px) {
  .row { grid-template-columns: 60px minmax(150px, 1.2fr) minmax(0, 1.2fr) 150px 96px 124px; align-items: center; min-height: 52px; padding: 5px 16px }
  .more { display: contents }
  .state, .do { grid-area: auto; justify-self: start } .do { grid-column: 6; min-height: 36px } .bar { display: none }
}
```
The bar comes last in the page, so it covers no row. A name is never cut with dots: it wraps. One action in a row; a second one, such as Cancel, opens with the row.

## Forms
- The label above the field, two short ones side by side on a wide screen. Mark what may stay empty. The button says what happens, on a phone in full width.

## Faults nobody sees in the code
- `hidden` loses against any `display` in a class: a drawer or message then stands open from the start. Put `[hidden] { display: none !important }` into the first lines of the styles.
- A flex or grid child is not narrower than its content without `min-width: 0`.
- A colour written into a rule stays light in dark: search for values outside the variables.
