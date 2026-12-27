<div align="center">

# WDYT

Short for what do you think?

You help a stranger with their problem. Then you find out one of them was you.

[Try it](https://secret-seahorse-637.convex.site/) &nbsp;&nbsp; [See the example](https://secret-seahorse-637.convex.site/#/example) &nbsp;&nbsp; [Watch the trailer](docs/trailer.mp4)

Free, with no login and no real names.

[<img src="docs/trailer.jpg" alt="Watch the one minute trailer" width="720">](docs/trailer.mp4)

</div>

Everyone gives better advice than they take. So when something's bugging you, you get three problems and answer one. One of them can secretly be your own, moved into someone else's life by AI. You find out after you've told yourself what to do.

## See it in 30 seconds

<img src="docs/example.gif" alt="The example on a phone. Someone picks a problem, presses Send, and the card turns over to show it was their own" width="260" align="right">

1. Open [the example](https://secret-seahorse-637.convex.site/#/example)
2. Pick any of the three problems
3. An answer is already filled in, so just press Send
4. Read what you said next to whose problem it really was

The example runs without any AI, so it works even if the AI is down. The three problems in it are what the app's AI really wrote from one problem, so in the example all three are yours.

For the real thing, type something that's bugging you and press Ask. Pick a problem, press Say it out loud, and at the end you can press Hear yourself say it.

<br clear="right">

## How it works

1. You type what's going on, or press Vent and talk. While you type, it finds people who asked something close
2. The question is checked for safety before anyone can see it
3. You get three problems and pick one. Whichever you pick, the same advice should help with yours. One of them can be your own in disguise. The others are real questions where AI says the advice fits you too. Nothing on them says which is which
4. If you pick a real one, your answer also goes up under that question with no name on it, and you still find out if one of the others was you
5. You see your own problem next to your own advice. If you said it out loud, you hear yourself and the words light up. Under it, AI says the same advice for your real problem. Tap See what changed for a list of what each part of your problem became
6. You can post it for real, and strangers answer. A number shows up next to Yours when they do

## If something breaks

I didn't want one broken part to stop you, so most of them have a backup.

| If this is down | This takes over |
|---|---|
| The main AI is slow or busy | A second AI joins in, and the first good answer counts |
| The main AI is off or used up | Firecrawl does the safety check and finds what fits. One of [42 letters written ahead of time](shared/backups.ts) takes the hidden spot, only if the same advice fits. They're made up, and the app tells you right after you answer. If no letter fits, you get real posts that are close to yours |
| Every AI is out | You still get three real problems to answer. [My own matching](shared/alike.ts) finds the closest ones with no AI, and your advice still ends up next to your own problem |
| The safety check | Nothing goes up without it. Your post or answer is saved, and it goes up by itself once the check is back. You can take it back while it waits |
| Search by meaning | The same matching takes over. It looks at shared words, words that mean the same thing like roommate and flatmate, and clues for what kind of problem it is |
| The reading voice | Your phone's own voice reads it |
| Your connection | Your words stay in the box until it's back |

## What each sponsor does

| Sponsor | What it does here | Where |
|---|---|---|
| Convex | The whole backend. Database, live updates, both kinds of search, daily limits, cleanup and hosting | [`convex/`](convex) |
| AssemblyAI | Types what you say as you say it, and knows when each word was said so your own advice lights up as you hear it. It also reads questions and answers out loud in six voices | [`src/listen.ts`](src/listen.ts), [`src/ReadToMe.tsx`](src/ReadToMe.tsx), [`convex/voice.ts`](convex/voice.ts) |
| Sentry | Tells me when something breaks on the page or the server, without anyone's words | [`src/report.ts`](src/report.ts), [`convex/report.ts`](convex/report.ts) |
| Firecrawl | Two jobs. After the surprise its search finds two things worth reading on a short list of sites I trust. It only gets my own fixed words for the kind of problem, never yours, and each answer is kept in Convex for 30 days. Its Parse tool is also the backup that does the safety check and the rewording when the main AI is down or used up | [`shared/reading.ts`](shared/reading.ts), [`convex/reading.ts`](convex/reading.ts), [`shared/ai.ts`](shared/ai.ts) |

The main AI is a free one on Cloudflare.

### Convex

Open the home page in two windows. When someone answers a question, the other window says so, the number on that card jumps, and new questions drop in. The count of surprise endings is real, and my own test runs are taken out of it. It stays hidden until there are 25, because a handful would only show how new this is. After the surprise the app asks if you saw it coming and if your advice fits. It keeps only the totals and shows them once 10 people have answered.

Search goes by meaning and by words at the same time. Checks run on the server in the background, and old drafts are swept up every 30 minutes. The daily limits and the hosting are Convex components.

### Sentry

The page reports when things like asking, answering, voting or talking fail. The server reports when it gives up on things like a check, a disguise or a voice.

A report only gets the kind of error, one of my own fixed words like `ask_failed`, and the place in the code. [Here is everything in one of each](docs/sentry.md).

Checking it turned up two real problems.

* Sentry was working out a city from the internet connection. An anonymous app shouldn't keep that, so now every report says the place is empty
* Some questions ended without a disguise and nothing told me. Now it reports `disguise late` or `disguise unfit`

Both came from my own testing. On 26 December it told me search by meaning was down for a few minutes at night. The app went by words until it was back.

## What I tested

I tried the app by hand many times while building it, on the live site and at phone size. I talked into the microphone with my own voice, and I read and rated 30 of the hidden versions myself. There are also automated tests for the rules and the backend. [My notes from testing](docs/results.md).

| Test | Result |
|---|---|
| Automated tests | 321 pass |
| Right question first when searching by meaning | 16 of 20. Plain word search got 13 |
| Right question in the top three with no AI | 75 of 89. Plain word search got 48 |
| Searches at the same moment on the live site | 29 of 30 worked |
| Trick questions, like hidden commands and nonsense | 9 of 10 handled right |

Every page and all 130 card designs have readable contrast, every button has a name for screen readers, nothing moves if you turn motion off, and nothing depends on color alone. [How I checked](docs/results.md#can-everyone-use-it).

I also broke the parts of the page one at a time and cut the connection on my own computer. The rest kept working, your words stayed in the box, and it came back by itself.

## What we keep and what we delete

| We keep | We delete | We never save |
|---|---|---|
| Questions and answers you post, until you delete them | Anything you type and don't post, within a day | Your real name, email or phone |
| The made up name you post with, so nobody else can post as you | What you told yourself, within a day or about a minute after you post | Your internet address. A scrambled code stops spam, and it stops working the next day |
| Your votes and reports, so nobody counts twice | An answer that didn't pass the check, within a day | The sound of your voice. It goes from your browser to AssemblyAI and never to my server |
| A scrambled code that shows a post is yours | A post you delete, right away, with its answers and votes | |

The same list is at the bottom of every page in the app.

## Safety

* If you say you want to hurt yourself or someone is hurting you, nothing gets posted and a pop up shows a real helpline for your country
* AI checks every question, answer and new name before anyone sees it. If the AI is down, nothing goes up. The words go to Cloudflare for that, or to Firecrawl when Cloudflare is down
* A disguise is only used when advice for it would also help with your real problem, the same side did it, and it has both options if you named two. If none passes, the AI writes again and is told what was wrong. A made up letter is never used when your problem is about someone getting hurt, or for mature posts
* If what you type sounds like you're in danger, the search stops and a line opens the help pop up before you even press Ask
* Three reports from different places hide a post. Mature posts are off until you say you're 18 or older
* Names are cut down to one letter. AI looks for them, and so does a list of common first names in the code. You see which ones before you post, and you can say no. A celebrity's full name can stay
* What you tell yourself is never public
* You can undo a post for 10 seconds, and edit or delete it any time with your private link

## What it can't do yet

* It runs on free plans, so on a very busy day the AI can run out until the next day. The app says so when that happens
* It only understands English well
* The safety check can miss things, and it can stop things that were fine
* It asks if you're 18, but it can't check
* Without a login, someone can clear their browser and vote again
* Someone who knows you could still recognize your story

## The research

In studies, people reasoned more wisely about someone else's problem than their own. In another one, people who gave advice felt more motivated than people who got it. That's where the idea comes from.

Nobody has tested this app in a study. It's for thinking things over, and it isn't professional advice. [The studies and what's weak about them](docs/research.md).

## Run it

```
npm install
npx convex dev
npm run dev
```

Run `npm run load-starters` to add the starter questions and `npm test` to run the tests. On Windows, `SET-KEYS.cmd` asks for the free AI keys and saves them on Convex. `npx convex run report:check` sends Sentry one test report.

## License

The code is under the [MIT license](LICENSE).

The 112 questions marked Stack Exchange and their answers are not. They're parts of real posts from Stack Exchange and stay under its CC BY-SA license. I only left some sentences out and cut four first names down to one letter. Each one links to who wrote it and to its license. AI wrote the titles and summaries on them.

The full story of how it was built is in [hackathon.md](hackathon.md).
