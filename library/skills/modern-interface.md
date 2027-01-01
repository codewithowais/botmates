---
title: Modern interface
about: Screens with a current look and a character of their own, in light and dark
group: Design
icon: wand
color: violet
example: Make a page for my bakery that does not look like a template
description: "Gives a new or visibly changed screen its look: direction, type, colour, depth, density, light and dark, real content. Use before writing code for a page, screen, component or app that people see."
---
## 1. First see what is there

**There are screens already:** the new part must look as if it had always been there. Take their variables, parts and words (a style page or `DESIGN.md` says which). Add no font, colour, shadow or effect they do not have, and leave the other parts alone, also the weak ones: name those in your report. If they have no dark version, neither does yours. Then go to step 4.

**Nothing is there, or the owner wants a new look:** steps 2 and 3.

**Beside this file, in `modern-interface/`, read only the one you need:** `system.md` for a new product, first of all. `selling.md` for a page that sells or informs. `tools.md` for lists, inboxes, dashboards, settings and charts. `phone.md` for a phone app, and for Urdu or Arabic.

## 2. A direction of its own, before any code

Modern is clear at once, exact and quiet, with one thing one remembers. It is not loud.

Write these five lines; they go into your report:
1. Who opens this, on what device, for which one thing.
2. **The idea:** one real thing of the subject that only this page can have, and that shows or does something: the oven times of a bakery, the next free hour of a clinic, a question that is being answered. It is the largest thing beside the headline. The headline itself says in plain words what one gets: no riddle, no play on words.
3. **Letters, ground, form:** choose each for these people, from the table. The first look that comes to mind is the uniform of the trade: write it down and take another.
4. **Accent:** a hue from a real thing of the subject, in a tool not the red, amber or green of its states. It stands at the main action and the idea, nowhere else.
5. What is on the first screen at 1280 and at 375.

| For | Letters | Ground and form | Its uniform, so not that |
|---|---|---|---|
| Work tool, SaaS | tight grotesk, 14 px | cool or neutral grey, corners 6 to 8, dense | indigo on white, three icon cards |
| Developers | grotesk, mono for values | sharp, corners 4 to 6, fine lines | black with neon or purple |
| Bank, law | calm sans or fine serif | much air, one deep colour, corners 4 | navy with gold |
| Clinic, care | open humanist sans, 17 px up | light, large targets, corners 12 | white with teal |
| Shop, food | a display face with character | a full colour field, large things | cream, brown and a serif |
| Children | round and heavy, 20 px up | flat bright fields, corners 24 | rainbow on everything |

## 3. What makes the difference

- **Contrast of size.** One thing is really large, the rest small and exact. A page: main heading 64 to 104 px, on a phone 40 to 52, text 17 to 18. A tool: title 15 to 20, text 14, facts 13, never under 12 (initials in a round picture 10). Weights 400, 500 and 600; not everything bold.
- **Letters.** One family is enough, a second only for headings. Large: lines .95 to 1.05, letters -.03em, `text-wrap: balance`. Numbers: `tabular-nums`. The picture tool shows no fonts from the internet: put the font file into the project.
- **Colour in OKLCH.** Greys with a breath of one hue (chroma .003 to .015), one brave accent (chroma .15 to .25), and good, warning and bad apart from it. Text 4.5:1, borders of fields 3:1. A yellow, lime or orange fill carries dark letters.
- **Depth.** Lines almost invisible (ink at 8 to 10 %), near and far shadow together only on what lies on top. Panels differ by a step of lightness, not by boxes in boxes.
- **Dark** is designed by itself: a deep tinted page, higher is lighter, lines are white at 8 %, the accent lighter and softer. A large field in the accent turns deep, or it blinds at night.
- **Buttons.** One filled in each view. The others have no border or a faint one. Delete is never a red block in a row.
- **Glass** only for a bar that content slides under. A gradient only as light on a surface. No letters filled with one.

Machine-made looks: a centred headline with two buttons, three equal cards with icons, glowing blobs, small capital lines over headings, a chip for every fact, a coloured edge on a card, emoji as pictures, round boxes everywhere, a tool on cream.

## 4. Real content

Write what this owner would say about their real things. Example names and prices look real; your report lists them. What you do not know is not made up: no reviews, no "since 1987", no phone number or street; the place for it says "Your address". No sentence promises a function that is not there. Try the longest name, an empty list, and a full one.

## 5. Look at it and repair it, before you report

A page that needs no server stays plain files with an index.html, without package.json: then the picture tool and "Try it" show it. Take pictures at 1280 and 375, down to the end (`from`), and one in dark. Open them and answer:

- What do I see first, and is it the idea? Cover the name: could this page belong to somebody else?
- Is a part of the first screen empty? In a tool: how many real rows are on it, and how much height do bars take?
- Is anything small, cut off, covered, or beside the edge it should stand on?

Repair the worst in one go and look again, twice at most. Report which widths and themes you saw. If you could not look, begin your report with: nobody has seen this screen yet.
