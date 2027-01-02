# Phone, and Urdu or Arabic

## Phone first
- Title small in the bar, content at once. Not more than 120 px before the first thing. The work in the middle, the action where the thumb is.
- **Bottom bar** with three to five places, icon 24 and word 11 to 12, 56 px and the room below it: `padding-bottom: env(safe-area-inset-bottom)`, with `viewport-fit=cover`. More places go behind "More". In a single record the bar goes, and the action of the record takes its place.
- **Sheet** in place of a menu or dialog: from below, corners 20, a grip, at most 85 % high, closed by pulling, by Escape and by a button. What is chosen often stands first.
- Rows 56 to 72 px, targets 44, letters 16 to 17 in text and fields. Swiping a row is a short cut; the same action is in its menu.
- `100dvh` and not `100vh`; the keyboard does not cover the field or its button.
- An app made for iPhone and Android uses the parts of the system for lists, switches, going back and sheets, and puts its character into colour, letters, numbers and the first screen.

```html
<button popovertarget="more">More</button>
<div popover id="more" class="sheet">…</div>
```
```css
.sheet { position: fixed; inset: auto 0 0; width: 100%; max-height: 85dvh; margin: 0; border: 0; border-radius: 20px 20px 0 0; padding: 12px 16px calc(16px + env(safe-area-inset-bottom)); background: var(--c-raised); translate: 0 100%; transition: translate 260ms cubic-bezier(.2, .8, .2, 1), display 260ms allow-discrete, overlay 260ms allow-discrete }
.sheet:popover-open { translate: 0 0; @starting-style { translate: 0 100% } }
.sheet::backdrop { background: oklch(15% .02 250 / .4) }
```

## Urdu and Arabic
- `lang="ur" dir="rtl"`; in styles only start and end (`margin-inline`, `inset-inline-start`, `text-align: start`). Arrows that mean "next" turn, clocks and logos do not. Numbers, codes and phone numbers stay left to right in `<bdi>`. Start and end follow the direction of the element itself: a large number with `direction: ltr`, or an Urdu word on an English page, lands on the wrong side. Give the direction to what stands inside and the side to the block around it.
- Fonts: the one the look names for Urdu, in headings and labels; Noto Nastaliq Urdu for Urdu text that people read, and when the look names none; Noto Naskh Arabic or Vazirmatn for Arabic and for small labels. Never slanted, never with letter-spacing, no weight the font does not have.
- **Nastaliq is tall:** lines 2.1 in text, 1.8 to 2 in headings, and room above and below in everything that cuts (`overflow`, `line-clamp`, buttons): `padding-block: .35em`. A size that looks the same as the Latin letters is about 1.1 times larger. Look at ک, ی and ے at the edge in the picture.
- Very large it is the strongest picture a page can have: one true word, without effects. Its last letter may sweep far to the left and down, out of its box: nothing stands there, and nothing cuts it.
- Two languages beside each other: each in its own line with its own direction, not mixed in one.
