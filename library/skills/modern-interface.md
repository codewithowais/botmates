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

**Beside this file, in `modern-interface/`, read only what you need:** `choosing.md` for a new look. `system.md` for a new product, right after it. `selling.md` for a page that sells or informs. `tools.md` for lists, inboxes, dashboards, settings and charts. `phone.md` for a phone app, and for Urdu or Arabic.

## 2. A direction of its own, before any code

Modern is clear at once and sure of its own character. It may be quiet or loud: choose on purpose. A safe grey page with one accent and round boxes is no choice, and owners find it dull.

Read `choosing.md`: eighteen complete looks, from Swiss grid to Pakistani truck art. Then write these lines; they go into your report:
1. Who opens this, on what device, for which one thing, and how long: all day, some minutes, or seldom.
2. **The idea:** one real thing of the subject that only this page can have, and that shows or does something: the oven times of a bakery, the next free hour of a clinic. It is the largest thing beside the headline. The headline says in plain words what one gets.
3. **The look:** its number and name, and why it fits these people. Take its values, its signature detail and its signature movement exactly, all three: half a look is the dull page again. Where its sizes differ from those below, the look wins. Then fit the detail to the idea, so that it shows a real fact.
4. What is on the first screen at 1280 and at 375.
5. Two small joys from `joys.md`, such as the empty place and the first success.

A look the owner named, or the one of their brand, comes first; the files then help to carry it out.

## 3. What makes the difference

- **Contrast of size.** One thing is really large, the rest small and exact; in a tool that is a real number or the next thing to do. A page: main heading 64 to 104 px, on a phone 40 to 52, text 17 to 18. A tool: title 15 to 20, text 14, facts 13, never under 12 (initials in a round picture 10). Weights 400, 500 and 600; not everything bold.
- **Letters.** One family is enough, a second only for headings. Large: lines .95 to 1.05, letters -.03em, `text-wrap: balance`. Numbers: `tabular-nums`. The picture tool shows no fonts from the internet: put the font file into the project.
- **Colour** comes from the chosen look. Good, warning and bad stay apart from its accents, or, where the look has few colours, differ by form and word. Text 4.5:1, borders of fields 3:1. A yellow, lime or orange fill carries dark letters. Other shades are mixed in OKLCH.
- **Depth** is one material, the one of the look, used the same way everywhere.
- **Dark** is designed by itself, when the look has one: higher is lighter, the accent lighter and softer.
- **Buttons.** One filled in each view. The others have no border or a faint one. Delete is never a red block in a row.

Machine-made looks: a centred headline with two buttons, three equal cards with icons, glowing blobs, small capital lines over headings, a chip for every fact, a coloured edge on a card, emoji as pictures, round boxes everywhere, a tool on cream.

## 4. Real content

Write what this owner would say about their real things. Example names and prices look real; your report lists them. What you do not know is not made up: no reviews, no "since 1987", no phone number or street; the place for it says "Your address". No sentence promises a function that is not there. Try the longest name, an empty list, and a full one.

## 5. Look at it and repair it, before you report

A page that needs no server stays plain files with an index.html, without package.json: then the picture tool and "Try it" show it. Take pictures at 1280 and 375, down to the end (`from`), and one in dark. Open them and answer:

- Can I name the signature detail, and would somebody show it to a friend? Without it, it is not finished.
- What do I see first, and is it the idea? Cover the name: could this page belong to somebody else?
- Is a part of the first screen empty? In a tool: how many real rows are on it, and how much height do bars take?
- Is anything small, cut off, covered, or beside the edge it should stand on?

Repair the worst in one go and look again, twice at most. Report which widths and themes you saw. If you could not look, begin your report with: nobody has seen this screen yet.
