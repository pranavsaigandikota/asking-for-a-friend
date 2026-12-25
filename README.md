# Asking for a friend

You help a stranger with their problem. Then you find out it was yours.

[Try it here](https://secret-seahorse-637.convex.site/). It's free, and there's no login.

![The home page, with a box to type what's going on and colorful cards with questions](public/share.png)

[![Watch the trailer](docs/trailer.jpg)](docs/trailer.mp4)

Press the picture to watch the one minute trailer. The voices and the music in it are AI. I made the music with Google Gemini.

Everyone gives better advice than they take. So before you can post what's bugging you, you get three problems and answer one. At least one of them is secretly your own, moved into someone else's life by AI. You find out after you've told yourself what to do.

## See it in 30 seconds

1. Open [the example](https://secret-seahorse-637.convex.site/#/example)
2. Pick any of the three problems
3. An answer is already filled in, so just press Send
4. Read what you said next to whose problem it really was

![The example on a phone. Someone picks a problem, presses Send, and the card turns over to show it was their own](docs/example.gif)

The example runs without any AI, so it works even if the AI is down. The three problems in it are what the app's AI really wrote on 25 December 2026.

For the real thing, type something that's bugging you and press Ask. It took 10 to 17 seconds to hide it when I timed 20 of them. I sped it up after that, and the two I timed since took 8 and 10. Pick one and press Say it out loud. When you find out it was yours, press Hear yourself say it.

## How it works

1. You type what's going on, or press Vent and talk. While you type, it finds people who asked something close
2. The question is checked for safety before anyone can see it
3. You get three problems. A real question from the board is used when it comes down to the same decision as yours. The rest are your own in disguise. When the AI can't make enough good disguises, the closest real questions fill the gap
4. If you pick a real one, your answer goes up under that question and you get one more. That one is yours
5. You see your own problem next to your own advice. If you said it out loud, you can hear yourself and watch the words light up
6. Then you can post it for real. A color, a pattern and a font are already picked, and Surprise me picks new ones
7. When someone answers, a number shows up next to Yours and in the browser tab. There's no email and no account

If the AI can't hide yours well enough, the app says so.

## What each sponsor does

| Sponsor | What it does here | Where |
|---|---|---|
| Convex | The database, live updates, both kinds of search, daily limits, cleanup and hosting | `convex/` |
| AssemblyAI | Types what you say as you say it, and tells the page when each word was said so your own advice lights up as you hear it. It also reads questions and answers out loud, in one of six voices | `src/listen.ts`, `src/Mic.tsx`, `src/aloud.tsx`, `convex/voice.ts` |
| Sentry | Tells me when something breaks on the page or the server, without anyone's words | `src/report.ts`, `convex/report.ts` |
| Firecrawl | Only a backup. If the main AI is down or used up, its Parse tool does the safety check and the rewording | `shared/ai.ts` |

The main AI is a free one on Cloudflare. Search doesn't use a chat AI. A small model turns each question into numbers once, and Convex compares them.

You can see Convex working without looking for it. Open the home page in two windows. When someone answers a question, the other window says so, the number on that card jumps, and new questions drop in. It also counts surprise endings once there's at least one. That count is real, and my own test runs are taken out of it.

## What I tested

I'm showing the bad results too. [Every problem and every search is here](docs/results.md)

* 19 of 21 new problems ended in the reveal. 13 of the disguises were good and 6 were weak. Claude, the AI I built this with, did the rating, so take that lightly
* On 20 new searches, going by meaning put the right question first 16 times. Plain word search did it 13 times
* Talking was only tested with a computer voice so far
* 220 tests cover the rules and the backend
* I broke the parts of the page one at a time and cut the connection on my own computer. The rest kept working, your words stayed in the box, and it came back by itself

## What Sentry watches

The page reports when asking, answering, posting, editing, deleting, voting, searching, talking or undoing fails. The server reports when it gives up on a check, a disguise, a summary, the search numbers, reading out loud or the pass for the microphone. Each kind of server failure can only report 3 times an hour.

Private text never gets in. A page report is rebuilt from nothing and only gets the kind of error, one of my own fixed words like `ask_failed`, and the place in the code. The error message is dropped because it could hold something you typed. A server report is a fixed word and a time. [Here is everything in one of each](docs/sentry.md)

Two real problems came out of checking it.

* I opened my own test reports in Sentry and saw a city on them. Nobody sent it. Sentry works it out from the internet connection. An app that says it's anonymous shouldn't keep that, so now every report tells Sentry the place is empty. I sent new ones and the city was gone
* Some questions ended without a disguise, and Sentry never heard about it because the app just carried on. Now it reports `disguise late` or `disguise unfit`

Both came from my own testing. Sentry hasn't caught anything from a real user yet.

## How it stays safe

If you say you want to hurt yourself or someone is hurting you, nothing gets posted and a pop up shows a real helpline for your country. Clear phrases are caught before anything is saved. The AI looks for the rest, and if it finds danger your words are wiped right away.

You can ask about almost anything. Questions are only stopped for violence, hate, pure rage, or when someone is in danger. Links and phone numbers have to come out first. Then AI checks every question, answer and new name before anyone sees it. If the AI is down, nothing goes up. Three reports from different places hide a post.

Posts about things like sex, drugs, drinking or gambling are marked Mature. They're off until you say you're 18 or older in Settings.

## What happens to your words

* Names are cut down to one letter. Only a celebrity's full name can stay
* Your sound goes straight from your browser to AssemblyAI. My server never gets it. When you answer out loud, only that tab keeps a copy so you can hear it, and it's gone when you leave the page
* When you press the speaker, AssemblyAI reads that question or answer. It only gets words that are already public, and the sound isn't kept
* What you tell yourself is never public
* Anything you don't post is deleted within a day
* You can undo a post for 10 seconds, and edit or delete it any time with your private link
* I count how much comes from one connection in a day to stop spam. The address is never saved, only a scrambled code that stops working the next day

## What it can't do yet

* It runs on free plans, so the whole app takes up to 300 questions a day and one internet connection up to 160. The free AI can run out before that. Then the app says so, and you can still read and try the example. Only 5 people can start talking in the same minute, and the rest can type
* It only understands English well
* The safety check can miss things, and it can stop things that were fine
* It asks if you're 18, but it can't check
* Without a login, someone can clear their browser and vote again
* If you lose your browser and your private link, you can still find your post by its name but you can't change it
* Someone who knows you could still recognize your story

## The research

In studies, people reasoned more wisely about someone else's problem than their own. In another one, people who gave advice felt more motivated than people who got it. That's where the idea comes from.

The second time, you know the trick. That may be fine. In one of those studies, people who were told to look at their own problem from the outside did just as well as when it was someone else's. Nobody has tested this app in a study. It's for thinking things over, and it isn't professional advice. [The studies and what's weak about them](docs/research.md)

## The starter questions

The 35 questions marked Starter are parts of real posts from Stack Exchange, with real answers. I didn't change the words, I only left some sentences out. Each one links to who wrote it and to its license, which is CC BY-SA. AI wrote the titles and summaries on them.

## Run it

```
npm install
npx convex dev
npm run dev
```

Then `npm run load-starters` adds the starter questions. `npm test` runs the tests. On Windows, `SET-KEYS.cmd` asks for the free AI keys and saves them on Convex. `npx convex run report:check` sends Sentry one test report.

The full story of how it was built is in [hackathon.md](hackathon.md).
