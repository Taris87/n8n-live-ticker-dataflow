# From time entry to live ticker post

An animated, interactive walkthrough of an n8n workflow. The workflow receives activity entries from a time-tracking system, turns them into short live ticker posts with a **locally hosted language model**, validates the result and hands it to a website for storage.

**Live view:** [taris87.github.io/n8n-live-ticker-dataflow](https://taris87.github.io/n8n-live-ticker-dataflow/)

The page itself is in German.

## What the page shows

- **Overview** of the data flow in five stations: time tracking → webhook → AI processing → database → live ticker
- **Workflow in detail:** every node of the n8n workflow with animated data packets, step by step or played automatically
- **Four scenarios:** successful entry, missing author, invalid AI response, webhook error
- **Data at every step:** request, items, AI output, validation result, email, stored record
- **Node details on click:** configuration and the code of the Code nodes, taken unchanged from the workflow
- **Before/after examples** and the rules of the system prompt

## The workflow

| Node | Task |
| --- | --- |
| Webhook (POST, Basic Auth) | receives new entries from the time-tracking system, error output enabled |
| Splitter (Code) | splits author and original text into separate items |
| If "Text present?" | sends only the text to the AI, the author bypasses it |
| AI Agent + Ollama (`gpt-oss:20b`) | rewrites the raw text locally into one factual sentence, output as JSON |
| Window Buffer Memory | short context for consistent wording |
| Merge + Consolidate (Code) | combines author and AI output into one item |
| JSON validator (Code) | parses the AI response and catches format errors |
| If "Error / empty?" | only lets complete records through to storage |
| DB POST (HTTP, Basic Auth) | sends the record to the website (MySQL) |
| Send Email + Stop and Error | warning email and controlled stop on errors |

## Project structure

```
index.html                         page
assets/css/style.css               styling
assets/js/flow-data.js             nodes, connections, scenarios, sample data
assets/js/flow.js                  diagram, animation, controls
assets/favicon.svg
workflow/live-ticker.workflow.json cleaned n8n export
```

No dependencies and no build step. You can open `index.html` directly in the browser.

## Publishing with GitHub Pages

1. Push the repository to GitHub.
2. Go to **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
3. Select the branch and the folder `/ (root)`, then save.

## Privacy

- All entries, names and AI texts shown are **made up**.
- Credentials, credential IDs, authorization headers, host names, IP addresses, URLs, email addresses and company and personal names have been removed.
- The page loads **no external resources** (no web fonts, no CDN), sets **no cookies** and has **no tracking**.
- The animation respects the "reduce motion" system setting: nothing starts automatically and you can step through manually.

## Importing the workflow

In n8n, use **Import from File** and load `workflow/live-ticker.workflow.json`. Afterwards, create or adjust:

- Basic Auth credentials for the webhook and the DB POST
- Ollama connection and SMTP account
- Target URL of the DB POST and the email addresses (currently placeholders on `example.com`)
