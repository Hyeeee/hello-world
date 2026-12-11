# Dry run · December 7, 2026

## How it went

About four classmates played Atmos version 2 in the workshop. I gave a short explanation of how it works before they started, so this was not a test of whether a first-time visitor can find the first action.

No cards were written for my project. What follows is what I saw and heard while they played, written down afterwards from memory. Where I give someone's words, they are close to what was said, not exact quotes.

## What people did and said

- Nobody got stuck on what to do. That is probably because I explained it first.
- Many people were curious about the garden itself: how it grows and why it looks the way it does.
- Several people said it feels like a journal and also like a mini game.
- Several people said it was cute.
- Bruno said it feels like Animal Crossing. That was my reference from the start, so it was good to hear that it came through without me saying it.

## What people asked for

- **A guide for how each city looks.** The garden's colours and the skyline change with the city. People did not need every city designed by hand, but wanted a clear rule for how particular cities are shown.
- **Local plants (Fan).** Plants in the garden that are known in, or grow in, each city.
- **Simpler menus (Bruno).** The panels behind the top navigation (Days, Neighbors, Me) feel busy and hard to take in. I agree: they hold too much at once.

## The one change

**Simplify the menu panels.**

Why this one: it came from the instructor, I agreed with it as soon as I heard it, and it affects every visit, not only people who look closely at a city. The garden is meant to be the main thing on screen. Busy panels pull attention away from it, which is the opposite of the choice the whole project is built on (doing in the garden, not reading panels).

### What changed

Each panel now does one job, and anything extra moved behind a small tab.

- **Days:** the calendar on the left, the selected day on the right (today by default). Removed the “this week” card, which repeated the week view, and the “recent entries” list, which repeated the calendar.
- **Neighbors:** two tabs, Gardens and Friends. Gardens is a list of people; pick one to see their latest entries and a Visit button. Removed the Same sky / Everyone / Near me filters and the long hint.
- **Me:** the four stat cards became one line under your name. Character, Account and Settings are three tabs instead of one long page.

Before:

![Menus before](img/menus-before.jpg)

After:

![Menus after](img/menus-after.jpg)

### Pull requests

- **#2 (mine): Simplify the Days, Neighbors and Me panels.** Made on a branch, read in Files changed, merged.
- **#1 (Bruno): Smoother garden, reuse one renderer.** A performance change with no design changes. Tested first by visiting three neighbours and coming back and by changing city three times: no errors, one canvas throughout, plants intact. Merged.

## What I will leave alone, and why

- **City guide and local plants.** Both are good ideas, but they are content work across dozens of cities. Doing them well needs research on each place. Doing them quickly would mean guessing. They go in the next steps instead of the final week.
- **First-time understanding.** Because I explained the app first, I still do not know whether someone can start without help. I will note this as a limit rather than claim it works.

## Evidence

- No card photo: no cards were written for this project.
- The version people played is the one deployed on December 7 (see the commit history around that date).
