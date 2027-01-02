# 1. Swiss Grid
The grid is the picture: few sizes, hard alignment, one strong colour, and white space on purpose at one side. **Feeling:** clear, sure, awake.
- **For:** schedules, transport, museums, conferences, public information, price lists. **Not for:** children, comfort products, anything that must feel home-made.
- **Layout:** 12 columns, gutter 24. Words in columns 1 to 4, facts in 5 to 12, everything flush left. One item breaks the grid: a number that runs over three columns.
- **Type:** Inter Tight 500/700 for all (OFL), or Archivo (OFL) for a wider head. Sizes only 14, 20, 56, 160; letters -.04em when large. Urdu: Vazirmatn (OFL) in the same weight; Nastaliq breaks the grid.
- **Light:** ground `#F4F4F2`, surface `#FFFFFF`, ink `#111111`, quiet `#5C5C5C`, accent `#D8160D` with letters `#FFFFFF`, second `#111111` with letters `#FFFFFF`.
  Contrast: ink 17.1, quiet 6.0, letters on accent 5.1, on second 18.8. Accent on ground or surface 4.7, also as text; second 17.1, also as text.
- **Dark:** ground `#111111`, surface `#1C1C1C`, ink `#F4F4F2`, quiet `#A8A8A8`, accent `#FF5A4D` with letters `#111111`, second `#F4F4F2` with letters `#111111`.
  Contrast: ink 15.4, quiet 7.1, letters on accent 6.1, on second 17.1. Accent on ground or surface 5.5, also as text; second 15.4, also as text.
- **Form:** corners 0, no shadow. Black rules of 2 px above a group, none around it.
- **Motion:** 180 ms, `cubic-bezier(.2,0,0,1)`. Signature: on a change of month or tab the whole column slides one grid unit sideways, as a timetable board does.
- **Remembered for:** a number of 160 px or more that is the real fact of the day. It may run off the edge only if it can still be read at once and stands whole beside it as well; on a phone it is whole.
- **Pictures:** black and white photos cut to grid units; icons as plain as road signs; no decoration.
- **Dense tool:** table as wide as its facts, rule above each group, rows 36, red only for the one item that is due.
- **Start page:** headline in columns 1 to 7, the real timetable or price list on the right, one red field.
- **Goes wrong:** a small headline on a lot of white with a thin line: that is an empty template, not Swiss. Cure: double the large size.

Fonts are free (OFL): put the .woff2 and its licence into the project. They are on npm as `@fontsource/<name>` or `@fontsource-variable/<name>`, when this team may fetch packages; otherwise name the font first in the list of families and say in your report that the file is missing. Contrast was calculated; measure again when you change a colour.
