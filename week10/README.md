# Final project ideas

Hello World final project · Marin Chung

I have four ideas for my final project.\
I haven't picked one yet, so I'd love to talk them through with you.

- **A. Atmos** · a daily mood journal
- **B. Stairs only** · a subway map for people who can't use stairs
- **C. Warmer in Manhattan** · why Manhattan feels warmer than where I live
- **D. Decision x-ray** · which choices are mine when I design with AI

---

## A. Atmos

**In one line**\
Turn my Atmos app into a daily mood journal.

**The problem**\
Most of us don't stop to notice how we feel during the day.\
Research shows that just putting a feeling into words can make it a little easier to handle ([Lieberman et al., 2007](https://pubmed.ncbi.nlm.nih.gov/17576282/)).\
But most mood apps feel like a form, so people stop using them.

**The idea**\
[Atmos](https://atmos-cd-347fa3dcbb.netlify.app/) is a weather and mood app I made in September.\
Right now it's mostly about the weather.\
I want to make the journal the main part.

- You pick a mood and answer a short question that fits it.
- You can add a photo.
- You can look back at your past days.
- The weather helps you put your feeling into words, like "What's the weather inside you today?"

**What I must build**

- A journal first screen
- A short question for each mood
- Private entries by default
- A page to see my past entries

**Biggest question**\
Does using weather to name a feeling actually help people think about how they feel, or is it just cute?

**Small test**\
Five classmates use it for three days. Then I ask if it helped them notice anything.

**Care**\
It's a journal, not therapy. It won't give advice, and entries stay private unless you share them.

---

## B. Stairs only

**In one line**\
Show your daily subway trip as if you can't use stairs.

**The problem**\
Many New York subway stations still don't have elevators.\
If you use a wheelchair or push a stroller, a lot of the map isn't there for you.\
Most people never notice this.

**The idea**

- You pick a trip you take every day.
- The map redraws it as if you can't use stairs.
- Stations without elevators fade out one by one.
- It shows how much longer the trip gets, or if you can't get there at all.

**Data**\
The MTA shares a list of which stations are accessible ([MTA Subway Stations](https://catalog.data.gov/dataset/mta-subway-stations)).\
It doesn't change often, so I don't need live data.

**What I must build**

- A map of my line and a few common trips
- Accessible stations marked
- The "without stairs" view
- The extra time, or a clear "you can't get there" moment

**Biggest question**\
Can it help people understand the problem without making disability feel like a game?

**Small test**\
Map my own trip from Long Island City to SVA.\
Show it to three classmates and ask what they noticed and if it felt respectful.

---

## C. Warmer in Manhattan

**In one line**\
Measure the temperature on my way to school and explain why Manhattan feels warmer.

**The question**\
I live in Long Island City.\
Every time I go to Manhattan, especially in winter, it feels warmer.\
Is that real? And why?

**What I know so far**\
It's probably the urban heat island effect ([NYC Health](https://a816-dohbesp.nyc.gov/INDICATORPUBLIC/data-stories/urban-heat-island)).

- Tall buildings and roads hold on to heat.
- Buildings also let heat out into the street.
- Long Island City is more open and next to the river, so wind may make it feel colder.

**The idea**

- I carry a small temperature sensor from Physical Computing on my commute.
- I record the temperature along the way.
- I make a page that shows my numbers next to the forecast.
- The page explains why the temperature changes, like buildings, trees and the river.

**What I must build**

- Real numbers from at least five commutes
- A map of my route, colored by temperature
- Short notes where the temperature changes

**Biggest question**\
Is a cheap sensor accurate enough to show a real difference?

**Small test**\
Record two commutes this week.\
If the difference is bigger than the sensor's error, the idea works.

---

## D. Decision x-ray

**In one line**\
A tool that shows which choices you made and which ones AI made for you.

**The problem**\
Many designers now build by chatting with AI.\
It's fast, but it's hard to tell which choices are really yours.

- AI makes things that look finished very fast, so it's easy to say "good enough."
- AI fills in things you never asked for, like spacing, fonts and wording.
- AI usually agrees with you, so nobody pushes back on your ideas.

A 2025 study found that people who trusted AI more did less critical thinking ([Lee et al., CHI 2025](https://www.microsoft.com/en-us/research/?p=1135061)).\
I saw this in my own work too. My Atmos app ended up with 22 different font sizes, and I never chose most of them.

**The idea**\
You upload your chat with AI from one project, plus a few screenshots.\
The tool looks at every choice and marks it as one of three.

- **You asked for it**
- **AI suggested it and you agreed**
- **AI did it and you never said anything**

AI suggests these labels first, but you check and fix each one, so you still make the final call.

**What you get**

- **Your decision profile.** For example, "You accepted 7 out of 10 suggestions without changes."
- **A timeline** of when your choices and AI's choices happened.
- **An x-ray of your screenshots**, colored by who decided each part.

**What I must build**

- Upload or paste a chat
- Labels you can check and fix
- The decision profile and timeline

**Biggest question**\
Can AI tell "who decided" well enough that people trust it?

**Small test**\
I label 100 messages from one of my own chats by hand.\
Then AI labels the same messages, and I see how often we agree.

**Care**\
Chats can be personal. Nothing is saved unless the person chooses to share it.

---

## How they compare

| | A. Atmos | B. Stairs only | C. Warmer in Manhattan | D. Decision x-ray |
|---|---|---|---|---|
| Topic | Mental wellbeing | Accessibility | Environment | AI and design |
| Starting point | My existing app | Public MTA data | My own measurements | People's AI chats |
| Biggest question | Does it help, or is it just cute? | Respectful, not a game | Is the sensor accurate? | Can AI label choices well? |
| Fits in three weeks | Yes | Yes | Yes, if I start now | Yes |

---

## Questions for you

1. Which idea do you think is the strongest?
2. For A, is it okay to keep building an existing project? And how careful should I be with a mental health topic?
3. For B, how can I make sure it's respectful? Who could I ask for feedback?
4. For C, are my own measurements enough, or should I add public data too?
5. For D, can I use the course's AI access? And is it okay to ask classmates for their AI chats?

---

## Notes

- **Tools.** HTML, CSS, JavaScript or p5.js, built with Claude. C also uses an Arduino and a temperature sensor.
- **Privacy.** For A, I only counted visits and posts in the Atmos database, not what people wrote. For D, I'll only use people's chats with their permission.
- **Accessibility.** Whatever I pick will work on a phone and with a keyboard.
- **AI use.** Claude helped me find sources and write this up. I picked the topics from things I noticed myself.
