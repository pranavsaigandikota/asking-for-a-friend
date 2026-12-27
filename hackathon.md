# Hackathon log

- **Project:** WDYT
- **Event:** Build Break
- **What it does:** You answer one of three problems, and the same advice helps with yours. One of them can secretly be your own. Then you can post yours and ask strangers what they would do.
- **Live app:** https://secret-seahorse-637.convex.site
- **Repo:** https://github.com/pranavsaigandikota/wdyt
- **Frontend:** Convex static hosting
- **Convex deployment:** https://secret-seahorse-637.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, vector search, full-text search, scheduled functions, crons, realtime queries, paginated queries
- **Auth:** none
- **AI models:** @cf/google/gemma-4-26b-a4b-it, with @cf/meta/llama-3.3-70b-instruct-fp8-fast when it's slow, @cf/baai/bge-base-en-v1.5 (picked by `tools/set-keys.mjs`), assemblyai-stt-3-7-realtime, nomic-embed-text and qwen3-vl:8b-instruct for local testing
- **Started:** 2026-12-25T01:32:00Z
- **Last updated:** 2026-12-27T17:15:00Z

## Partner evidence

- **Convex:** database, live queries on every page, vector and word search, scheduled checks, daily limits, cleanup and hosting (`convex/schema.ts`, `convex/drafts.ts`, `convex/live.ts`, `convex/search.ts`, `convex/limits.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** search finds two links to read after the surprise, from our own fixed labels and never from what someone typed (`shared/reading.ts`, `convex/reading.ts`). Parse checks and rewords posts when the main AI is off or used up (`shared/ai.ts`)
- **AssemblyAI:** types what you say, in vent mode and in every answer. It also says when each word came, so your own advice lights up as you hear it. Its text to speech reads questions and answers out loud in six voices. The microphone sound goes straight to AssemblyAI (`src/listen.ts`, `src/ReadToMe.tsx`, `src/Mic.tsx`, `src/Answers.tsx`, `src/Ask.tsx`, `src/Vent.tsx`, `convex/voice.ts`)
- **Sentry:** errors from the page and the server with nothing anyone typed and no place in them. The rules are in `src/report.ts` and `convex/report.ts`. The page reports from places like `src/main.tsx`, `src/Ask.tsx`, `src/Mic.tsx` and `src/ReadToMe.tsx`. The server reports from `convex/drafts.ts`, `convex/answers.ts`, `convex/posts.ts`, and `convex/voice.ts`, and `convex/limits.ts` caps it

## Log

### 2026-12-25 - before Git
It started as a private tool where you pasted a problem. By the first commit it was a public board where you help someone before you post. You type a problem, get three like it, and one can be your own in disguise. You answer one, pick a look and a name, and post (`convex/drafts.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

Everything is checked before it goes public. Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help (`shared/safety.ts`, `src/Support.tsx`). It already had vent mode, votes, reports, AI summaries, undo, private links to edit or delete, and a switch for mature content (`convex/voice.ts`, `convex/answers.ts`, `convex/posts.ts`). The 35 starter questions have 100 real answers from Stack Exchange, each with its credit and license (`starters/starters.json`).

### 2026-12-25 - e989db4
The app went online. The three used to be the nearest posts plus a light rewrite of yours, which was easy to spot. Now a real post is picked when it has the same decision in it and shares a topic with yours. The rest are your problem in other lives. The AI sorts each text and code compares them (`shared/kinds.ts`, `shared/tasks.ts`, `convex/drafts.ts`).

Search goes by meaning with a small nudge for shared words. The right question came first in 37 of 42 practice searches and 16 of 20 fresh ones. Plain word search got 13 of the 20 (`shared/closeness.ts`, `convex/search.ts`, `docs/results.md`).

Names are cut to one letter in answers too. A celebrity's full name can stay when two AI checks agree (`shared/disguise.ts`, `convex/answers.ts`).

### 2026-12-25 - 0632841
Sentry only heard about errors on the page, so if the AI ran out for the day I wouldn't know. Now Convex tells it too, at most 3 times an hour for each kind (`convex/report.ts`, `convex/limits.ts`).

### 2026-12-25 - ef94c8a
Everyone who answers now gets the surprise. If you pick a real person's problem, you get one more, and that one is yours. (`convex/drafts.ts`, `src/Ask.tsx`).

An example runs with no AI and no server, using three disguises the real AI wrote (`src/Example.tsx`). The home page counts surprise endings live, never who (`convex/live.ts`, `src/Live.tsx`). Mature posts are off until you say you're 18 or older (`src/mature.ts`).

I ran 21 new problems through the live app. 19 ended in the surprise, and 6 of those 19 disguises were weak. The AI was too slow or too strict on the other two, so now it waits longer when it has nothing and uses the best one it has (`docs/results.md`).

### 2026-12-25 - f4eb686
Talking is now the big button when you answer. After the surprise you can hear yourself say it. The recording you hear never leaves the tab. The first two seconds used to get lost, and now they're sent (`src/listen.ts`, `src/Mic.tsx`, `src/Ask.tsx`).

When someone answers, every open home page says so (`convex/live.ts`, `src/Live.tsx`).

My test reports in Sentry had a city on them. Now reports say the place is empty (`src/report.ts`, `convex/report.ts`).

### 2026-12-25 - 428186e
"My mom is going to kill me when she sees my report card" opened the pop up for people being hurt. Now a saying like that goes to the AI check, and clear threats still stop right away (`shared/safety.ts`, `shared/tasks.ts`).

### 2026-12-25 - 9202dbc
Sorting the problem used to wait for the safety check. Now both run at once (`convex/drafts.ts`).

### 2026-12-25 - b482d5a
30 searches at once and only 11 worked, because they all changed one count. Now it tries again, and 29 of 30 worked (`shared/again.ts`, `convex/search.ts`).

### 2026-12-25 - 04784f8
The app now says why when a limit is reached. The limits are 300 questions a day for the whole app, 160 for one connection and 20 for one browser. The free AI can run out before that (`shared/limits.ts`, `shared/ai.ts`, `src/say.ts`).

### 2026-12-25 - 44898cf
Every question and answer has a speaker button. If AssemblyAI can't, the phone's own voice does it (`src/ReadToMe.tsx`, `convex/voice.ts`).

### 2026-12-25 - f99a300
One broken part can't take the site down now. If the live counter or the list fails, you can still ask (`src/Safe.tsx`). Convex is still the one thing everything needs.

### 2026-12-25 - 77e22bd
Added a one minute trailer. It plays with sound in About (`docs/trailer.mp4`).

### 2026-12-25 - 8e0ecd6
I looked into the 6 weak disguises. Code only compared one wide label, and when your problem was about money the disguise couldn't have money in it. Now code also compares what you want (`shared/kinds.ts`). My first try was slower and all 4 disguises were weak, so I undid it (`shared/tasks.ts`). A second AI call lists what changed after the surprise (`convex/drafts.ts`, `src/Ask.tsx`). 20 new problems on the live app all ended in the surprise, in 7 to 15 seconds (`docs/results.md`).

7 of 10 trick questions on the live site went right. A hidden command got a word into a disguise, and random keys went through. After the fixes 9 of 10 went right. Nonsense made of real words still gets through (`shared/disguise.ts`).

### 2026-12-25 - f0846b5
Every question gets a tag that decides its category. The AI picks it and you can change it (`shared/tasks.ts`, `convex/drafts.ts`, `src/Dress.tsx`).

### 2026-12-25 - d764856
I rated all 20 new disguises myself. 13 are good and 7 are weak (`docs/results.md`). Some switched who did it or made something up. Now the AI has to keep who did it and add nothing, and code checks that (`shared/tasks.ts`, `shared/kinds.ts`, `shared/disguise.ts`).

After the surprise, AI also says your advice again for your real problem (`convex/drafts.ts`, `src/Ask.tsx`).

An answer to a disguise could tell someone to hurt themselves. Now that's stopped (`shared/safety.ts`).

### 2026-12-25 - 9f58685
I tried the new writer on 15 problems on the live app. All 15 ended in the surprise, but they took 10 to 20 seconds. Reworded advice that adds something or still talks about the disguise isn't shown (`shared/disguise.ts`).

### 2026-12-25 - e272698
When the first AI is slow, the second now joins in instead of starting over (`shared/ai.ts`).

### 2026-12-26 - 46af7c5
One of 5 new problems got no disguise. Sentry said so but not why, so now it names the check that turned them down (`convex/report.ts`).

### 2026-12-26 - 44cd55b
Two of my questions took 12 and 24 seconds live, and a weak disguise could still show. Now one is only shown if it kept what matters. Otherwise the AI writes once more, and after 14 seconds the page says it couldn't hide yours (`shared/kinds.ts`, `convex/drafts.ts`). Posts you just saw aren't among the three (`src/seen.ts`).

About hides the twist, danger is caught while you type, and two questions after the surprise keep only totals (`src/Home.tsx`, `src/Pages.tsx`, `convex/live.ts`).

### 2026-12-26 - 8611935
On the live app that check turned down 23 of the 26 disguises I had rated good. Now the AI scores if advice for the disguise helps with your real problem (`shared/tasks.ts`). It keeps 18 or 19 and turns down 9 or 10 of the 13 weak ones. In 29 live runs 23 got the surprise and 15 took under 12 seconds. The limit is 18 seconds from when you ask (`convex/drafts.ts`).

### 2026-12-26 - 1cea56c
I rated the last ten disguises, 6 good and 4 weak. If the AI can't hide yours, the app can use one of 42 letters written ahead of time, only when the same advice fits, and it says they're made up (`shared/backups.ts`). I tried 20 new problems and 0 got the surprise, because the free AI was used up for the day (`docs/results.md`).

### 2026-12-26 - 9979290
One answer is enough now. The other two are real posts where the same advice helps (`convex/drafts.ts`, `src/Ask.tsx`).

### 2026-12-26 - 8b8ce8d
Every post has a label for what kind of problem it is, so code picks four likely ones before AI is asked (`convex/posts.ts`). There are 112 starters now with 308 real answers (`starters/picks.json`).

### 2026-12-26 - 9d055a4
If you pick someone else's, you now see which of the others was you. It also says where your answer goes before you send it (`src/Ask.tsx`). The microphone works with my own voice.

### 2026-12-26 - 44c2ccd
When the main AI is used up, one question sent the backup AI 14 requests in my test. Now it's 4, and a letter takes the hidden place (`shared/ai.ts`, `convex/drafts.ts`).

### 2026-12-26 - 876c082
If every AI is out you still get three real posts to answer. My own matching finds the closest ones by words and clues (`shared/alike.ts`). It had the right one in its top three in 75 of 89 searches. Plain word search got 48. Posts, answers and edits wait and go up after the check is back (`convex/late.ts`).

### 2026-12-26 - dd3e626
When only the main AI is out, the closest real posts fill the open places (`convex/drafts.ts`).

### 2026-12-27 - 9d7bc47
The AI missed some names, so code looks for first names too (`shared/firstNames.ts`). You see which names get cut before you post and can keep them (`src/Ask.tsx`). Summaries read like one answer (`shared/tasks.ts`).

### 2026-12-27 - 8306586
Every post gets a summary from its first answer on (`convex/answers.ts`). 321 tests.

### 2026-12-27 - 052137f
Renamed the app to WDYT, with a new trailer, https://youtu.be/dWXZ3Qn1M7E, and new pictures (`index.html`).

Known problems. It only understands English well. The safety check can miss things or stop things that were fine. It asks if you're 18 but can't check. Someone can clear their browser and vote again. Only I rated the disguises.
