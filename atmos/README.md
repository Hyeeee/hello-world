# Atmos

**What’s the weather inside you today?**

Atmos is a mood journal. Each day you pick the weather inside you (radiant, calm, cozy, foggy, blue or stormy), answer one short question and write a line. Every entry grows a plant on your own small island garden. Over weeks, the garden becomes a picture of how your days felt.

- Live: https://serene-pegasus-cd10d3.netlify.app
- Presentation deck: https://serene-pegasus-cd10d3.netlify.app/deck/
- Version 1 (September): https://atmos-cd-347fa3dcbb.netlify.app

## Who it is for

People who want a small daily moment to notice how they feel, but who give up on mood apps that feel like filling in a form. It is a journal, not therapy. It gives no advice, and entries are private unless you choose to share them.

## Version 1 → version 2

Version 1 was a weather app with a mood panel: live weather, a globe with five modes and a shared feed. People tried it (36 public entries from 12 cities, 22 “Me too” reactions), but about three quarters of the screen was for looking at, and only a small panel asked you to do anything. Post once and you were done, so there was no reason to come back.

Version 2 is built around doing:

1. The garden is the whole screen.
2. Every check-in changes it right away.
3. There is something small to do every day: grass grows back, plants need water, fruit ripens.
4. There is a reason to visit friends: walk around their garden, chat, leave a letter.

An alternative I dropped: keep the globe and add a streak counter. Streaks reward the habit, not the feeling, and missing a day feels like failing.

## How to run it

**Use it:** open the live link above. It works on a phone and a computer.

**Run it from this repository:**

```sh
git clone https://github.com/Hyeeee/hello-world.git
cd hello-world/atmos/src
sh build.sh            # joins src.html, garden.js, land.js and cities.json into src/index.html
cp index.html ../index.html
cd ..
python3 -m http.server 8000
```

Then open http://localhost:8000. It needs an internet connection: three.js, supabase-js and the fonts load from CDNs, the weather comes from Open-Meteo, and entries are stored in Supabase.

**Try it without saving anything:** open http://localhost:8000/#demo. Demo mode fills the garden with a sample month and does not write to the database.

**Deploy:** Netlify builds nothing. It serves the `atmos` folder (base directory `atmos`, see `netlify.toml`) whenever `main` is pushed.

**Your own backend (optional):** the SQL in `sql/` creates the tables and functions for accounts, friends, letters and the market stall in a Supabase project. The entries tables and functions (`register_device`, `create_post`, `feed_v2` and so on) were set up for version 1 and are not in this folder yet. Without your own project, the build uses mine through its public (publishable) key.

## How it works

```mermaid
flowchart LR
  subgraph Browser["Your browser"]
    A["index.html<br/>plain JavaScript"]
    G["garden.js<br/>three.js island"]
    S["Web Audio<br/>sound made in code"]
    L["localStorage<br/>settings, decor, character"]
  end
  subgraph Supabase["Supabase (server)"]
    DB["Postgres + RPC functions<br/>entries, friends, letters, stall"]
    AU["Auth<br/>Google, email link"]
    RT["Realtime channels<br/>who is here, positions, chat, new entries"]
  end
  W["Open-Meteo<br/>weather"]
  N["GitHub → Netlify<br/>hosting"]
  A <--> DB
  A <--> AU
  A <--> RT
  A --> W
  N --> A
```

- **In the browser.** One HTML page. `garden.js` turns your entries into plants: the mood picks the plant, the weather when you wrote it shapes how it grows, a full week grows a birch tree, and the island grows at 30, 60 and 100 entries. The city you choose sets the sky, the light and a skyline behind the garden.
- **On the server.** Supabase stores entries and the social parts. Every write goes through a database function that checks the device’s secret, so one device cannot change another’s entries. Private entries are only returned to their owner.
- **Live.** When you visit a friend’s garden, both browsers join a Realtime channel for that garden. They share who is there (presence), where each character is (about seven times a second) and chat messages. A small broadcast tells everyone when a new entry is posted, so plants appear without a refresh.
- **No AI runs while someone uses it.** AI was used only while building it (see AI use).

## Folders

| Folder | What it is |
| --- | --- |
| `src/` | The source: `src.html` (page, styles, app logic), `garden.js` (3D garden), `land.js` (a small land map used by the weather backdrop), `cities.json` (cities and time zones), `build.sh` |
| `index.html` | The built page that Netlify serves. Made by `src/build.sh`; do not edit it by hand |
| `sql/` | Supabase SQL for accounts, friends, letters and the market stall |
| `deck/` | The final presentation, a standalone HTML deck with its images |
| `docs/` | Process notes, including `dry-run.md` |
| `netlify.toml` | Tells Netlify to serve this folder as it is |

## Process

- Week 10 proposal and small experiment: [`../week10/README.md`](../week10/README.md)
- Dry run, December 7: [`docs/dry-run.md`](docs/dry-run.md)
- Every change is in the commit history of this folder, with a message saying what changed.
- Pull requests: #2 simplified the menus after the dry run. #1, from Bruno, keeps one renderer so the garden rebuilds without stalling. I tested it (visiting three neighbours and back, changing city three times) before merging.
- **Stopping date: December 13, 2026.** After that, only fixes and rehearsal until the presentation on December 14.
- The version presented on December 14 is tagged [`final-presentation`](https://github.com/Hyeeee/hello-world/releases/tag/final-presentation).

## AI use

**What AI did.** I built version 2 with Claude (Anthropic), talking it through in Korean. Claude wrote almost all of the code: the three.js garden, the interface, the Supabase SQL, sign-in, realtime visits and chat, the sound, and this deck. It also ran browser tests and screenshots, and pushed to GitHub to deploy.

**What I decided.** The direction and every judgement about the result were mine. Some examples:

- Turning Atmos from a weather app into a journal, with a garden instead of a globe.
- Animal Crossing as the reference. When the plants looked too realistic (“a bit creepy”), then too round, I asked for something in between, and brighter.
- Mown grass should disappear and grow back daily, not lie flat.
- Removing fishing and the water around the island, which I had asked for and then decided against.
- Showing the chat box only when someone else is in the garden. The “Plant a mood” prompt only for brand-new users, never while loading.
- Layout and spacing decisions on every screen, and simplifying the menus after the dry run.
- The flow of the presentation.

**What I checked.** I tested on my own computer and phone and with a friend for live visits, and the class played it at the dry run. Claude’s automated tests used sample data. I typed passwords and secrets myself; none are in this repository.

## Credits

- [three.js](https://threejs.org) (MIT) for the 3D garden
- [Supabase](https://supabase.com) and supabase-js (MIT) for the database, sign-in and realtime
- [Open-Meteo](https://open-meteo.com) for weather data (CC BY 4.0)
- [Jost](https://fonts.google.com/specimen/Jost) (SIL Open Font License) and [Pretendard](https://github.com/orioncactus/pretendard) (SIL Open Font License) for type
- [Netlify](https://www.netlify.com) for hosting
- All plants, characters, decorations and sounds are made in code for this project. No images, models or audio files from elsewhere.
- Research cited in version 1 and the deck: Ipsos weather app survey (2013), Texas A&M temperature and mood study (2026), Maastricht weather and mood study (2010), Lieberman et al., “Putting feelings into words” (2007).

## Known limits

- **It is not yet shown that it helps people notice how they feel.** The next check is five classmates using it for three days, then asking them.
- **First-time use is untested.** At the dry run I explained the app before people played.
- **Performance was measured on one fast PC (by Bruno), not on a phone.**
- **Google sign-in is in testing mode.** Only people added as testers can sign in with Google. Email-link sign-in works for anyone.
- **Live visits were tested with two people at a time.**
- **City look and local plants** follow a general rule, not a designed guide for each city (feedback from the dry run, left for later).
- **Accessibility.** The garden is a canvas, so screen readers get the text panels but not the garden. Entries, days and neighbors can be reached as text. Sound starts only after you interact with the page and can be turned off.
