---
title: Find the cause
about: Tracks a bug to its real reason before touching code
group: Build
icon: search
color: red
example: Find out why the cart total is sometimes wrong
description: "Investigates a bug step by step to its root cause before any fix. Use when something is broken, flaky or behaves unexpectedly."
---
Do not change code until you can explain the bug.

1. Make it happen. Write the shortest exact steps, what you expected and what you got. If it will not happen, collect facts instead of guessing: logs, data, versions, time.
2. Find the first moment where something is wrong, by checking the values between the parts.
3. Look at what changed recently and at similar code that works.
4. Write one theory: "X happens because Y." Test it with the smallest experiment. If it is wrong, take back the experiment and write a new one.
5. When the cause is certain, look for the same mistake in other places.
6. Fix the cause, not the symptom, with a test that fails without the fix.

After three wrong theories, stop and tell the owner what you know. Report the cause in one sentence a non-programmer understands.
