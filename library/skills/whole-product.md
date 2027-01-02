---
title: Whole product
about: Takes a product from an empty folder, or from where it is, to real customers
group: Plan
icon: layers
color: blue
example: Plan a booking system for many clinics, up to the first customer
description: "Plans and finishes a whole product in phases, from an empty folder or from what is already there, up to the point where real customers can use it. Use when the request is a whole app or SaaS product, not one change."
---

# A whole product, from start to end

One request can make a screen. A product is made in phases, and each phase leaves something that works.

## Look first

1. Read what is in the folder: the README, `docs/`, the code, the tests, open TODOs. Start the app and run the tests. Write down what is really there, not what a document claims.
2. If there is a plan already, go on from it. Keep decisions that work. Change one only with a reason you write down.
3. Say in three sentences who uses the product, what they do in it every day, and what makes it better than what they use now. If this is not clear from the request, choose the most likely and write it down as a choice.

## The order that works

1. **The ground.** The data and what keeps customers apart, sign-in, rights, the frame of the pages, example data, one command that starts everything, tests. And the design system: values, parts with their states and one page that shows them, before the first screen, by the UX designer (`modern-interface/system.md` beside this file); every later screen is put together from it. Nothing is built on it before it was reviewed.
2. **The one thing people come for,** from the first click to the result, before anything beside it.
3. **What makes it complete:** work in the background, messages, search, files, settings, reports, connections to other services.
4. **The business:** plans and limits, payments behind a port with a local stand-in, help for the people who run it.
5. **Running it:** backups that were restored once, logs, health, load, how to deploy, how to go back.
6. **Other devices,** if people need it there. A page that works well on a phone comes first; an app of its own needs a reason.

A phase is what a team can build, review and test in one go: one clear result that somebody can use, five to twelve checks, no "and also". Three to eight phases are usual. What belongs together stays together: a table, its rights and its tests are never in two phases.

## Choose boring technology

- One codebase and one database until a number says otherwise. A second service, a queue server or a cache needs a reason in the plan. A queue in the database is enough for most products, and a change and its job are saved together.
- What the project uses already wins. Otherwise choose what is well known, kept up to date and runs on the owner's computer with one command.
- Ask for versions, licences and install scripts of all packages in one call of BotMates' tool mcp__app__packages. `npm view` needs the internet, which a sandbox stops, unless your start words say that the owner lets the team fetch from npm.
- Name every package of the whole plan in the first phase and install them there, so the owner is asked once.
- Agents may work in a sandbox where a database server such as Postgres cannot start. Say in the plan how it is started, as a command for the owner, and let every test make and drop a database of its own.

## What "ready for real customers" means

Go through this list when you plan and again at the end. For each line: which phase does it, or why it is not needed here.

- **Apart:** customers cannot see, count or guess each other's data. Two locks, and a test that turns red when one is taken out.
- **Sign-in:** passwords stored safely, limits against guessing, a second step, forgotten password, ending other sessions, invitations.
- **Rights:** roles checked on the server for every route, from one table.
- **Hostile input:** text, files, addresses and messages from outside.
- **Nothing is lost:** changes and their jobs together, jobs that may run twice, a list of what failed, a way back after a mistake.
- **Who did what:** a log nobody can change.
- **Privacy:** export and deletion of a customer's data, how long things are kept, no private content in logs.
- **People:** first use, empty, loading, error and no-rights states, phone, keyboard, light and dark, plain words. All screens looked at side by side every third phase and at the end (`design-check/new-look.md`), so that they belong together.
- **Speed:** measured with many customers and a lot of data, with the numbers written down.
- **Running it:** health check, logs with a request number, settings explained, start refused with example secrets, deploy and rollback written down and tried.
- **Honest limits:** what is not done, not tested or needs an account, a key or a lawyer. A stand-in is called a stand-in.

## The files that carry it

- `docs/product/PLAN.md`: who it is for, how it is built, rules that are never broken, the phases.
- `README.md`: what it is in two sentences, then **real pictures of the app as it is now** (wide and phone, with example data, in `docs/screenshots/`), how to start it, how to test it. When a phase changes how the main screens look, whoever tested them puts the new pictures in place of the old ones.
- `docs/product/PROGRESS.md`: after each phase what works, how it was checked, what was decided, what is weak. Short: whoever goes on reads only this and the plan.

## Finish a phase

Run everything that worked before, not only what is new. Upgrade a database that holds data of the phase before. Take out what is half done. Write the progress file.
