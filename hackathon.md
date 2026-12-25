# Hackathon log

- **Project:** Asking for a Friend
- **Event:** Build Break
- **What it does:** You help a stranger with their problem, then find out it was secretly your own, and then you can post it and ask strangers what they would do.
- **Live app:** https://secret-seahorse-637.convex.site
- **Repo:** https://github.com/pranavsaigandikota/asking-for-a-friend
- **Frontend:** Convex static hosting
- **Convex deployment:** secret-seahorse-637
- **Components:** @convex-dev/rate-limiter, @convex-dev/static-hosting
- **Partner stack:** convex, firecrawl, sentry, assemblyai
- **Convex features:** schema, indexes, queries, mutations, actions, vector search, full-text search, scheduled functions, crons, realtime queries, paginated queries
- **Auth:** none
- **AI models:** @cf/google/gemma-4-26b-a4b-it, with @cf/meta/llama-3.3-70b-instruct-fp8-fast when it's slow, @cf/baai/bge-base-en-v1.5 (picked by `tools/set-keys.mjs`), nomic-embed-text and qwen3-vl:8b-instruct for local testing
- **Started:** 2026-12-25T01:32:00Z
- **Last updated:** 2026-12-25T20:02:00Z

## Partner evidence

- **Convex:** database, live queries on every page, vector and word search, scheduled checks, daily limits, cleanup and hosting (`convex/schema.ts`, `convex/drafts.ts`, `convex/live.ts`, `convex/search.ts`, `convex/limits.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** only a backup. Its Parse tool checks and rewords posts when the main AI is off, busy or used up (`shared/ai.ts`, `convex/convex.config.ts`)
- **Sentry:** errors from the page and the server with nothing anyone typed and no place in them. The rules are in `src/report.ts` and `convex/report.ts`. The page reports from `src/main.tsx` and wherever something can fail, like `src/Ask.tsx`, `src/Mic.tsx` and `src/aloud.tsx`. The server reports from `convex/drafts.ts`, `convex/answers.ts`, `convex/posts.ts`, `convex/voice.ts` and `convex/numbers.ts`, and `convex/limits.ts` caps it
- **AssemblyAI:** types what you say as you say it, in vent mode and in every answer. It also says when each word came, so the page can light up your own advice as you hear yourself say it. Its text to speech reads questions and answers out loud in one of six voices. The microphone sound goes straight to AssemblyAI (`src/listen.ts`, `src/aloud.tsx`, `src/Mic.tsx`, `src/Answers.tsx`, `src/Ask.tsx`, `src/Vent.tsx`, `convex/voice.ts`)

## Log

### 2026-12-25 - before Git
It started as a private tool where you pasted a problem. Now it's a public board where you help someone before you post.

Asking checks for danger in code, then one AI call checks the question, picks a topic, finds names and suggests a title. Your own words are the default. Rewording only runs if you ask, and it's thrown away if a number or a fact changed. You get three similar problems, and one can be your own in disguise. You answer one, see what others said, pick a look and a name, and post (`convex/drafts.ts`, `shared/tasks.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

Settings has a switch for mature content. Posts, answers and summaries about things like sex, drugs, drinking or gambling get a Mature label from the AI and from a word list in code, and the server leaves them out for anyone who turned them off (`shared/safety.ts`, `src/mature.ts`, `convex/posts.ts`, `convex/answers.ts`).

Questions can be voted up or down. Popular ones go on top. Mature ones stay off the main page until they have 5 more upvotes than downvotes (`shared/rank.ts`, `convex/posts.ts`).

Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help. Sex advice is fine (`shared/tasks.ts`, `src/Support.tsx`).

Every post has a private link to edit or delete it from anywhere, worked out from the post and its writer's code. Changed words are checked before they replace the old ones (`convex/people.ts`, `convex/posts.ts`, `src/Thread.tsx`).

Threads have answers, votes, reports and an AI summary that is rebuilt when an answer it used is deleted (`convex/answers.ts`, `convex/posts.ts`, `src/Thread.tsx`).

A new post waits 12 seconds before anyone else can see it, so it can be undone, and undoing opens the draft again as it was. AI writes a new title when the story changed, in the same call as the safety check (`convex/drafts.ts`, `convex/posts.ts`, `src/Toast.tsx`).

Vent mode turns a ramble into a post. What was really said gets the safety check, so tidying it can't hide that someone needs help. On a small local model it once made up a sentence, so code now throws out sentences built from words you never said (`convex/voice.ts`, `shared/disguise.ts`, `src/Vent.tsx`).

The new rules for what gets stopped were tried on qwen3-vl:8b-instruct with 51 questions I wrote and labeled, and all 51 came out right. Rewording kept every fact in 12 of 14, and the other two were thrown away (`shared/tasks.ts`).

Search goes by meaning with a small nudge for shared words. That put the right question first in 30 of 32 practice searches. Counting both the same only got 21 (`shared/closeness.ts`, `convex/search.ts`, `starters/fresh.json`).

Added 35 starter questions with 100 real answers from Stack Exchange, each with its credit and license (`tools/starters.ts`, `starters/starters.json`).

A review of the code found 12 problems, and all are fixed now. Names people make up and text the AI writes are now checked before they go public. Limits also count by internet connection, using a code that can't be traced after a day. The numbers for search moved to their own table, so loading the first 12 posts went from about 90 KB to about 9 KB (`convex/limits.ts`, `convex/people.ts`, `convex/schema.ts`).

### 2026-12-25 - online
The three problems you pick from used to be the nearest posts plus one light rewrite of yours. They were easy to spot. Now a real post is picked when it has the same decision in it and shares a topic with yours. The rest are your problem in other lives. The AI sorts each text by topic and by what has to be decided, and code compares those. (`shared/kinds.ts`, `shared/tasks.ts`, `convex/drafts.ts`).

The small AI model spent its whole limit on thinking before it answered, so that is turned off. After 5 seconds a bigger model takes over (`shared/ai.ts`).

On the hosted search model the right question came first in 37 of 42 practice searches and 16 of 20 fresh ones, and in the top three 19 of 20 times (`shared/closeness.ts`).

Vent mode was tried on the live page with a computer voice, and it turned into a post in about 3 seconds. It also found a case where Chrome never starts the microphone, and that's fixed (`src/listen.ts`). It has not been tried with a real person's voice yet.

Names are cut down to one letter in answers now, not only in questions. A celebrity's full name can stay, but only when two separate AI checks agree. On 19 texts I wrote it got 17 right, and all 19 after a fix (`shared/disguise.ts`, `shared/tasks.ts`, `convex/answers.ts`).

### 2026-12-25 - server reports
Sentry only heard about errors on the page, so if the AI ran out for the day I wouldn't know. Now Convex tells it too. At most 3 times an hour for each kind (`convex/report.ts`, `convex/limits.ts`).

### 2026-12-25 - ef94c8a
Everyone who answers now gets the surprise. If you pick a real person's problem, you get one more, and that one is yours. The end shows your problem next to your advice, and the disguise turns into yours in front of you (`convex/drafts.ts`, `src/Ask.tsx`).

There's an example that runs in the page with no AI and no server, using three disguises the real AI wrote (`src/Example.tsx`). Once someone gets a surprise ending, the home page counts them live. It keeps a number and a time, never who, and test runs are taken out of it (`convex/live.ts`, `src/Live.tsx`). A post starts with a random look and a Surprise me button (`shared/style.ts`, `src/Dress.tsx`). Mature posts are off until you say you're 18 or older (`src/mature.ts`).

I ran 21 new problems through the live app. 19 ended in the surprise. The AI was too slow or too strict on the other two, so now it waits longer when it has nothing and uses the best one it has. All of them are in `docs/results.md`, next to a test of search by meaning against plain word search.

### 2026-12-25 - f4eb686
Talking is now the big button when you answer. Words land as you say them and the liquid moves with your voice. After the surprise you can hear yourself, and each word lights up when you get to it. The times come from AssemblyAI and the sound never leaves the tab (`src/listen.ts`, `src/Mic.tsx`, `src/Ask.tsx`). The first two seconds used to get lost while the line opened. Now they're kept and sent.

When someone answers, every open home page says so, the number on the card jumps and new questions drop in (`convex/live.ts`, `src/Live.tsx`, `src/Home.tsx`).

I opened my test reports in Sentry and found a city on them. Sentry works it out from the connection. Now every report says the place is empty, and new ones came in without it (`src/report.ts`, `convex/report.ts`). Failures the app used to skip over quietly are reported too, like a question with no disguise or a voice line that dropped. I broke four things on purpose on my own computer and all four arrived, marked as tests. Sentry has had no problem from a real user yet.

### 2026-12-25 - 428186e
"My mom is going to kill me when she sees my report card" opened the pop up for people being hurt. Now a saying like that goes to the AI check, and clear threats still stop right away. On the live AI 3 of 4 sayings passed and all 4 real threats were stopped. The other saying was stopped to be safe (`shared/safety.ts`, `shared/tasks.ts`).

When someone answers your question, a number shows up next to Yours and in the browser tab, on whatever page you're on. What you've read is only remembered in your browser (`src/App.tsx`, `src/unread.ts`).

### 2026-12-25 - 9202dbc
Sorting the problem used to wait for the safety check. Now both run at once. With a pretend AI that takes 1.5 seconds each time, the wait went from 6.2 to 4.7 seconds. Two runs with the real AI took 8 and 10 seconds (`convex/drafts.ts`). The ending has a Try it on a friend button that sends the link without giving the ending away (`src/Invite.tsx`).

### 2026-12-25 - b482d5a
I ran 30 searches at once on the live site and only 11 worked. Everyone counts against the same daily limit, and they all wanted to change that number in the same moment. Now it waits a moment and tries twice more. On my own computer 45 out of 45 questions at once go through (`shared/again.ts`, `convex/search.ts`, `convex/voice.ts`, `src/Home.tsx`).

### 2026-12-25 - 04784f8
My own testing used up the day's questions for my wifi, and the app didn't say that was why. Now it does. It takes up to 300 questions a day instead of 100, and if the free AI runs out before that, it says so (`shared/limits.ts`, `shared/ai.ts`, `src/say.ts`).

### 2026-12-25 - read out loud
Every question and answer has a speaker button. It reads from there down and lights up the one it's on. The page only sends which one, so nobody can make it say something else. If AssemblyAI can't, the phone's own voice does it (`src/aloud.tsx`, `convex/voice.ts`).

### 2026-12-25 - when something breaks
One broken part can't take the rest of the site down now. If the live counter or the list fails, you can still ask, and it tries again by itself. With no connection it says so and keeps your words (`src/Safe.tsx`). Every check has a timer on the server, so nobody waits on one that died (`convex/late.ts`). If search by meaning is down it goes by words. Sentry gets its reports on the side (`convex/search.ts`, `convex/report.ts`). I broke the parts one at a time on my own computer to see it. Convex is still the one thing everything needs. There are 220 tests (`tests/`).

### 2026-12-25 - what are we
A What are we? button on the home page opens About, where the trailer plays by itself (`src/Pages.tsx`).
