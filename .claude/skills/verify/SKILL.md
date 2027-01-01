---
name: verify
description: Use T&D in a real browser to check a change to index.html, without touching the shared deck.
---

# Verify T&D

```bash
node .claude/skills/verify/drive.mjs /tmp/td-shots   # about 10 s, needs Chrome and Node 22+
```

It opens `index.html` in headless Chrome at phone size, goes through the features below, and saves a screenshot after
each step. It exits with 1 and names the step if one fails. Look at the screenshots too: the script can't tell if
something looks wrong.

Supabase is replaced by a fake deck in memory. Don't check changes on the live page or a Vercel preview: both write to
the real shared deck. If Chrome isn't found, set `CHROME` to its path.

## Features, in the user's words
- **Spin**: Go! spins the wheel, and about 5 s later the question is on the card.
- **Truth / Dare**: switches the deck, the wheel's colours and the Go! button.
- **Add**: + takes one question per line.
- **Questions list**: shows each deck, with an archive button on every question.
- **Archive, restore, delete**: archive from the list or from the result card. Archived questions leave the wheel.
- **No repeats**: a question doesn't come back until the deck has been used up, even after a reload.
- **Shared deck**: other people's changes show up within 5 s. Offline, the page uses its own copy.

When you add a feature, add it here and add a step to `drive.mjs`.
