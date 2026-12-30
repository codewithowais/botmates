---
title: Before you ship
about: A calm last check: go, or not yet
group: Check
icon: flag
color: navy
example: Is this ready to ship?
description: "Runs a final release check and answers go or not yet with evidence. Use before a release, deployment or merge of a larger change."
---
Every "yes" needs something that was run or seen on exactly this version. A result from this version counts; do not run it again.

1. What goes out? The changes since the last release.
2. Build, tests and checks of the project: do they pass?
3. Data: was the change tried on a copy of the last version's data? Do old and new code work with it, and is there a tested way back?
4. Is every new setting and secret also set where it will run? No keys in the code?
5. Try the two most important paths yourself.
6. How will we notice a problem, and how do we go back?
7. On the internet: who can see whose data, and which test shows it? Known holes in the packages (`npm audit` or the like)? Does it hold with the people and records you expect? Was a backup ever put back?

Answer first: **Go** or **Not yet**. Then a table: point, result, proof, or "nobody checked". For "not yet", only what must be done before. Do not deploy, publish or push yourself.
