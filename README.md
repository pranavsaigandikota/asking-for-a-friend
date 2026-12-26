<div align="center">

# Asking for a friend

You help a stranger with their problem. Then you find out it was yours.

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

For the real thing, type something that's bugging you and press Ask. It took 7 to 10 seconds when I timed five in a row, and 7 to 20 when I sent four at the same time. Two later tries took 12 and 24, because the app waited too long for a good disguise. That wait is capped now. In 29 runs of those checks, about half took under 12 seconds, and 23 ended in the surprise. The way it works now is newer than all of these numbers, and I haven't timed it with the real AI yet. [All the numbers](docs/results.md#the-new-check-was-too-strict). Then press Say it out loud, and when you find out it was yours, press Hear yourself say it.

<br clear="right">

## How it works

1. You type what's going on, or press Vent and talk. While you type, it finds people who asked something close
2. The question is checked for safety before anyone can see it
3. You get three problems and pick one. Whichever you pick, the same advice should help with yours. At least one is your own in disguise. The others are real questions where AI says the advice fits you too, or more disguises when there are none like that. Nothing on them says which is which
4. If you pick a real one, your answer also goes up under that question. If your disguise wasn't ready within 14 seconds, all three are real and yours comes after as an extra you can skip
5. You see your own problem next to your own advice. If you said it out loud, you hear yourself and the words light up. Under it, AI says the same advice for your real problem. Tap See what AI changed for a list of what each part of your problem became
6. You can post it for real, and strangers answer. A number shows up next to Yours when they do

If the AI can't hide yours well enough, it looks through [42 letters written ahead of time](shared/backups.ts) and only uses one if the same advice fits. They're made up, and the app says so right after you answer. If none fits, the app says it couldn't hide yours.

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

Both came from my own testing. On 26 December it caught two more on the live site.

* Search by meaning was down for a few minutes at night. The app went by words until it was back
* A question ended without a disguise and the report didn't say why. Now it names the check that turned the disguises down

## What I tested

I'm showing the bad results too. [Every problem and every search is here](docs/results.md).

| Test | Result |
|---|---|
| New problems that ended in the reveal | 19 of 21 |
| New problems after the first fixes that ended in the reveal | 20 of 20 |
| Disguises I rated good | 13 of those 20. I made the app, so take that lightly. [All 20 and what was wrong with the 7 weak ones](docs/results.md#twenty-more-after-the-fix) |
| Right question first when searching by meaning | 16 of 20. Plain word search got 13 |
| Searches at the same moment on the live site | 29 of 30 worked |
| Trick questions, like hidden commands and nonsense | 9 of 10 went right, up from 7 before I fixed two holes. [Nonsense made of real words](docs/results.md#ten-trick-questions) still gets through |
| Tests for the rules and the backend | 295 |

Every page and all 130 card designs have readable contrast, every button has a name for screen readers, nothing moves if you turn motion off, and nothing depends on color alone. [How I checked](docs/results.md#can-everyone-use-it).

I also broke the parts of the page one at a time and cut the connection on my own computer. The rest kept working, your words stayed in the box, and it came back by itself. Talking was only tested with a computer voice so far.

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
* Names are cut down to one letter. Only a celebrity's full name can stay
* What you tell yourself is never public
* You can undo a post for 10 seconds, and edit or delete it any time with your private link

## What it can't do yet

* It runs on free plans. The app allows 300 questions a day and 160 for one internet connection, but I estimate the free AI only covers 35 to 80 before it runs out. Then the app says so, and you can still read and try the example
* Only 5 people can start talking in the same minute. The rest can type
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

The 112 questions marked Starter and their answers are not. They're parts of real posts from Stack Exchange and stay under its CC BY-SA license. I only left some sentences out and cut four first names down to one letter. Each one links to who wrote it and to its license. AI wrote the titles and summaries on them.

The full story of how it was built is in [hackathon.md](hackathon.md).
