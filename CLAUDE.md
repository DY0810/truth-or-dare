# T&D

One page, `index.html`, with no build step or dependencies. How it works: `README.md`.

- Test: `node test-seeds.cjs` (about a second). For logic changes, write the failing check there first. It runs the
  script above `// flat poster palette`, so logic that needs a test goes above that line. The wheel maths has its own
  self-check: open `index.html?test` and read the console.
- To see a change work, use the `verify` skill. It runs every feature in a browser against a fake deck; the live page and
  Vercel previews write to the real shared one.
- Merging to `main` puts it live: Vercel runs the test and deploys. A failing test stops the deploy.
- The repo is public, and so is the shared deck: the key in the page is a publishable one, and anyone with the link can
  edit questions. Treat deck rows as untrusted, and put no secret or private note in this repo.
