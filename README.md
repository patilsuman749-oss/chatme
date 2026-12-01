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
│   ├── api.js               # data layer + transport contract
│   ├── firebase-config.js   # ← paste your Firebase web config here
│   ├── firebase-backend.js  # Firebase auth + Firestore transport
│   └── app.js               # UI logic
├── firestore.rules  # ← paste into Firestore → Rules and publish
├── favicon.svg
└── README.md
```

## Firebase backend (already wired)

The Firebase code is in [`js/firebase-backend.js`](js/firebase-backend.js). To switch it on:

1. **Authentication** → Sign-in method → enable **Anonymous** (this is what replaces the name-only onboarding with a real Firebase identity).
2. **Firestore Database** → Create database → start in **production mode** → pick a region.
3. **Project settings** (⚙️) → Your apps → Web app (`</>`) → SDK setup and configuration → copy the six values into [`js/firebase-config.js`](js/firebase-config.js).
4. **Firestore Database → Rules** → paste the contents of [`firestore.rules`](firestore.rules) → **Publish**.
5. Run with **Live Server** (`http://localhost:...`), not by double-clicking `index.html` — Firebase Auth needs a real origin. `localhost` is authorized by default. When you deploy, add your domain under Authentication → Settings → Authorized domains.

Now the app talks to Firestore in real time and demo replies switch off automatically. To chat with a second person:

- Click the 🔗 button in the chat header to copy an **invite link**.
- Open that link on another device, or in a private/incognito window (a normal second tab shares the same anonymous login). Enter a different name there.
- Messages, read receipts (✓ → ✓✓), typing indicator and presence all update live.

Data model: `users/{uid}`, `rooms/{roomId}`, `rooms/{roomId}/messages/{messageId}`. The room id in the invite link is the shared secret — keep the link private. If you later want proper access control, restrict room reads/writes to `request.auth.uid in resource.data.members`.

Until you fill in `firebase-config.js`, the app keeps running in local demo mode, so nothing breaks.

## Connect a different backend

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
