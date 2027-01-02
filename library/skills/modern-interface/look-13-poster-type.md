# 13. Poster Type
Words are the picture: one word or number as large as the window allows. **Feeling:** bold, rhythmic, sure of itself.
- **For:** events, campaigns, sport, studios, one strong number, announcements. **Not for:** long forms, many equal facts, illness, grief and other soft subjects.
- **Layout:** type from edge to edge, cut, stacked or turned by 90 degrees; small text sits in the gaps of the large letters.
- **Type:** Anton (OFL) or Big Shoulders 900 (OFL) for the giant, Hanken Grotesk 400/500 (OFL) for the rest. Urdu: Noto Nastaliq Urdu 700 as giant word is the strongest picture of all; leave 40 % of its height free below.
- **Light:** ground `#FF5B2E`, surface `#FFE8DF`, ink `#1F0A05`, quiet `#4A1C10`, accent `#1F0A05` with letters `#FFE8DF`, second `#0B3BD9` with letters `#FFFFFF`.
  Contrast: ink 6.1, quiet 4.6, letters on accent 16.1, on second 7.9. Accent on ground or surface 6.1, also as text; second 2.5, fill only, with a darker edge or a word beside it.
- **Dark:** ground `#1F0A05`, surface `#321409`, ink `#FFE8DF`, quiet `#D9A796`, accent `#FF6F45` with letters `#1F0A05`, second `#9DB7FF` with letters `#1F0A05`.
  Contrast: ink 14.4, quiet 8.0, letters on accent 6.8, on second 9.6. Accent on ground or surface 6.1, also as text; second 8.5, also as text.
- **Form:** corners 0, no lines, no shadows; whole fields of colour meet hard.
- **Motion:** 500 ms, `cubic-bezier(.8,0,.1,1)`. Signature: letters roll up line by line once; the number rolls like a counter.
- **Remembered for:** the giant fits its content: it is set by measuring, `font-size: calc(100cqi / characters / .5)`, so a longer number still fills the width.
- **Pictures:** letters are the picture; at most one cut-out photo behind or through them.
- **Dense tool:** giant number on a field at the top in 160 px height, below it a plain table on the light surface.
- **Start page:** name of the thing, date, place, button. Nothing else on the first screen.
- **Goes wrong:** large but empty words. Cure: the giant is a fact of today or the name.

Fonts are free (OFL): put the .woff2 and its licence into the project. They are on npm as `@fontsource/<name>` or `@fontsource-variable/<name>`, when this team may fetch packages; otherwise name the font first in the list of families and say in your report that the file is missing. Contrast was calculated; measure again when you change a colour.
