# 9. Springy Expressive
After Material 3 Expressive: colour, size and changing shapes point to what matters and answer the touch. **Feeling:** lively, modern, friendly, quick.
- **For:** daily phone apps, money for private people, habits, chat, health, students. **Not for:** bank back offices, control rooms, very formal places.
- **Layout:** one huge shaped thing in the middle, groups of rows in containers whose outer corners are 28 and inner ones 6. Main action large and near the thumb.
- **Type:** Google Sans Flex or Roboto Flex 400 to 900 (OFL), round and wide for numbers; or Gabarito (OFL). Urdu: Baloo Bhaijaan 2 (OFL).
- **Light:** ground `#FFDCE8`, surface `#FFF5F8`, ink `#3A0A22`, quiet `#7A3F58`, accent `#A3124F` with letters `#FFFFFF`, second `#CDEB3B` with letters `#3A0A22`.
  Contrast: ink 13.3, quiet 6.2, letters on accent 7.6, on second 12.4. Accent on ground or surface 6.0, also as text; second 1.0, fill only, with a darker edge or a word beside it.
- **Dark:** ground `#240A17`, surface `#37142A`, ink `#FFE3EE`, quiet `#D9A5BC`, accent `#FF8FB8` with letters `#3A0A22`, second `#D4F24A` with letters `#240A17`.
  Contrast: ink 13.4, quiet 7.7, letters on accent 7.9, on second 14.6. Accent on ground or surface 7.6, also as text; second 12.8, also as text.
- **Form:** shapes with 4 to 12 soft petals, pills, circles, soft squares; flat colour, no shadow. Three tones of the main hue and one contrary colour.
- **Motion:** spring of 450 ms, overshoot up to 8 %, as CSS `linear()`. Signature: a shape changes its number of petals or grows when its value changes.
- **Remembered for:** data as shapes: size is the amount, form is the kind.
- **Pictures:** shapes carry simple filled icons; photos cut into the same shapes.
- **Dense tool:** rows of 48, shape 28 px at the start of a row, spring only on the changed value, 200 ms.
- **Start page:** the app's hero shape, 60 % of the height, reacts to the first tap of the visitor.
- **Goes wrong:** everything bounces, icons without words. Cure: one moving thing for each action, words stay, known patterns stay.

Fonts are free (OFL): put the .woff2 and its licence into the project. They are on npm as `@fontsource/<name>` or `@fontsource-variable/<name>`, when this team may fetch packages; otherwise name the font first in the list of families and say in your report that the file is missing. Contrast was calculated; measure again when you change a colour.
