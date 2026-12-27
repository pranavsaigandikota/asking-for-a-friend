# Build notes

The details behind [hackathon.md](../hackathon.md), so the log can stay short.

## Before the first commit

It started as a private tool where you pasted a problem. Now it's a public board where you help someone before you post.

### Asking

Asking checks for danger in code, then one AI call checks the question, picks a topic, finds names and suggests a title. Your own words are the default. Rewording only runs if you ask, and it's thrown away if a number or a fact changed. You get three similar problems, and one can be your own in disguise. You answer one, see what others said, pick a look and a name, and post (`convex/drafts.ts`, `shared/tasks.ts`, `shared/disguise.ts`, `src/Ask.tsx`).

A new post waits 12 seconds before anyone else can see it, so it can be undone, and undoing opens the draft again as it was. AI writes a new title when the story changed, in the same call as the safety check (`convex/drafts.ts`, `convex/posts.ts`, `src/Toast.tsx`).

### Safety

Questions are only stopped for violence, hate, pure rage or danger, and then a pop up shows where to get help. Sex advice is fine (`shared/tasks.ts`, `src/Support.tsx`).

Settings has a switch for mature content. Posts, answers and summaries about things like sex, drugs, drinking or gambling get a Mature label from the AI and from a word list in code, and the server leaves them out for anyone who turned them off (`shared/safety.ts`, `src/mature.ts`, `convex/posts.ts`, `convex/answers.ts`).

The new rules for what gets stopped were tried on qwen3-vl:8b-instruct with 51 questions I wrote and labeled, and all 51 came out right. Rewording kept every fact in 12 of 14, and the other two were thrown away (`shared/tasks.ts`).

### Reading and answering

Questions can be voted up or down. Popular ones go on top. Mature ones stay off the main page until they have 5 more upvotes than downvotes (`shared/rank.ts`, `convex/posts.ts`).

Threads have answers, votes, reports and an AI summary that is rebuilt when an answer it used is deleted (`convex/answers.ts`, `convex/posts.ts`, `src/Thread.tsx`).

Every post has a private link to edit or delete it from anywhere, worked out from the post and its writer's code. Changed words are checked before they replace the old ones (`convex/people.ts`, `convex/posts.ts`, `src/Thread.tsx`).

### Vent mode

Vent mode turns a ramble into a post. What was really said gets the safety check, so tidying it can't hide that someone needs help. On a small local model it once made up a sentence, so code now throws out sentences built from words you never said (`convex/voice.ts`, `shared/disguise.ts`, `src/Vent.tsx`).

### Search and starters

Search goes by meaning with a small nudge for shared words. On a local model that put the right question first in 30 of the 32 longer practice searches. Counting both the same only got 21 (`shared/closeness.ts`, `convex/search.ts`, `starters/fresh.json`). The numbers for the model that runs online are in [results.md](results.md).

When there's no AI, my own matching takes over (`shared/alike.ts`). Convex's word search only looks at the first 16 words, so on a long question it mostly matched on filler.

The 112 starter questions have 308 real answers from Stack Exchange, each with its credit and license, which is CC BY-SA (`tools/starters.ts`, `starters/starters.json`).

### A review of my own code

It found 12 problems, and all are fixed. Names people make up and text the AI writes are now checked before they go public. Limits also count by internet connection, using a code that can't be traced after a day. The numbers for search moved to their own table, so loading the first 12 posts went from about 90 KB to about 9 KB (`convex/limits.ts`, `convex/people.ts`, `convex/schema.ts`).

## Smaller numbers from later

* Checking and sorting a problem at the same time (9202dbc). With a pretend AI that takes 1.5 seconds each time, the wait went from 6.2 to 4.7 seconds
* A crowd at once (b482d5a). On my own computer 45 out of 45 questions at once go through
