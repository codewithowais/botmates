---
title: Modern interface
about: Screens that look polished, calm and up to date, in light and dark
group: Design
icon: wand
color: violet
example: Make a page for my bakery that does not look like a template
description: "Gives a new or visibly changed screen its look: direction, type, spacing, colours by role, light and dark, depth, density and real content. Use before writing code for a page, screen, component or app that people see."
---
## 1. First see what is there

**There are screens already:** the new part must look as if it had always been there. Take their colours, letter sizes, spacing, corners, buttons and words, from the same variables or classes. Add no font, colour, shadow or effect they do not have, and leave the other parts alone, also the weak ones: name those in your report. If they have no dark version, neither does yours. Then go to step 5.

**Nothing is there, or the owner asks for a new look:** read `modern-interface/craft.md` beside this file now. It holds the fonts to choose from and how a page, a list and a form are laid out. Then go on.

## 2. Decide before any code

Modern means: clear at first sight, calm, exact, well filled, a good font, real content early, and a small smooth answer to every press. A touch of its own comes second and never costs clarity: when people would call it odd, it is wrong.

Write four lines, and put them in your report:
1. Who opens this, on what device, and the one thing they came for.
2. What stands on the first screen: the real content itself, not only a headline.
3. The touch of its own: one colour and one detail from the subject, used at two or three places. Not the uniform of its trade (food: cream paper, brown and a serif; tech: black with neon or purple; health: white with teal).
4. Font, colours and layout, one short line for each.

## 3. The system

Put the values in variables first, and use nothing beside them.

- **Font.** A page without a chosen font looks unfinished. Take a well-made current sans, see craft.md. One family is enough; headings 600 to 700.
- **Sizes.** A page: text 17 to 18, small 15, headings 28 to 36, the main one 56 to 80. A tool: text 15 to 16, small 14, headings 20 to 28. Nothing below 14. Large headings: lines 1.05, letters -0.02em. Numbers in columns: tabular-nums.
- **Space and width.** Steps 4, 8, 12, 16, 24, 32, 48, 72, 104. One content width, 1160 to 1280, and one left and right edge for everything: bar, heading, toolbar, table, footer. No half stays empty.
- **Colour.** A quiet page (white or a very light tint; for a tool white and cool neutral greys, never cream), dark ink, one confident strong colour for the main action, and on a page that sells a light tint of it for one large surface. Good, warning and bad apart from it. Text 4.5:1, borders of fields 3:1.
- **Dark** is a second set of values: a deep tinted page, higher things lighter, the strong colour lighter and softer. Follow prefers-color-scheme and set color-scheme.
- **Surfaces.** Corners 10 to 16, fields and buttons a little less, all of one height (44 to 48). A fine line or a soft wide shadow for what really lies on top. Not a box around everything.
- **Answers.** Hover, press, focus ring and open or close for everything that can be used, 120 to 200 ms.

## 4. What makes a page look old or machine-made

- System font, small letters, a narrow column in a wide empty page, everything the same size.
- A centred headline, a sentence and two buttons, then three equal cards with an icon.
- Purple to blue gradients, letters filled with a gradient, glowing blobs.
- Small capital lines above headings, middle dots between facts, numbers 01, 02, 03, a coloured edge on the left of a card.
- Emoji as icons or pictures.
- "Welcome to", "Crafted with love". Invented customers, stars, awards or numbers.

## 5. Real content

Write what this owner would say about their real things. Example names and prices look real, and your report lists them. What you do not know is not made up as a fact: no reviews, no "since 1987", no phone number, street or area; the place for it says "Your address". Try the longest name and an empty list.

## 6. Look at it and repair it, before you report

This step is part of the work, not an extra. A page that needs no server stays plain files with an index.html, without package.json: then the picture tool and "Try it" show it. Take pictures at 1280 and 390 of the whole page (a long one in parts, with `from`), and one in dark. Open them and answer in words:

- What do I see first? Can a stranger say what this is and what to do next?
- Is a part of the first screen empty? Does something end before the line it should reach? Is anything small, cut off, covered, or open that should be closed?
- Would the owner of a good shop pay for this, or is it only correct? What makes the difference?

Repair the three worst things, look again, and do that a second time if something is still wrong. Say in your report which widths and themes you saw. If you could not look, go through the last part of craft.md, and begin your report with: nobody has seen this screen yet.
