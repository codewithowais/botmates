---
title: Modern interface
about: Screens with a look of their own that fits the subject, in light and dark
group: Design
icon: wand
color: violet
example: Make a page for my bakery that does not look like a template
description: "Gives a new or visibly changed screen its look: direction, type, spacing, colours by role, light and dark, depth, density and real content. Use before writing code for a page, screen, component or app that people see."
---
## 1. First see what is there

Look for screens, style files, a design system or a brand in the project.

**There are screens already:** the new part must look as if it had always been there. Take their colours, letter sizes, spacing, corners, buttons and words, from the same variables or classes. Add no font, colour, shadow or effect they do not have, and leave the other parts alone, also the weak ones: name those in your report. If they have no dark version, neither does yours. Then go to step 5.

**Nothing is there, or the owner asks for a new look:** go on with step 2.

## 2. Choose a direction before any code

Write these five lines for yourself, and put them in your report:

1. Who opens this, on what device, and the one thing they came for.
2. Three things you could touch in the world of this subject: a material, a sign, a paper, a tool. The look comes from there.
3. The one idea people will remember, something they could tell a friend: "the opening hours are a big clock", "the menu hangs there like a price board". Spend the boldness there and keep the rest quiet.
4. Letters, colours and layout, one short line for each.
5. The test: would these lines also fit another business? Then they say nothing. Write them again.

A page that sells may be loud. A tool that people use all day is calm: its beauty is order, exact lines and fast reading. No hero, no slogans, no decoration in a tool.

## 3. Build a small system, then the page

Put the values in variables first, and use nothing beside them.

- **Letters.** Two roles at most: one voice for headings, one for reading and numbers. Real steps between sizes: on a page about 15, 18, 24, 40, 72; in a tool about 13, 14, 16, 20, 28. Large headings get tight lines (1 to 1.1) and slightly tighter letters, reading text 1.5 and 45 to 75 letters in a line. Numbers in columns: tabular-nums.
- **Space.** Steps such as 4, 8, 12, 16, 24, 40, 64, 104. What belongs together stands close; the gap to the next group is at least twice as large. Sections need not all have the same height or the same layout.
- **Colour has a job:** page, surface, text, quiet text, line, main action, text on it, good, warning, bad. One strong colour, for what can be pressed or for the one idea, not for both and everything. Greys lean a little towards it. Text 4.5:1, borders of fields and icons 3:1, in both themes.
- **Dark is a second set of values,** not the first one turned round: a deep tinted page, not black; what lies higher is lighter; the strong colour a little lighter and softer; hardly any shadows. Follow prefers-color-scheme and set color-scheme, so that fields and scroll bars follow too.
- **Depth.** Choose one way to part things: a line, a tone or a shadow. Not all three on one box.
- **Corners.** One small set. What lies inside has smaller corners than what it lies in.

For a whole page or app read `modern-interface/craft.md` beside this file too: fonts, pictures, tables, forms and charts.

## 4. What makes a page look machine-made

If two of these are in your page, the direction is missing. Go back to step 2 instead of painting over it.

- A centred headline, a grey sentence and two buttons, then three equal cards with an icon on top. Let the content choose the shape: a list, a table, a timeline, one large thing beside two small ones.
- A purple to blue gradient, letters filled with a gradient, blurred glowing blobs, glass for no reason.
- The other uniform: cream paper, an elegant serif with one word in italics, and a terracotta accent. Or nearly black with one neon colour. Take them only if the subject itself is like that.
- A small line in spaced capitals above every heading. A pill with a dot. Numbers 01, 02, 03 on things that have no order.
- Emoji as icons or pictures. A thick coloured edge on the left of a card. An arrow behind every button.
- Everything in a rounded box with a border and a shadow. Most things need only space around them.
- "Welcome to", "Crafted with love", "Elevate your day". Invented customers, stars, awards or numbers.

## 5. Real content

Write the words this owner would say, about their real things, in the language of the people who come. Names, prices and dates that are examples look real, and your report lists them. A fact you do not know is not made up as a fact: no reviews, no "since 1987", no phone number that might be somebody's. Try the longest name, an empty list and twelve lines instead of three.

## 6. Look at it, then repair it

Code cannot be judged by reading. Take pictures at 1280 and 390 wide with whatever is there (the picture tool of BotMates for a plain page, a browser otherwise), and open them.

Ask: What do I see first, and is it the right thing? Does the first screen show what this is for? Where is a hole, a crowd, a line break in a bad place, something cut off or not in line? Is anything from step 4 in it? Does it still have the idea of step 2?

Repair the three worst things and look once more. Two rounds are enough. Say in your report which widths and themes you looked at.
