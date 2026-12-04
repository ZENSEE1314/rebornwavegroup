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
- Looks: the SVG in `public/index.html` (hair `#hairG`, eyes `#irisG`, outfit `#knitG`) and colours
  in `public/stage.css`.
- Voice: `pitch` and `rate` in `public/stage.js`. A studio-quality voice (ElevenLabs, OpenAI TTS)
  would replace the `speechSynthesis` call there.

## Not included yet

- Her answers are spoken and captioned on the stream; they are not typed back into TikTok's chat
  (TikTok has no public API for that).
- Lip movement follows the speech rhythm, not exact mouth shapes per sound.

Tests: `npm test`.
