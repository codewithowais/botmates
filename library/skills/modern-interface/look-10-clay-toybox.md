# 10. Clay Toybox
Soft objects that one could pick up, in matt colours and daylight. **Feeling:** tender, tactile, funny.
- **For:** children, pets, baking, first steps with an app, wellbeing, small games. **Not for:** offices, law, tools with many rows.
- **Layout:** few large objects on one table, controls are pressed out of the same clay. 60 % empty ground.
- **Type:** Fredoka 500/600 (OFL) for heads, Nunito 600 (OFL) for text from 17. Urdu: Baloo Bhaijaan 2.
- **Light:** ground `#CFE6DC`, surface `#EAF5F0`, ink `#1F3B36`, quiet `#44605A`, accent `#C2432D` with letters `#FFFFFF`, second `#27508F` with letters `#FFFFFF`.
  Contrast: ink 9.2, quiet 5.2, letters on accent 5.0, on second 7.9. Accent on ground or surface 3.8, fill, large shape or icon only; second 6.0, also as text.
- **Dark:** ground `#17302B`, surface `#21423B`, ink `#E8F5EF`, quiet `#A9C7BE`, accent `#FFA08C` with letters `#17302B`, second `#A6C8FF` with letters `#17302B`.
  Contrast: ink 9.8, quiet 6.0, letters on accent 7.1, on second 8.2. Accent on ground or surface 5.5, also as text; second 6.4, also as text.
- **Form:** corners 28 to 40. Two inner shadows (light top left, dark bottom right) and one wide soft outer shadow in the hue of the ground, never black.
- **Motion:** 320 ms, `cubic-bezier(.3,1.5,.5,1)`. Signature: pressed clay becomes 4 % wider and 6 % lower, then returns.
- **Remembered for:** one object with a personality (a jar that fills, a loaf that rises) that shows the real value.
- **Pictures:** CSS or SVG with two lights, or rendered pictures of one series; no mix with flat icons.
- **Dense tool:** only the jar and the main button are clay; lists flat on `#EAF5F0`, rows of 52.
- **Start page:** object at 50 % of the width, one question, one button to press.
- **Goes wrong:** buttons look like the ground because shadow alone shows them. Cure: colour difference of 3:1 for every control.

Fonts are free (OFL): put the .woff2 and its licence into the project. They are on npm as `@fontsource/<name>` or `@fontsource-variable/<name>`, when this team may fetch packages; otherwise name the font first in the list of families and say in your report that the file is missing. Contrast was calculated; measure again when you change a colour.
