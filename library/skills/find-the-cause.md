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

1. Make it happen with the shortest exact steps. If it will not happen, collect facts instead of guessing: logs, data, versions, time. Only now and then: two at once, time zone, old data, a cache?
2. Find the first moment where something is wrong, by checking the values between the parts. If it worked before, find the change that broke it (`git log`, `git bisect` in a copy).
3. Write one theory: "X happens because Y." Test it with the smallest experiment. If it is wrong, take the experiment back before the next.
4. Look for the same mistake in other places.
5. Fix the cause, not the symptom, with a test that fails without the fix. Wrong data that the bug has already saved: say how much, and how to repair it.

After three wrong theories, stop and say what you know. Report the cause in one sentence a non-programmer understands.
