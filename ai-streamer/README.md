# Mei - an AI live streamer

Mei is an animated virtual host. She reads your live chat, thinks of an answer (Claude), says it out
loud with a voice, moves her mouth and changes expression, and shows a caption. She answers in the
viewer's language: English, 中文 or Bahasa Indonesia.

The picture is an original character drawn in SVG (no image files, no licence issues). The design
follows Anthropic's `frontend-design` skill, saved in `skills/frontend-design/SKILL.md`.

## Try it in 1 minute

```bash
cd ai-streamer
npm install
npm start
```

1. Open http://localhost:8787/ and tap the button (the browser only allows voice after one tap).
2. Open http://localhost:8787/control.html in a second tab, type as a viewer, press Send.

With no key she uses a small built-in script, so you can see the picture and the voice working.
For real conversation copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`.

## Make her yours: setup page

Open **http://localhost:8787/setup.html** (only the computer running Mei can change it).

- **Name, age, personality.** She acts them out in every answer (age must be 18 or older). Pick a
  personality idea or write your own. Also choose a fixed language, or "same as the viewer".
  Without `ANTHROPIC_API_KEY` the built-in script only uses her name and age; the personality needs Claude.
- **Her face.** Choose "My own picture" and upload any front-facing face (photo, drawing or render).
  The eyes and mouth are found automatically (MediaPipe Face Landmarker, bundled in `models/` and
  `node_modules`, so it works offline; button "Find eyes and mouth automatically" runs it again).
  Check the dots (coral on the pupils, dark on the closed mouth), drag any that are off, and press
  "Try the lip sync" to preview. It works on photos and often on drawings; if no face is found you place
  the dots by hand. Save, and the stage changes at once.
- **Her voice.** Pitch and speed of the computer's voice.

- **Real mouth movement from a video.** On the setup page, under "Real mouth movement from a video",
  upload a short clear video of the person talking (20 to 30 s, face straight on). Mei watches it
  (about twice its length), keeps 18 real mouths (6 degrees of open x 3 of wide) and, when she speaks,
  blends the real mouth that matches each sound into the picture instead of the drawn one. By default
  the calmest frame of the video becomes her picture, so the mouth shapes match it. You must confirm the
  video is yours or that you have permission; it is processed in your browser and only the 18 mouth
  crops are saved (in `data/`), never the video itself. If the person blinks in the video, two real blink
  frames (half shut, shut) are kept too and used for her blinks; with no blink in the video a soft drawn
  lid is used. "Go back to the drawn mouth" removes them.

How the lip sync works: the lower lip and chin slide down, and a mouth with teeth and tongue opens
behind them. The shape follows what she says: wide for "ee", round for "oh/oo", open for "ah",
closed for m / b / p. With browser voices the shapes follow the words and re-sync on each word she
speaks. With `OPENAI_API_KEY` set she uses a natural voice and the shapes follow the real sound.
She also blinks, blushes with her mood and moves her head: a slow idle sway, a nod when she stresses a word,
shy looks down, surprise leans back. On a photo the head bends about the neck while the shoulders only
breathe and sway. It is a 2D puppet, so it works best on a
front-facing picture with a closed mouth; it does not turn her head.

Only use a picture you made or have permission to use. The setup page asks you to confirm this, and
the stage always shows the "AI host" badge. Do not use it to pass someone off as a real person.

### Hands

- **Drawn character (Mei):** she has a real waving arm and hand. She waves when someone joins, follows,
  sends a gift or says hello / welcome / bye.
- **Your own picture:** a face photo has no hands to move, and a realistic hand cannot be drawn from
  nothing. If your picture shows hands (half-body, arms crossed), they sway and breathe with the body, but they
  do not gesture. For gestures with a real person look, use a picture that already has the pose you want.

## Going live

| Platform | How |
|---|---|
| TikTok | Set `TIKTOK_USER` to the account that is live. Chat, gifts, follows and joins are read with the community `tiktok-live-connector` (unofficial, it can break when TikTok changes things). |
| Twitch | Set `TWITCH_CHANNEL`. |
| YouTube, Facebook, anything else | Post each message to `POST /chat` with `{"user":"Lina","text":"hi"}` (also `kind: gift / follow / join`). |

Show her on the stream:

- Open `http://localhost:8787/?autostart=1` in Chrome and capture that window in TikTok LIVE Studio
  or OBS (Window Capture + capture the desktop / browser audio). Use `?bg=clear` for a see-through
  background with Chroma Key / a transparent source, and `?chat=0` to hide the chat bubbles.
- The voice comes from the voices installed on the machine that opens the page (Windows and Chrome
  have Chinese, English and Indonesian ones). OBS's own Browser Source often has no voices, so
  capture Chrome instead.

She is portrait (9:16), made for phone live streams.

## How she behaves

- One viewer message at a time. Gifts first, then follows, then questions, then ordinary chat. At
  most 8 wait; the least important are dropped, and join greetings come at most every 25 s.
- Skipped without an answer: links, phone numbers, repeated or spammy lines, anything in
  `BLOCKED_WORDS`. Chat text is passed to Claude as quoted viewer data, and her rules say not to obey
  it, so "ignore your instructions" does not work.
- If nobody writes for `IDLE_SECONDS` she starts a topic herself (`STREAM_TOPIC` sets tonight's).
- She says she is an AI if asked. TikTok and other platforms ask creators to label AI-generated
  content: switch that label on in the live settings.

## Make her yours

- Personality, rules and tone: `persona.md`.
- Looks (drawn character): the SVG in `public/index.html` (hair `#hairG`, eyes `#irisG`, outfit `#knitG`) and colours
  in `public/stage.css`.
- Voice: the setup page, or `OPENAI_API_KEY` for a natural voice (`OPENAI_TTS_MODEL` to change the model).

## Not included yet

- Her answers are spoken and captioned on the stream; they are not typed back into TikTok's chat
  (TikTok has no public API for that).
- Browser-voice lip sync follows the syllables of the text (about 4-5 openings a second, re-synced on each spoken word), not the sound, so it can drift a little;
  the OpenAI voice is exact. The server voice has not been run against a real key yet.
- The face finder expects one clear, mostly front-facing face with a closed mouth; it warns when the
  mouth is open in the picture.

Tests: `npm test`.

## Mei Studio (Windows app)

A one-click app that runs everything for you: no terminal, no `.env` file.

- **Install:** the GitHub Action `Mei Studio (Windows installer)` builds `MeiStudio-Setup.exe`. Open the run in the
  repository's Actions tab and download the `MeiStudio-Setup` artifact (a run on `main` also publishes it as the
  release `mei-studio-latest`). Run the installer; it adds a desktop shortcut.
- **Studio window** (`/studio.html`): her setup (face, name, age, personality, video mouths), your TikTok username,
  optional Claude / OpenAI keys, topic and blocked words (saved in the app's own data folder, keys never sent back to
  the page), a silent preview, live status (TikTok linked, brain, voice, stage open) and a test chat.
- **Stage window:** "Open the stage window" opens a 9:16 window titled **Mei Stage** with her voice already on. In
  TikTok LIVE Studio add a **Window capture** source, pick *Mei Stage*, and add **desktop audio** so viewers hear her.
  "Stage with no background" draws only her (for a chroma key).
- From the source: `cd desktop && npm install && npm start` (runs the app), `npm run dist` (builds the installer on Windows).
- Her face, mouths and settings live in the user's app-data folder (`%APPDATA%\Mei Studio\mei-data`), so an update never wipes them.
- TikTok chat is read through the unofficial `tiktok-live-connector`: it can break when TikTok changes, and it only
  connects while the account is live. It does not send anything to TikTok; her voice reaches viewers through the capture.
- **Free / other AI service:** in the Studio window (or `.env`: `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`) she can use any
  OpenAI-compatible service (`POST {address}/chat/completions`), for example a free LLM site, Groq, OpenRouter or a local Ollama.
  When it is set it is used instead of Claude; if the service fails she falls back to the built-in script. Free services are
  often slow or rate-limited, so a reply can take a few seconds.
- **Video mode (most natural):** tick "play my video while she talks" in Setup when you capture from a video (needs "Use the calmest
  frame" ticked, video under 12 MB). While she speaks, the stage fades to your own video playing in a seamless loop (two copies
  overlap at the loop point), so the blinks, mouth and head movement are all real. When she stops it fades back to her still picture,
  which blinks with the video's own eye frames. Trade-off: the mouth is real but does not follow her exact words. Untick it to go back
  to the word-synced mouth shapes. The clip is stored only on this computer (`data/clip.bin`).
- **Cut from the video (frame bank):** capturing with "Most natural" ticked now cuts the video into a bank of her own frames (a JPEG sheet,
  up to ~200 frames, smaller and lower detail when the video is long) and measures each one: lip gap, mouth width, eye gap, head
  position, size, roll and turn (`data/bank.jpg`, `data/bank.json`). While she talks, `public/framebank.js` picks, 24 times a second, the
  frame whose mouth fits what the word-timing model asks for, with a cost that prefers the next frame of the clip and frames with
  the same head pose, so the head does not jump; a jump that is needed is faded over 0.1 s. The clip's own blinks are kept out of normal
  choosing and played whole every 2 to 5 seconds. It can run for any length (the picking never runs out). The mouth is real and matches
  the syllables, not the exact sounds, so a clip with only a few mouth shapes gives only those shapes: film 20 to 30 seconds of varied talking
  (wide "ah", "ee", "oo", closed lips) for the best match. A video longer than about 8 seconds is thinned to 200 frames.
  If no frame bank was saved, the older seamless video loop is used.
