# Craft

Read only the parts you need.

## Fonts
- The project's own font first. Otherwise an open one from Google Fonts by a link with `display=swap` (say so in the report), or from the project's packages if it has them. Good today, for a page: Bricolage Grotesque, Schibsted Grotesk, Familjen Grotesk, Onest. For a tool: Geist, Instrument Sans, Hanken Grotesk, Figtree. Weights 400 to 700.
- The picture tool shows no fonts from the internet. So name a fallback of similar width (`system-ui, sans-serif`), and leave room: headings may get 5% wider.
- Urdu and Arabic need their own font (Noto Nastaliq Urdu, Noto Naskh Arabic), more line height, and no letter spacing.

## Without photos
- Do not draw food, people or buildings, use no emoji, and leave no grey boxes. Real content takes the place: a panel with today's things and prices, a week with its hours, a large word on a tinted field.
- Say in the report where a photo would help most and in what size.

## A page that sells or informs
- First screen at 1280: on the left the promise in 56 to 80 px, one sentence, one main action and the useful facts; on the right, in the same height, real content to use at once, such as four things with prices and "Add". The next part already looks in at the bottom. On a phone: promise, action, then that content.
- Then what people look for, in this order: all things with prices, how it works, hours and the way there. Change the layout between parts: a full tinted band, a two-column part, a list. Items in rows or cards of 17 px and more, not tiny text in boxes.
- One main action with the same words everywhere, on a phone within reach of the thumb.

## Tools, lists and dashboards
- First what needs somebody now, in one strip across the full width: who is next, how many wait, what is late. Each of them leads to its rows. Below it the list, which fills the width.
- When people add something all day, the form stands open beside the list on a wide screen. On a phone it waits behind the main button, which stands at the top or in a bar of its own, never floating over rows.
- Rows 48 to 56 px, letters 15 to 16. The name is the strongest thing. State is a word in a soft tint; the strong colour only for what needs somebody. What can be done stands in the row.
- Search and filters stand on the same edges as the list.
- On a phone each row is two lines: time, name and state, then one or two facts, all starting at the same left edge. No label for each fact, no card for each row, eight rows on two screens. Never sideways scrolling.

## Forms
- The label above the field, fields as wide as what goes in, two short ones side by side on a wide screen. Mark what may stay empty.
- The button says what happens. On a phone full width. Native menus, radio buttons and fieldsets look like the rest.

## Faults nobody sees in the code
- `hidden` loses against any `display` in a class: a drawer or message then stands open from the start. Put `[hidden] { display: none !important }` into the first lines of the styles.
- A fixed bar covers the end of the page: give it room.
- A flex or grid child is not narrower than its content without `min-width: 0`.
- A colour written into a rule stays light in dark: search for values outside the variables.
