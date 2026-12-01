# ChatMe

A simple, clean, mobile-friendly chat UI — WhatsApp-style, built with plain HTML, CSS and JavaScript. No build step, no dependencies.

Right now it runs in **demo mode**: messages are saved in your browser (`localStorage`) and a fake contact replies so you can test the flow. You'll plug in your own backend using the small API layer in [`js/api.js`](js/api.js).

## Run it

- Open the `chatme` folder in VS Code, right-click `index.html` → **Open with Live Server**, or
- Double-click `index.html`, or
- From a terminal in this folder: `python -m http.server 8000` then visit `http://localhost:8000`.

Enter a name, then send a message. Open Settings (⚙️) to turn demo replies off or clear the chat.

## What's included

- Responsive layout: list view → chat view on mobile, two-pane view on desktop
- Message bubbles with timestamps and sent ticks, day separators, unread badges
- Search, emoji picker, auto-growing input, Enter-to-send (Shift+Enter for a new line)
- "typing…" indicator and simulated replies in demo mode
- Local persistence across refreshes, and cross-tab sync via `storage` events

## Files

```
chatme/
├── index.html        # markup for onboarding, list, chat, settings
├── styles.css        # all styling (mobile-first)
├── js/
│   ├── api.js        # data layer + transport contract (connect your backend here)
│   └── app.js        # UI logic
├── favicon.svg
└── README.md
```

## Connect your backend

The UI only talks to `ChatMeAPI`. Write an object implementing the methods below and load it **between** `api.js` and `app.js`:

```html
<script src="js/api.js"></script>
<script src="js/my-backend.js"></script> <!-- calls ChatMeAPI.useTransport(...) -->
<script src="js/app.js"></script>
```

```js
// js/my-backend.js — example, no framework needed
ChatMeAPI.useTransport({
  init: function () { return state; },               // { me, demoMode, conversations, messages, seeded }
  getMe: function () { return state.me; },
  setMe: function (name) { state.me = name; },
  getDemoMode: function () { return false; },         // turn demo replies off
  setDemoMode: function () {},
  getConversations: function () { return state.conversations; },
  getMessages: function (id) { return state.messages[id] || []; },
  markRead: function (id) { /* POST /api/conversations/:id/read */ },
  clearMessages: function (id) { /* DELETE /api/conversations/:id/messages */ },
  seedIfEmpty: function () { return true; },          // disable the welcome message
  sendMessage: function (id, text, sender) {
    fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId: id, text: text, sender: sender })
    });
  }
});

// Push realtime updates to the UI from a WebSocket:
var socket = new WebSocket('wss://your-server.example/chat');
socket.onmessage = function (event) {
  var data = JSON.parse(event.data);
  // 1) merge data into `state`
  // 2) tell the UI to re-render:
  ChatMeAPI.notify();
};
```

Every method you leave out falls back to the built-in local transport, so you can migrate one piece at a time. Suggested endpoints:

- `GET  /api/conversations`
- `GET  /api/conversations/:id/messages`
- `POST /api/messages` — `{ conversationId, text, sender }`
- `POST /api/conversations/:id/read`
- WebSocket for incoming messages / typing / presence

Message shape: `{ id, sender: 'me' | 'them', text, ts }` where `ts` is a timestamp in milliseconds. Conversation shape: `{ id, name, color?, online?, unread? }`.

## Push to GitHub from VS Code

This folder has a local git repository. Since GitHub is already connected in VS Code:

1. Open the `chatme` folder in VS Code.
2. Open the **Source Control** panel (left sidebar).
3. Click **Publish to GitHub** → choose a name and public/private → done.

Or from a terminal:

```bash
git remote add origin https://github.com/<your-username>/chatme.git
git branch -M main
git push -u origin main
```
