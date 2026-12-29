---
title: Before you ship
about: A calm last check: go, or not yet
group: Check
icon: flag
color: navy
example: Is this ready to ship?
description: "Runs a final release check and answers go or not yet with evidence. Use before a release, deployment or merge of a larger change."
---
Check, do not assume. Every "yes" needs something you ran or saw.

1. What exactly goes out? List the changes since the last release.
2. Do the build, the tests and the checks this project has pass right now?
3. Data changes: do old and new version work together, and is there a tested way back?
4. Settings and secrets: is everything new also set where it will run? No keys in the code?
5. Try the two most important user paths yourself.
6. How will we notice a problem, and how do we go back?
7. An app on the internet that other people use: who can see whose data, and which test shows it? Known holes in the packages (`npm audit` or the like)? How does it behave with the number of people and records you expect? Was a backup ever put back? Say plainly which of these nobody checked.

Answer first: **Go** or **Not yet**. Then a table: point, result, proof. For "not yet", list only what must be done before. Do not deploy, publish or push yourself.
