# Hackathon log

- **Project:** Asking for a Friend
- **Event:** Build Break
- **What it does:** Ask strangers what they would do, after helping someone with a problem like yours that might secretly be your own.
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
- **Last updated:** 2026-12-25T15:48:27Z

## Partner evidence

- **Convex:** database, live queries, vector and word search, scheduled checks, daily limits, cleanup and hosting (`convex/schema.ts`, `convex/drafts.ts`, `convex/search.ts`, `convex/crons.ts`, `convex/convex.config.ts`)
- **Firecrawl:** backup AI that checks and rewords posts through Parse when the main one is off, busy or used up (`shared/ai.ts`, `convex/convex.config.ts`)
- **AssemblyAI:** vent mode types what you say live for up to two minutes, then you post it as is or AI turns it into a post. You can also talk to answer someone. The server hands the browser a 15 second pass and the sound goes straight to AssemblyAI. (`convex/voice.ts`, `src/listen.ts`, `src/Vent.tsx`, `src/Mic.tsx`)
- **Sentry:** error reports from the page with everything people typed removed, and reports from Convex when the AI or the microphone pass gives up, with a fixed word for what failed and why (`convex/report.ts`, `convex/drafts.ts`, `convex/answers.ts`, `convex/voice.ts`, `src/report.ts`)

## Log

### 2026-12-25 - server reports
Sentry only heard about errors on the page, so if the AI ran out for the day I wouldn't know. Now Convex tells it too, at most 20 times an hour. A test report from the live server was accepted (`convex/report.ts`, `convex/limits.ts`).

### 2026-12-25 - online
The three problems you pick from used to be the nearest posts plus one light rewrite of yours. Asking about a gift for a girl who is 8 gave a gift for a niece turning 7 next to two posts about something else, so it was easy to spot. Now a real post only shows up if it has the same decision in it and shares a topic with yours. The rest are your problem in other lives, like picking new tools or a big dinner for a garden club. If nobody asked anything like it, all three are yours, and the page says so after you answer. The AI sorts each text by topic and by what has to be decided, and code compares those, because asking the AI "would they notice?" got a yes for almost everything. It takes about 8 to 10 seconds (`shared/kinds.ts`, `shared/tasks.ts`, `convex/drafts.ts`).

The app is on Convex with the free keys in place. The small AI model was spending its whole limit on thinking before it answered, so that is turned off. If it takes longer than 5 seconds, a bigger model answers instead (`shared/ai.ts`).

On the hosted search model the right question came first in 37 of 42 practice searches and 16 of 20 fresh ones, and in the top three 19 of 20 times (`shared/closeness.ts`).

Vent mode was tried on the live page with a computer voice. The words came in as it talked and turned into a post in about 3 seconds. That test also found that Chrome never starts the microphone when the computer's speaker is stuck, so the app no longer asks for a speaker (`src/listen.ts`). It has not been tried with a real person's voice yet.

Posting, undo, the edit link, delete, reports and the help pop up were all tried on the live page, and the test posts were removed.

Names are cut down to one letter in answers now, not only in questions. A celebrity's full name can stay, but only when two separate AI checks agree. On 19 texts I wrote it got 17 right at first. After fixing both misses it got all 19 (`shared/disguise.ts`, `shared/tasks.ts`, `convex/answers.ts`).

The page has search and share tags, a share picture, `robots.txt` and a sitemap (`index.html`, `public/`).

### 2026-12-25 - before Git
It started as a private tool where you pasted a problem. That was replaced by a public board where you help someone before you post.

Asking checks for danger in code, then one AI call checks the question, picks a topic, finds names and suggests a title. Your own words are the default. Rewording only runs if you ask, and it's thrown away if a number or a fact changed. You get three similar problems, and one can be your own in disguise. You answer one, see what others said, pick a look and a name, and post (`convex/drafts.ts`, `shared/tasks.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

Settings has a switch for mature content, on by default. Posts, answers and summaries about things like sex, drugs, drinking or gambling get a Mature label from the AI and from a word list in code, and the server leaves them out for anyone who turned them off (`shared/safety.ts`, `src/mature.ts`, `convex/posts.ts`, `convex/answers.ts`).

Questions can be voted up or down. Popular ones go on top, using a score that only changes when someone votes so the database can sort by it. Mature ones stay off the main page until they have 5 more upvotes than downvotes (`shared/rank.ts`, `convex/posts.ts`).

Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help. Sex advice is fine (`shared/tasks.ts`, `src/Support.tsx`).

Every post has a private link to edit or delete it from anywhere. It's worked out from the post and its writer's code, so there's nothing extra to store. Changed words are checked before they replace the old ones (`convex/people.ts`, `convex/posts.ts`, `src/Thread.tsx`).

Threads have answers, votes, reports and an AI summary that is rebuilt when an answer it used is deleted (`convex/answers.ts`, `convex/posts.ts`, `src/Thread.tsx`).

A new post waits 12 seconds before anyone else can see it, so it can be undone, and undoing opens the draft again as it was. Reports can be taken back too. AI writes a new title when the story changed, in the same call as the safety check (`convex/drafts.ts`, `convex/posts.ts`, `src/Toast.tsx`).

Vent mode turns a ramble into a post. What was really said gets the safety check, so tidying it can't hide that someone needs help. While trying it on a small local model, it once made up a sentence and the AI fact check missed it, so code now throws out sentences built from words the person never said. (`convex/voice.ts`, `shared/disguise.ts`, `src/Vent.tsx`).

The new rules for what gets stopped were tried on qwen3-vl:8b-instruct with 51 questions I wrote and labeled, and all 51 came out right. Rewording kept every fact in 12 of 14, and the other two were thrown away (`shared/tasks.ts`).

Search was measured and changed. Joining the meaning and word lists equally put the right question first in 21 of 32 practice searches. Going by meaning with a small nudge for shared words got 30 of 32, so that is what it uses. On 20 new searches run once in the app it was first 16 times and in the top three 19 times (`shared/closeness.ts`, `convex/search.ts`, `starters/fresh.json`).

Added 35 starter questions with 100 real answers from Stack Exchange, each with its credit and license (`tools/starters.ts`, `starters/starters.json`). 169 tests cover the rules and the backend (`tests/rules.test.ts`, `tests/app.test.ts`).

A review of the code found 12 problems. 11 are fixed. The last one was measuring how close two questions have to be with the hosted model, which is done now. Names people make up and text the AI writes are now checked before they go public. Limits also count by internet connection, using a code that can't be traced after a day. The numbers for search moved to their own table, so loading the first 12 posts went from about 90 KB to about 9 KB (`convex/limits.ts`, `convex/people.ts`, `convex/schema.ts`).
