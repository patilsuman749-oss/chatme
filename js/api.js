/* ============================================================
   ChatMe — data layer
   ------------------------------------------------------------
   The UI never touches localStorage or the network directly.
   It only calls ChatMeAPI methods.

   To connect YOUR backend, write an object with the same method
   names (see TRANSPORT CONTRACT below) and call:

       ChatMeAPI.useTransport(MyTransport);

   ...before app.js runs. Any method you leave out falls back to
   the built-in local/demo transport, so you can migrate piece by
   piece. Custom transports can call ChatMeAPI.notify() whenever
   new data arrives (e.g. from a WebSocket message).
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'chatme:v1';

  /* ---------- Built-in local transport (demo / offline) ---------- */

  function defaults() {
    return {
      me: null,
      demoMode: true,
      conversations: [
        { id: 'demo-partner', name: 'Alex Morgan', color: '#7c6cf0', online: true, unread: 0 }
      ],
      messages: {}, // { [conversationId]: Array<Message> }
      seeded: false
      // Message = { id: string, sender: 'me'|'them', text: string, ts: number }
    };
  }

  function read() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      var parsed = JSON.parse(raw);
      return Object.assign(defaults(), parsed);
    } catch (err) {
      console.warn('[ChatMe] Could not read saved data:', err);
      return defaults();
    }
  }

  function write(state) {
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    notify(state);
  }

  function uid() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  var LocalTransport = {
    init: function () { return read(); },
    getMe: function () { return read().me; },
    setMe: function (name) { var s = read(); s.me = name; write(s); },
    getDemoMode: function () { return read().demoMode; },
    setDemoMode: function (flag) { var s = read(); s.demoMode = !!flag; write(s); },
    getConversations: function () { return read().conversations; },
    getMessages: function (id) { return (read().messages || {})[id] || []; },
    sendMessage: function (id, text, sender) {
      var s = read();
      s.messages = s.messages || {};
      var msg = { id: uid(), sender: sender || 'me', text: text, ts: Date.now() };
      (s.messages[id] = s.messages[id] || []).push(msg);
      if (msg.sender === 'them') {
        var conv = s.conversations.find(function (c) { return c.id === id; });
        if (conv) conv.unread = (conv.unread || 0) + 1;
      }
      write(s);
      return msg;
    },
    markRead: function (id) {
      var s = read();
      var conv = s.conversations.find(function (c) { return c.id === id; });
      if (conv && conv.unread) { conv.unread = 0; write(s); }
    },
    clearMessages: function (id) {
      var s = read();
      s.messages = s.messages || {};
      s.messages[id] = [];
      write(s);
    },
    seedIfEmpty: function (id, message) {
      var s = read();
      if (s.seeded) return false;
      s.seeded = true;
      s.messages = s.messages || {};
      s.messages[id] = [message];
      write(s);
      return true;
    }
  };

  /* ---------- Public API ---------- */

  var listeners = new Set();
  var transport = LocalTransport;

  function notify(data) {
    listeners.forEach(function (fn) {
      try { fn(data); } catch (err) { console.error('[ChatMe] subscriber error:', err); }
    });
  }

  // Keep two tabs in sync when using the local transport.
  global.addEventListener('storage', function (event) {
    if (event.key === STORAGE_KEY) notify(read());
  });

  var api = {
    /* Replace the data source. `custom` is merged over LocalTransport. */
    useTransport: function (custom) {
      transport = Object.assign({}, LocalTransport, custom || {});
      return api;
    },

    /* Call this from a custom transport to refresh the UI. */
    notify: notify,

    subscribe: function (fn) {
      listeners.add(fn);
      return function () { listeners.delete(fn); };
    },

    init: function () { return transport.init(); },
    getMe: function () { return transport.getMe(); },
    setMe: function (name) { return transport.setMe(name); },
    getDemoMode: function () { return transport.getDemoMode(); },
    setDemoMode: function (flag) { return transport.setDemoMode(flag); },
    getConversations: function () { return transport.getConversations(); },
    getMessages: function (id) { return transport.getMessages(id); },
    sendMessage: function (id, text, sender) { return transport.sendMessage(id, text, sender); },
    markRead: function (id) { return transport.markRead(id); },
    clearMessages: function (id) { return transport.clearMessages(id); },
    seedIfEmpty: function (id, message) { return transport.seedIfEmpty(id, message); },

    /* Optional helpers used by the realtime backend. */
    ready: function () { return transport.ready ? transport.ready() : Promise.resolve(); },
    getMode: function () { return transport.getMode ? transport.getMode() : 'local'; },
    getError: function () { return transport.getError ? transport.getError() : null; },
    getInviteLink: function () { return transport.getInviteLink ? transport.getInviteLink() : ''; },
    setTyping: function (yes) { if (transport.setTyping) return transport.setTyping(yes); }
  };

  global.ChatMeAPI = api;
})(window);
