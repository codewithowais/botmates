# Craft: fonts, pictures, tables, forms and charts

Read only the parts you need.

## Fonts
- The project's own font first. For a new look choose one that fits the subject, not the one every page has (Inter, Roboto, Poppins, Montserrat, Playfair).
- A font must reach the reader. System fonts differ between a Mac and an Android phone, so a page with character needs a font file: one the project may ship, or an open one by a link from a font service with `display=swap`. Say in the report that it is loaded from there. One family with two or three weights is enough.
- Always name a fallback of similar width, and look at the page once with it: without internet it must still hold.
- Urdu, Arabic and Hebrew need a font of their own, more line height (Nastaliq about 2) and no letter spacing.

## Pictures
- Real photos of the owner first. Without any: do not draw food, people or buildings with shapes, and use no emoji; it looks like a toy. Let large letters, the prices, a field of colour or a simple pattern from the subject carry the page.
- Do not leave grey boxes that wait for a photo. Make the page whole without one, and say in the report where a photo would help most and in what size.
- Icons only where they are faster than the word, all from one set, one line width. In a list of texts they are noise.

## A page that sells or informs
- The first screen answers: what is it, for whom, where or when, and what can I do now. The next section already looks in at the bottom.
- One main action, with the same words everywhere ("Order on WhatsApp"). On a phone it stays within reach of the thumb.
- Change the rhythm: a tight part after an airy one, a full-width part after a narrow one. Two or three kinds of layout, not one repeated and not six.
- For a local business the useful things are the design: opening hours, today's things with prices, the way there, how to order.

## Tools, lists and dashboards
- The first thing on the screen is the work itself: today's list, not four large number cards. Numbers that nobody acts on go away or become one quiet line.
- Rows 36 to 44 px high with a mouse, 48 with a finger. Text on the left, numbers on the right in tabular figures, one line between rows, no zebra and no box around every cell. The head stays when the list scrolls.
- The name is the strongest thing in a row, the rest quieter. State is a word with a small mark, in few colours: only what needs somebody gets a strong one.
- What can be done with a row stands in the row. Search and filters stand directly above the list they change.
- Toolbar, table and heading share the same left and right edge.
- When people add something all day, the form stands open beside the list on a wide screen. Only on a phone it waits behind a button.
- On a phone a wide table becomes a list with rows of two or three lines: time, name and state on the first, one or two facts on the second, without labels. Not a card with a label for each column: eight rows should fit on two screens. Never make people scroll sideways.

## Forms
- One column, the label above the field, in reading size. Fields as wide as what goes in: a date is short.
- Group by what people think about, with a heading only when there are several groups. Mark what may stay empty, not every star.
- The button says what happens ("Book appointment"), stands in line with the fields and is as wide as its words need; on a phone full width.
- Give fields, menus, checkboxes and buttons one height, one corner and one focus ring. A native menu beside styled fields must match them.

## Charts
- Say the finding in the title. One colour for the thing that matters, grey for the others. Write names at the lines instead of a legend. Few grid lines, a zero line for bars.

## States and small things
- Buttons and links: usual, hover, pressed, focus from the keyboard, off, busy. A ring of 2 px with a gap that is seen on every background.
- `text-wrap: balance` for headings and `pretty` for text. Numbers with units do not break apart.
- Nothing jumps when data comes: keep its place.
- Check 390 px: no sideways scrolling, targets of 44 px, headings that still look chosen and not just smaller.

## Faults nobody sees in the code
- `hidden` loses against any `display` in a class: a drawer, dialog or message then stands open from the start. Put `[hidden] { display: none !important }` into the first lines of the styles, and go through every element that starts hidden.
- A fixed bar covers the last lines of the page or an open panel: give the page room at the end.
- A flex or grid child does not get narrower than its content: `min-width: 0` for the one with long text.
- `width: max-content` or a maximum on a table while its toolbar has none.
- A colour written directly into a rule stays light in dark: search the styles for values outside the variables. Native fieldsets, menus and radio buttons keep the system's look until you style them.
