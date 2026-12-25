# Asking for a friend

You always know what your friend should do. It's harder when it's you.

[Try it here](https://secret-seahorse-637.convex.site/)

![The home page, with a box to type what's going on and colorful cards with questions](public/share.png)

This is a place to ask strangers what they would do. You type what's going on, and before you post it you help someone else first. You get three problems like yours, pick one and say what you'd do.

Some of the three can be your own problem. AI puts it into a different life so you don't notice, and you find out after you answer. If nobody has asked anything like yours yet, all three are yours.

## Try it

1. Type something that's bugging you, or press the microphone and say it. As you type, it shows people who asked something close.
2. Press Ask. You get three problems. Pick one and answer it.
3. See if it was yours, and see what other people said.
4. Pick a color, a pattern, a font and a name, then post it. You have 10 seconds to undo it before anyone can see it.
5. Save your private link somewhere safe. It lets you edit or delete the post from any phone or computer.

There's no login. Search your name with an @ in front to find your post again.

## What it does

* Your own words go up, with names cut down to one letter. That goes for answers too. Only a celebrity's full name can stay
* If you don't want people to recognize how you write, AI can reword it, and you can switch back
* AI writes a short title for every question, and you can change it. If you change your story it writes a new one
* Search goes by meaning, so "friend owes me money" finds people who used other words
* Every question with three answers or more gets a short summary of what people said
* You can upvote or downvote questions, so good ones go on top and new ones still get seen
* There are 14 colors, 10 patterns and 3 fonts to make a post yours
* You can undo a post or a report for 10 seconds
* You can mark answers as helpful, and good ones move up
* You can edit or delete your post whenever you want. A changed post is checked again first

## How it stays safe

The first check runs before anything is saved. If you say you want to hurt yourself or someone is hurting you, nothing gets posted and a pop up shows a real helpline for your country.

You can ask about almost anything, and that includes sex advice. Questions are only stopped for violence, hate, pure rage, or when someone is in danger. The pop up says why and where to find help. Links and phone numbers have to come out before you can post.

Then AI checks every question, answer and new name before anyone sees it. If you use the AI's wording, that gets checked too, once for facts that changed and once for safety. If the AI is down, nothing goes up. Three reports from different places hide a post.

The version with names in it is deleted once it's checked. Anything you don't post is deleted within a day.

To stop spam I count how much comes from one internet connection in a day. The address is never saved. I only keep a scrambled code that stops working the next day.

Some questions and answers mention things like sex, drugs, drinking or gambling. Those say Mature on them, and you can turn them off in Settings. They also stay off the main page until they have 5 more upvotes than downvotes. You can still find them by topic or search.

## What it's built with

Convex runs all of it. That's the database, the live updates, the search, the daily limits, the cleanup and the hosting.

Search doesn't use the chat AI at all. A small model turns each question into numbers once, and Convex compares the numbers. The numbers sit in their own table so loading the page stays light.

Firecrawl is the backup AI. If the first one is busy or used up for the day, Firecrawl's Parse does the checking and rewording.

AssemblyAI runs vent mode. You press Vent and talk for up to two minutes while it types what you say. Then you can post it as is, or let AI turn it into a post. You read it and can change it before it goes anywhere. A post with a new number or a sentence you never said is thrown out. You can also talk instead of typing when you answer someone. The sound goes straight from your browser to AssemblyAI, and my server never gets it. Until its key is set, you can still open Vent and type.

Sentry tells me when something breaks, on the page or on the server. If the AI is down or used up for the day, Convex tells Sentry which part gave up and why in one or two words. Everything people typed is removed before a page report is sent, and a server report never has any of it to begin with.

The main AI can be any server that speaks the OpenAI format. It's set up for the free models on Cloudflare.

## Does the search work

I wrote 42 searches to tune it with. Then I wrote 20 new ones and ran them once. The right question came first 16 times and was in the top three 19 times. The live app uses a different model and got the same 16 and 19. It could change with more posts.

To run it yourself, use `npm run try-matching starters/fresh.json`.

## The research

In studies, people reasoned more wisely about someone else's problem than their own. In another one, people who gave advice felt more motivated than people who got it. That's where the idea comes from.

Nobody has tested this app in a study. It's for thinking things over. It isn't professional advice. [The studies and what's weak about them](docs/research.md)

## The starter questions

The 35 questions marked Starter are parts of real posts from Stack Exchange, with real answers. I didn't change the words, I only left some sentences out. Each one links to who wrote it and to its license, which is CC BY-SA. The titles and summaries on them were written by AI.

## What it can't do yet

* It only understands English well
* The safety check can miss things, and it can stop things that were fine
* There's no age check, so a younger person sees the Mature posts too unless they're turned off
* Without a login, someone can clear their browser and vote again
* If you lose your browser and your private link, you can still find your post by its name but you can't change or delete it
* Someone who knows you could still recognize your story

## Run it

```
npm install
npx convex dev
npm run dev
```

Then `npm run load-starters` adds the starter questions. `npm test` runs the tests. On Windows, `SET-KEYS.cmd` asks for the free AI keys and saves them on Convex.
