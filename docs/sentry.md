# What Sentry gets

One report from the page and one from the server, both from 25 December 2026. They're tests I made on my own computer. The first real one came on 26 December, when search by meaning was down on the live site for a few minutes.

This is the whole list in Sentry that day. I caused all six on purpose to see if they arrive.

![Six issues in Sentry. Each one only has a fixed word like search broke or question used_up](sentry-issues.png)

The app had another name then, so I covered it in the picture.

Two of them only say "(removed)". The app didn't know what failed there, or it was from before I made reports say one of my own words.

## From the page

I typed "my sister Maya stole 400 dollars from me" into the box and then made the page crash with a phone number in the error message. This is all that was sent, with only the address key left out. The rules are in [src/report.ts](../src/report.ts).

```json
{
  "event_id": "1abc9e2c8c234c969789722de411ec75",
  "timestamp": 1798218033.545,
  "platform": "javascript",
  "level": "error",
  "environment": "test",
  "sdk": {
    "name": "sentry.javascript.react",
    "version": "11.29.0",
    "packages": [{ "name": "npm:@sentry/react", "version": "11.29.0" }],
    "integrations": ["EventFilters", "FunctionToString", "ConversationId", "BrowserApiErrors", "Breadcrumbs", "Console", "GlobalHandlers", "LinkedErrors", "Dedupe", "HttpContext", "CultureContext", "BrowserSession"],
    "settings": { "infer_ip": "never" }
  },
  "user": { "geo": {} },
  "tags": {},
  "exception": {
    "values": [
      {
        "type": "TypeError",
        "value": "(removed)",
        "stacktrace": {
          "frames": [
            { "filename": "esm-D9KtcTxM.js", "function": "n", "lineno": 22, "colno": 773 },
            { "filename": "<anonymous>", "function": "?", "lineno": 1, "colno": 23 }
          ]
        }
      }
    ]
  }
}
```

When the app already knows what failed, `value` and the `code` tag are one of my own fixed words, like `ask_failed` or `voice_dropped`.

## From the server

This is what `npx convex run report:check` sends. The id and the time here are examples, and the rest is always the same. Sentry took it. The rules are in [convex/report.ts](../convex/report.ts).

```json
{
  "event_id": "4f0d8c1e2b7a49d3a5c6e7f801234567",
  "timestamp": 1798218060,
  "platform": "node",
  "level": "error",
  "logger": "convex",
  "environment": "test",
  "tags": { "code": "check_test", "side": "server" },
  "fingerprint": ["server", "check", "test"],
  "exception": { "values": [{ "type": "ServerGaveUp", "value": "check test" }] },
  "user": { "geo": {} }
}
```

A real one looks the same with other words in it, like `question used_up` or `disguise late`. When no disguise was good enough there's one more tag, `against`, with the name of the check that turned down the most, like `number` or `phrase`.

## A real problem it showed me

What I saw: my first test reports had a city and a country on them in Sentry.

Why: the app never sent a place. Sentry works it out from the internet connection when a report doesn't say. Turning off `userInfo` in the settings didn't stop it.

The fix: every report now has an empty place in it, the `"geo": {}` above, and Sentry keeps nothing. I sent four more marked reports to find out which way works, and the city was gone. It's in commit f4eb686, in both files, and tests check it stays that way.
