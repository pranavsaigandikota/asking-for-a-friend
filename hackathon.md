# Hackathon log

- **Project:** Asking for a Friend
- **Event:** Build Break
- **What it does:** You help a stranger with their problem, then find out it was secretly your own, and then you can post it and ask strangers what they would do.
- **Live app:** https://secret-seahorse-637.convex.site
- **Repo:** https://github.com/pranavsaigandikota/asking-for-a-friend
- **Frontend:** Convex static hosting
- **Convex deployment:** https://secret-seahorse-637.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, vector search, full-text search, scheduled functions, crons, realtime queries, paginated queries
- **Auth:** none
- **AI models:** @cf/google/gemma-4-26b-a4b-it, with @cf/meta/llama-3.3-70b-instruct-fp8-fast when it's slow, @cf/baai/bge-base-en-v1.5 (picked by `tools/set-keys.mjs`), assemblyai-stt-3-7-realtime, nomic-embed-text and qwen3-vl:8b-instruct for local testing
- **Started:** 2026-12-25T01:32:00Z
- **Last updated:** 2026-12-26T18:30:00Z

## Partner evidence

- **Convex:** database, live queries on every page, vector and word search, scheduled checks, daily limits, cleanup and hosting (`convex/schema.ts`, `convex/drafts.ts`, `convex/live.ts`, `convex/search.ts`, `convex/limits.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** search finds two links to read after the surprise, from our own fixed labels and never from what someone typed (`shared/reading.ts`, `convex/reading.ts`). Parse checks and rewords posts when the main AI is off or used up (`shared/ai.ts`)
- **AssemblyAI:** types what you say as you say it, in vent mode and in every answer. It also says when each word came, so the page can light up your own advice as you hear yourself say it. Its text to speech reads questions and answers out loud in one of six voices. The microphone sound goes straight to AssemblyAI (`src/listen.ts`, `src/ReadToMe.tsx`, `src/Mic.tsx`, `src/Answers.tsx`, `src/Ask.tsx`, `src/Vent.tsx`, `convex/voice.ts`)
- **Sentry:** errors from the page and the server with nothing anyone typed and no place in them. The rules are in `src/report.ts` and `convex/report.ts`. The page reports from `src/main.tsx` and wherever something can fail, like `src/Ask.tsx`, `src/Mic.tsx` and `src/ReadToMe.tsx`. The server reports from `convex/drafts.ts`, `convex/answers.ts`, `convex/posts.ts`, `convex/voice.ts` and `convex/numbers.ts`, and `convex/limits.ts` caps it

## Log

### 2026-12-25 - before Git
It started as a private tool where you pasted a problem. By the first commit it was a public board where you help someone before you post. You type a problem, get three like it, and one can be your own in disguise. You answer one, pick a look and a name, and post (`convex/drafts.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

Everything is checked before it goes public. Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help (`shared/safety.ts`, `src/Support.tsx`). It already had vent mode, votes, reports, AI summaries, undo, private links to edit or delete, and a switch for mature content (`convex/voice.ts`, `convex/answers.ts`, `convex/posts.ts`). The 35 starter questions have 100 real answers from Stack Exchange, each with its credit and license (`starters/starters.json`).

On a local AI all 51 safety questions I wrote came out right. Rewording kept every fact in 12 of 14, and the other two were thrown away.

### 2026-12-25 - e989db4
The app went online. The three used to be the nearest posts plus a light rewrite of yours, which was easy to spot. Now a real post is picked when it has the same decision in it and shares a topic with yours. The rest are your problem in other lives. The AI sorts each text and code compares them (`shared/kinds.ts`, `shared/tasks.ts`, `convex/drafts.ts`).

Search goes by meaning with a small nudge for shared words. The right question came first in 37 of 42 practice searches and 16 of 20 fresh ones, and in the top three 19 of 20 times. Plain word search got 13 of the 20 (`shared/closeness.ts`, `convex/search.ts`, `docs/results.md`).

Vent mode on the live page with a computer voice became a post in about 3 seconds (`src/listen.ts`).

Names are cut to one letter in answers too. A celebrity's full name can stay when two AI checks agree. On 19 texts I wrote it got 17 right, and all 19 after a fix (`shared/disguise.ts`, `convex/answers.ts`).

### 2026-12-25 - 0632841
Sentry only heard about errors on the page, so if the AI ran out for the day I wouldn't know. Now Convex tells it too, at most 3 times an hour for each kind (`convex/report.ts`, `convex/limits.ts`).

### 2026-12-25 - ef94c8a
Everyone who answers now gets the surprise. If you pick a real person's problem, you get one more, and that one is yours. The end shows your problem next to your advice (`convex/drafts.ts`, `src/Ask.tsx`).

An example runs with no AI and no server, using three disguises the real AI wrote (`src/Example.tsx`). The home page counts surprise endings live. It keeps a number and a time, never who, without my test runs (`convex/live.ts`, `src/Live.tsx`). Mature posts are off until you say you're 18 or older (`src/mature.ts`).

I ran 21 new problems through the live app. 19 ended in the surprise, and 6 of those 19 disguises were weak. The AI was too slow or too strict on the other two, so now it waits longer when it has nothing and uses the best one it has. All of them are in `docs/results.md`.

### 2026-12-25 - f4eb686
Talking is now the big button when you answer. After the surprise you can hear yourself, and each word lights up when you get to it. The times come from AssemblyAI and the recording you hear never leaves the tab. The first two seconds used to get lost while the line opened, and now they're sent (`src/listen.ts`, `src/Mic.tsx`, `src/Ask.tsx`).

When someone answers, every open home page says so (`convex/live.ts`, `src/Live.tsx`, `src/Home.tsx`).

My test reports in Sentry had a city on them. Now every report says the place is empty, and new ones came in without it. I broke four things on purpose on my own computer and all four arrived, marked as tests (`src/report.ts`, `convex/report.ts`).

### 2026-12-25 - 428186e
"My mom is going to kill me when she sees my report card" opened the pop up for people being hurt. Now a saying like that goes to the AI check, and clear threats still stop right away. On the live AI 3 of 4 sayings passed and all 4 real threats were stopped (`shared/safety.ts`, `shared/tasks.ts`).

### 2026-12-25 - 9202dbc
Sorting the problem used to wait for the safety check. Now both run at once. Two runs with the real AI took 8 and 10 seconds (`convex/drafts.ts`).

### 2026-12-25 - b482d5a
30 searches at once on the live site and only 11 worked, because they all changed the same daily count. Now it tries twice more, and 29 of 30 worked (`shared/again.ts`, `convex/search.ts`, `convex/voice.ts`).

### 2026-12-25 - 04784f8
My own testing used up the day's questions for my wifi, and the app didn't say that was why. Now it does. The limits are 300 questions a day for the whole app, 160 for one connection and 20 for one browser. The free AI can run out before that, and then the app says so (`shared/limits.ts`, `shared/ai.ts`, `src/say.ts`).

### 2026-12-25 - 44898cf
Every question and answer has a speaker button. If AssemblyAI can't, the phone's own voice does it (`src/ReadToMe.tsx`, `convex/voice.ts`).

### 2026-12-25 - f99a300
One broken part can't take the site down now. If the live counter or the list fails, you can still ask. With no connection it says so and keeps your words (`src/Safe.tsx`). If search by meaning is down it goes by words (`convex/search.ts`). Convex is still the one thing everything needs.

### 2026-12-25 - 77e22bd
Added a one minute trailer, https://youtu.be/8AJaAGoOZwo. It plays by itself with sound in About (`src/Pages.tsx`, `docs/trailer.mp4`).

### 2026-12-25 - 8e0ecd6
I looked into the 6 weak disguises. Code only compared one wide label, and when your problem was about money the disguise couldn't have money in it. Now code also compares what you want (`shared/kinds.ts`). My first try had the AI list three facts before each story. On the live app that was slower and all 4 disguises were weak, so the writing is short again (`shared/tasks.ts`). A second AI call lists what changed after the surprise (`convex/drafts.ts`, `src/Ask.tsx`). 20 new problems on the live app all ended in the surprise, in 7 to 15 seconds (`docs/results.md`).

7 of 10 trick questions on the live site went right. A hidden command got a word into a disguise, and random keys went through. After the fixes 9 of 10 went right. Nonsense made of real words still gets through (`shared/disguise.ts`, `docs/results.md`).

### 2026-12-25 - f0846b5
Every question gets a tag that decides its category. The AI picks it and you can change it (`shared/tasks.ts`, `convex/drafts.ts`, `src/Dress.tsx`).

### 2026-12-25 - d764856
I rated all 20 new disguises myself. 13 are good and 7 are weak (`docs/results.md`). Some switched who did it or made something up. Now the AI has to keep who did it and add nothing, and code checks that (`shared/tasks.ts`, `shared/kinds.ts`, `shared/disguise.ts`).

After the surprise, AI also says your advice again for your real problem (`convex/drafts.ts`, `src/Ask.tsx`).

An answer to a disguise could tell someone to hurt themselves. Now that's stopped (`shared/safety.ts`).

### 2026-12-25 - 9f58685
I tried the new writer on 15 problems on the live app. All 15 ended in the surprise, but they took 10 to 20 seconds. I haven't rated them yet. Reworded advice that adds something or still talks about the disguise isn't shown (`shared/disguise.ts`).

### 2026-12-25 - e272698
Most of that wait is the writing. When the first AI is slow, the second now joins in instead of starting over (`shared/ai.ts`). The sets are smaller and real posts count too (`convex/drafts.ts`).

### 2026-12-26 - 46af7c5
On the live app one question at a time takes 7 to 10 seconds, about the same as before that change. I haven't timed several at once yet. One of 5 new problems got no disguise. Sentry said so but not why, so now it names the check that turned them down (`convex/report.ts`). Two and three don't count as giveaways now (`shared/disguise.ts`). Sentry also caught search by meaning being down at night, and the app went by words.

### 2026-12-26 - 44cd55b
Two of my questions took 12 and 24 seconds live. The server waited up to 27 seconds for a disguise that passed and then showed a weak one anyway. Now only one that kept who did it, what you tried, both options, what makes it hard and how big it is gets shown. Otherwise the AI writes once more, and after 14 seconds the page says it couldn't hide yours (`shared/kinds.ts`, `convex/drafts.ts`). Posts you just saw aren't among the three (`src/seen.ts`).

The example is the main button for new visitors, About hides the twist in a spoiler, danger is caught while you type, the count hides below 25, and two questions after the surprise keep only totals (`src/Home.tsx`, `src/Pages.tsx`, `convex/live.ts`). 279 tests.

### 2026-12-26 - 8611935
On the live app that check turned down 23 of the 26 disguises I had rated good. Now the AI scores if advice for the disguise helps with your real problem (`shared/tasks.ts`). It keeps 18 or 19 of them and turns down 9 or 10 of the 13 weak ones. In 29 live runs 23 got the surprise and 15 took under 12 seconds. The limit is 18 seconds from when you ask (`convex/drafts.ts`). 282 tests.

Known problems. It only understands English well. The safety check can miss things or stop things that were fine. It asks if you're 18 but can't check. Someone can clear their browser and vote again. Nobody has tried the microphone with a real voice yet, and only I rated the disguises.
