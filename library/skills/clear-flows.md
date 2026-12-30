---
title: Clear flows
about: People get through the main task without thinking, also when something goes wrong
group: Design
icon: flow
color: teal
example: Make booking an appointment easy, also on a phone
description: "Designs how people get through a screen: main task first, forms, empty, loading and error states, wording, phone, keyboard and right-to-left. Use when planning or building a form, a list, several steps, sign-in, checkout or any screen people work with."
---
An existing product keeps its ways: same place, same words.

## The path
1. Say in one sentence who comes, what they want done and what they know already. Count the steps, then take out each one that only helps the program.
2. The main task is on the first screen and needs no menu. One main button in each view. What is rarely needed goes behind a plain word, not away.
3. Ask only what is needed now. Fill in what is known or usual: today, the last choice, the only possible answer.
4. After every action people see what happened and what is next, at the place where they pressed.
5. Prefer "Undo" to "Are you sure?". Ask first only when something is lost for good or costs money, and name it: "Delete the appointment of Ayesha Khan?"

## Forms
- Labels stay visible; an example in the field is no label. Say rules before the mistake: "11 digits, like 0300 1234567".
- Right keyboard and autofill for each field (type, inputmode, autocomplete). Accept spaces and dashes, and tidy them up yourself.
- Check when people leave a field, not at every letter. The message stands at the field, says what to do ("Choose a time after 9:00"), is tied to it for screen readers, and nothing typed is ever lost. After sending, the focus goes to the first mistake.
- While it sends, the button says so and cannot be pressed twice. When the server says no (signed out, no rights any more, changed by somebody else), say it there and keep what was typed.

## Every view has more than one state
- **Empty at the start:** what will be here, and the button that begins. **Nothing found:** what was searched, and how to get back.
- **Loading:** nothing below 300 ms, then the shape of what comes. The page does not jump.
- **Error:** what did not work, whether something was lost, and the way on. No codes, no "Oops".
- **A lot, and very long:** 200 rows, a name with 40 letters, a price with 7 digits.
- **Success:** the new thing is seen in its list, not only a message that goes away.
- **No rights:** what somebody may not do is not offered.

## Words
- Buttons say what they do: "Save changes", not "Submit" or "OK". The same word on the button, in the heading and in the message.
- Short everyday words, the important one first. No jokes in errors, no blame. Promise only what is built: "We will remind you" needs the reminder.
- Dates, money and numbers as people there write them: "Rs 1,250", "Tue 14 May, 4:30 pm".

## Phone, keyboard, other directions
- 390 px: one column, the main button within reach, targets of 44 px, letters of 16 px in fields so the phone does not zoom, nothing only on hover.
- Everything works with Tab, Enter and Escape in the order it is read. Focus is always seen, goes into a dialog and comes back. Real buttons, links, labels and tables. What is dragged also works by pressing. State is never only a colour.
- Right to left: use start and end instead of left and right in styles, turn arrows that mean "next", keep phone numbers and codes left to right, and set `dir="auto"` on what people wrote.

When you plan and do not build, hand over: the path in numbered steps, what stands on each screen in order of weight, the exact words, and each state above in one line.
