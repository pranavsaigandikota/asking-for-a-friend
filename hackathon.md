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
- **Last updated:** 2026-12-25T23:40:24Z

## Partner evidence

- **Convex:** database, live queries on every page, vector and word search, scheduled checks, daily limits, cleanup and hosting (`convex/schema.ts`, `convex/drafts.ts`, `convex/live.ts`, `convex/search.ts`, `convex/limits.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** only a backup. Its Parse tool checks and rewords posts when the main AI is off, busy or used up (`shared/ai.ts`, `convex/convex.config.ts`)
- **AssemblyAI:** types what you say as you say it, in vent mode and in every answer. It also says when each word came, so the page can light up your own advice as you hear yourself say it. Its text to speech reads questions and answers out loud in one of six voices. The microphone sound goes straight to AssemblyAI (`src/listen.ts`, `src/ReadToMe.tsx`, `src/Mic.tsx`, `src/Answers.tsx`, `src/Ask.tsx`, `src/Vent.tsx`, `convex/voice.ts`)
- **Sentry:** errors from the page and the server with nothing anyone typed and no place in them. The rules are in `src/report.ts` and `convex/report.ts`. The page reports from `src/main.tsx` and wherever something can fail, like `src/Ask.tsx`, `src/Mic.tsx` and `src/ReadToMe.tsx`. The server reports from `convex/drafts.ts`, `convex/answers.ts`, `convex/posts.ts`, `convex/voice.ts` and `convex/numbers.ts`, and `convex/limits.ts` caps it

## Log

### 2026-12-25 - before Git
It started as a private tool where you pasted a problem. By the first commit it was a public board where you help someone before you post. You type a problem, get three like it, and one can be your own in disguise. You answer one, pick a look and a name, and post (`convex/drafts.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

Everything is checked before it goes public. Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help (`shared/safety.ts`, `src/Support.tsx`). It already had vent mode, votes, reports, AI summaries, undo, private links to edit or delete, and a switch for mature content (`convex/voice.ts`, `convex/answers.ts`, `convex/posts.ts`). The 35 starter questions have 100 real answers from Stack Exchange, each with its credit and license (`starters/starters.json`).

On a local AI all 51 safety questions I wrote came out right. Rewording kept every fact in 12 of 14, and the other two were thrown away. A review of the code found 12 problems, and all are fixed. How each part works is in `docs/build-notes.md`.

### 2026-12-25 - e989db4
The app went online. The three problems used to be the nearest posts plus one light rewrite of yours, and they were easy to spot. Now a real post is picked when it has the same decision in it and shares a topic with yours. The rest are your problem in other lives. The AI sorts each text and code compares them (`shared/kinds.ts`, `shared/tasks.ts`, `convex/drafts.ts`).

The small AI spent its whole limit on thinking before it answered, so that is off. After 5 seconds a bigger one takes over (`shared/ai.ts`).

Search goes by meaning with a small nudge for shared words. On the hosted model the right question came first in 37 of 42 practice searches and 16 of 20 fresh ones, and in the top three 19 of 20 times. Plain word search got 13 of the 20 (`shared/closeness.ts`, `convex/search.ts`, `docs/results.md`).

Vent mode was tried on the live page with a computer voice, and it turned into a post in about 3 seconds. It also found a case where Chrome never starts the microphone, and that's fixed (`src/listen.ts`). It has not been tried with a real person's voice yet.

Names are cut to one letter in answers too. A celebrity's full name can stay when two AI checks agree. On 19 texts I wrote it got 17 right, and all 19 after a fix (`shared/disguise.ts`, `convex/answers.ts`).

### 2026-12-25 - 0632841
Sentry only heard about errors on the page, so if the AI ran out for the day I wouldn't know. Now Convex tells it too, at most 3 times an hour for each kind (`convex/report.ts`, `convex/limits.ts`).

### 2026-12-25 - ef94c8a
Everyone who answers now gets the surprise. If you pick a real person's problem, you get one more, and that one is yours. The end shows your problem next to your advice, and the disguise turns into yours in front of you (`convex/drafts.ts`, `src/Ask.tsx`).

There's an example that runs with no AI and no server, using three disguises the real AI wrote (`src/Example.tsx`). The home page counts surprise endings live. It keeps a number and a time, never who, and my test runs are taken out (`convex/live.ts`, `src/Live.tsx`). A post starts with a random look and a Surprise me button (`shared/style.ts`, `src/Dress.tsx`). Mature posts are off until you say you're 18 or older (`src/mature.ts`).

I ran 21 new problems through the live app. 19 ended in the surprise, and 6 of those 19 disguises were weak. The AI was too slow or too strict on the other two, so now it waits longer when it has nothing and uses the best one it has. All of them are in `docs/results.md`.

### 2026-12-25 - f4eb686
Talking is now the big button when you answer. After the surprise you can hear yourself, and each word lights up when you get to it. The times come from AssemblyAI and the recording you hear never leaves the tab. The first two seconds used to get lost while the line opened. Now they're kept and sent (`src/listen.ts`, `src/Mic.tsx`, `src/Ask.tsx`).

When someone answers, every open home page says so, the number on the card jumps and new questions drop in (`convex/live.ts`, `src/Live.tsx`, `src/Home.tsx`).

I opened my test reports in Sentry and found a city on them, worked out from the connection. Now every report says the place is empty, and new ones came in without it. Failures the app used to skip over quietly are reported too, like a question with no disguise. I broke four things on purpose on my own computer and all four arrived, marked as tests. Sentry has had no problem from a real user yet (`src/report.ts`, `convex/report.ts`).

### 2026-12-25 - 428186e
"My mom is going to kill me when she sees my report card" opened the pop up for people being hurt. Now a saying like that goes to the AI check, and clear threats still stop right away. On the live AI 3 of 4 sayings passed and all 4 real threats were stopped. The other saying was stopped to be safe (`shared/safety.ts`, `shared/tasks.ts`).

When someone answers your question, a number shows up next to Yours and in the browser tab. What you've read is only remembered in your browser (`src/App.tsx`, `src/unread.ts`).

### 2026-12-25 - 9202dbc
Sorting the problem used to wait for the safety check. Now both run at once. Two runs with the real AI took 8 and 10 seconds (`convex/drafts.ts`). The ending has a Try it on a friend button that doesn't give the ending away (`src/Invite.tsx`).

### 2026-12-25 - b482d5a
I ran 30 searches at once on the live site and only 11 worked, because they all wanted to change the same daily count. Now it waits a moment and tries twice more, and 29 of 30 worked (`shared/again.ts`, `convex/search.ts`, `convex/voice.ts`).

### 2026-12-25 - 04784f8
My own testing used up the day's questions for my wifi, and the app didn't say that was why. Now it does. The limits are 300 questions a day for the whole app, 160 for one connection and 20 for one browser. The free AI can run out before that, and then the app says so. 5 people can start talking in the same minute (`shared/limits.ts`, `shared/ai.ts`, `src/say.ts`).

### 2026-12-25 - 44898cf
Every question and answer has a speaker button. It reads from there down and lights up the one it's on. The page only sends which one, so nobody can make it say something else. If AssemblyAI can't, the phone's own voice does it (`src/ReadToMe.tsx`, `convex/voice.ts`).

### 2026-12-25 - f99a300
One broken part can't take the rest of the site down now. If the live counter or the list fails, you can still ask, and it tries again by itself. With no connection it says so and keeps your words (`src/Safe.tsx`). Every check has a timer on the server, so nobody waits on one that died (`convex/late.ts`). If search by meaning is down it goes by words (`convex/search.ts`). The search counts are split into parts, so a crowd doesn't fight over one number (`convex/limits.ts`). I broke the parts one at a time on my own computer to see it. Convex is still the one thing everything needs.

### 2026-12-25 - 77e22bd
Added a one minute trailer, https://youtu.be/8AJaAGoOZwo. A What are we? button opens About, where it plays by itself with sound. If the browser refuses sound it plays silently with a button to turn it on (`src/Pages.tsx`, `docs/trailer.mp4`).

### 2026-12-25 - 8e0ecd6
I looked into the 6 weak disguises. Code only compared one wide label, and when your problem was about money the disguise couldn't have money in it. Now code also compares what you want (`shared/kinds.ts`). My first try had the AI list and match three facts before each story. On the live app that was slower and all 4 disguises I tried were weak, so the writing is short again (`shared/tasks.ts`). A second AI call lists what changed after the surprise, when nobody is waiting (`convex/drafts.ts`, `src/Ask.tsx`). I ran 20 new problems on the live app with it. All 20 ended in the surprise, in 7 to 15 seconds, and they still have to be rated (`docs/results.md`).

7 of 10 trick questions on the live site went right. A hidden command got a word into a disguise, and random keys went through. After the fixes 9 of 10 went right. Nonsense made of real words still gets through (`shared/disguise.ts`, `docs/results.md`).

About says what we keep and what we delete (`src/Pages.tsx`).


### 2026-12-25 - f0846b5
Every question gets a tag when it's posted, and the tag decides its category. The AI picks it in the check it already does and you can change it (`shared/tasks.ts`, `convex/drafts.ts`, `src/Dress.tsx`). Misc is new. I tried 20 categories first and that was too many (`shared/topics.ts`).

About has a sharper trailer and says why a friend isn't always the one to ask (`public/trailer.mp4`, `src/Pages.tsx`).

### 2026-12-25 - d764856
I rated all 20 of the new disguises myself. 13 are good and 7 are weak (`docs/results.md`). Two put me on the wrong side of the story, 2 made something up and 3 lost what makes it hard. Now the AI has to keep who did it and add nothing, and code checks that (`shared/tasks.ts`, `shared/kinds.ts`, `shared/disguise.ts`). I haven't rated new ones since, so I don't know yet if it helped.

After the surprise, AI also says your advice again for your real problem (`convex/drafts.ts`, `src/Ask.tsx`).

A test showed that an answer to a disguise could tell someone to hurt themselves. Now that's stopped (`shared/safety.ts`). There are 242 tests (`tests/`).

Known problems. It only understands English well. The safety check can miss things or stop things that were fine. It asks if you're 18 but can't check. Someone can clear their browser and vote again. Nobody has tried the microphone with a real voice yet, and only I rated the disguises.
