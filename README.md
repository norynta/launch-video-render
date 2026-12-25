# Launch video renderer

Makes a short launch video from the public pages of a website. It runs on GitHub Actions for Norynta's launch video service.

- `text.mjs` picks the words from the page's own headings. Nothing is invented.
- `render.mjs` opens the page in Chromium, takes pictures, draws the scenes and joins them with ffmpeg.
- `voice.py` reads the words aloud with Kokoro (Apache 2.0), an AI voice.
- `job.mjs` asks the service for work and hands the files back. It signs in with GitHub's own identity token, so this repository holds no secret. Logs never name a customer or a website.

Test it: `node render.mjs https://norynta.com/ out`
