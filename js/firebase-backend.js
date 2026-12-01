/* ============================================================
   ChatMe — Firebase backend (anonymous auth + Cloud Firestore)
   ------------------------------------------------------------
   Loaded after api.js and before app.js. If firebase-config.js
   is still a placeholder (or the SDK cannot load), this file
   does nothing and the app keeps working in local demo mode.

   Data model:
     users/{uid}                  { name, online, typingIn, lastSeen }
     rooms/{roomId}               { createdAt, members[] }
     rooms/{roomId}/messages/{id} { text, sender, senderName, ts, readBy[] }

   The room id is a shared secret: invite others with ?chat=<roomId>.
   ============================================================ */
(function (global) {
  'use strict';

  var API = global.ChatMeAPI;
  var cfg = global.FIREBASE_CONFIG;
  var f = global.firebase;

  function configured() {
    return !!(f && f.apps && cfg && cfg.apiKey && cfg.apiKey.indexOf('PASTE_') !== 0 &&
      cfg.projectId && cfg.projectId.indexOf('YOUR_') !== 0);
  }

  if (!configured()) {
    console.info('[ChatMe] Firebase not configured — using local demo mode. Fill js/firebase-config.js to enable it.');
    return;
  }

  var app = f.apps.length ? f.app() : f.initializeApp(cfg);
  var auth = f.auth();
  var db = f.firestore();
  var FieldValue = f.firestore.FieldValue;

  /* ---------- room id (invite link) ---------- */
  var ROOM_KEY = 'chatme:room:v1';
  var NAME_KEY = 'chatme:firebase-name';

  function makeRoomId() {
    return 'r' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  }

  var fromUrl = new URLSearchParams(global.location.search).get('chat');
  if (fromUrl) global.localStorage.setItem(ROOM_KEY, fromUrl);
  var roomId = global.localStorage.getItem(ROOM_KEY);
  if (!roomId) { roomId = makeRoomId(); global.localStorage.setItem(ROOM_KEY, roomId); }

  function inviteLink() {
    return global.location.origin + global.location.pathname + '?chat=' + encodeURIComponent(roomId);
  }

  /* ---------- local cache ---------- */
  var cache = {
    me: global.localStorage.getItem(NAME_KEY) || null,
    uid: null,
    conversations: [{ id: roomId, name: 'Waiting for a friend…', color: '#0aa47e', online: false, unread: 0, typing: false }],
    messages: {},
    seeded: true,
    demoMode: false,
    error: null
  };
  cache.messages[roomId] = [];

  var roomRef = db.collection('rooms').doc(roomId);
  var messagesRef = roomRef.collection('messages');
  var meRef = null;
  var listenerUid = null;
  var unsubscribers = [];
  var unsubUser = null;

  function notify() { API.notify(); }

  function saveName(name) {
    cache.me = name || null;
    if (name) global.localStorage.setItem(NAME_KEY, name);
    else global.localStorage.removeItem(NAME_KEY);
  }

  /* ---------- auth ---------- */
  function signIn() {
    return auth.signInAnonymously().then(function (credential) {
      cache.uid = credential.user.uid;
      meRef = db.collection('users').doc(cache.uid);
      return meRef.get();
    }).then(function (snapshot) {
      var data = snapshot.data() || {};
      if (data.name && !cache.me) saveName(data.name);
      return meRef.set({
        name: cache.me || 'Guest',
        online: true,
        typingIn: '',
        lastSeen: FieldValue.serverTimestamp()
      }, { merge: true });
    }).then(function () {
      return roomRef.set({
        createdAt: FieldValue.serverTimestamp(),
        members: FieldValue.arrayUnion(cache.uid)
      }, { merge: true });
    }).then(function () {
      attachListeners(); // rebind realtime listeners to the current user
    });
  }

  var authChain = signIn();

  var readyPromise = authChain.then(function () {
    attachListeners();
    return cache;
  }).catch(function (err) {
    cache.error = (err && err.message) || String(err);
    console.error('[ChatMe] Firebase setup failed:', err);
    return cache; // let the UI load so the user can see the error toast
  });

  /* ---------- realtime listeners ---------- */
  function attachListeners() {
    if (listenerUid === cache.uid) return;
    listenerUid = cache.uid;

    unsubscribers.forEach(function (off) { try { off(); } catch (e) {} });
    unsubscribers = [];
    if (unsubUser) { try { unsubUser(); } catch (e) {} unsubUser = null; }

    unsubscribers.push(messagesRef.orderBy('ts').onSnapshot(function (snapshot) {
      var list = [];
      var unread = 0;
      snapshot.forEach(function (doc) {
        var data = doc.data() || {};
        var mine = data.sender === cache.uid;
        var readBy = data.readBy || [];
        if (!mine && readBy.indexOf(cache.uid) === -1) unread++;
        list.push({
          id: doc.id,
          sender: mine ? 'me' : 'them',
          text: data.text || '',
          ts: (data.ts && data.ts.toMillis) ? data.ts.toMillis() : (data.ts || Date.now()),
          read: mine ? readBy.length > 0 : true
        });
      });
      cache.messages[roomId] = list;
      cache.conversations[0].unread = unread;
      cache.error = null;
      notify();
    }, function (err) {
      console.error('[ChatMe] messages listener failed:', err);
      cache.error = (err && err.message) || String(err);
      notify();
    }));

    unsubscribers.push(roomRef.onSnapshot(function (snapshot) {
      var members = (snapshot.data() || {}).members || [];
      var other = members.filter(function (uid) { return uid !== cache.uid; })[0];
      if (unsubUser) { try { unsubUser(); } catch (e) {} unsubUser = null; }
      if (other) {
        unsubUser = db.collection('users').doc(other).onSnapshot(function (userSnapshot) {
          var user = userSnapshot.data() || {};
          cache.conversations[0].name = user.name || 'Chat partner';
          cache.conversations[0].online = !!user.online;
          cache.conversations[0].typing = user.typingIn === roomId;
          notify();
        });
      } else {
        cache.conversations[0].name = 'Waiting for a friend…';
        cache.conversations[0].online = false;
        cache.conversations[0].typing = false;
        notify();
      }
    }, function (err) {
      console.error('[ChatMe] room listener failed:', err);
    }));
  }

  /* ---------- Firebase transport ---------- */
  var FirebaseTransport = {
    init: function () { return cache; },

    ready: function () { return readyPromise; },
    getMode: function () { return 'firebase'; },
    getError: function () { return cache.error; },
    getInviteLink: function () { return inviteLink(); },

    getMe: function () { return cache.me; },
    setMe: function (name) {
      if (!name) {
        saveName(null);
        authChain = authChain.then(function () { return auth.signOut(); }).then(function () { return signIn(); });
        return authChain;
      }
      saveName(name);
      return authChain.then(function () {
        return meRef ? meRef.set({ name: name }, { merge: true }) : null;
      }).then(function () { notify(); });
    },

    getDemoMode: function () { return false; },
    setDemoMode: function () {}, // demo replies are disabled with a real backend

    getConversations: function () { return cache.conversations; },
    getMessages: function (id) { return cache.messages[id] || []; },

    sendMessage: function (id, text) {
      return authChain.then(function () {
        return messagesRef.add({
          text: text,
          sender: cache.uid,
          senderName: cache.me || 'Guest',
          ts: Date.now(),
          readBy: []
        });
      }).then(function (ref) {
        return { id: ref.id, sender: 'me', text: text, ts: Date.now(), read: false };
      }).catch(function (err) {
        console.error('[ChatMe] send failed:', err);
        cache.error = (err && err.message) || String(err);
        notify();
        throw err;
      });
    },

    markRead: function () {
      if (!cache.uid) return;
      messagesRef.get().then(function (snapshot) {
        var batch = db.batch();
        var count = 0;
        snapshot.forEach(function (doc) {
          var data = doc.data() || {};
          var readBy = data.readBy || [];
          if (data.sender !== cache.uid && readBy.indexOf(cache.uid) === -1 && count < 500) {
            batch.update(doc.ref, { readBy: FieldValue.arrayUnion(cache.uid) });
            count++;
          }
        });
        if (count) return batch.commit();
      }).catch(function (err) {
        console.error('[ChatMe] markRead failed:', err);
      });
    },

    clearMessages: function () {
      return messagesRef.get().then(function (snapshot) {
        var batch = db.batch();
        var count = 0;
        snapshot.forEach(function (doc) {
          if (count < 500) { batch.delete(doc.ref); count++; }
        });
        if (count) return batch.commit();
      }).catch(function (err) {
        console.error('[ChatMe] clearMessages failed:', err);
      });
    },

    seedIfEmpty: function () { return true; }, // no fake welcome message with a real backend

    setTyping: function (yes) {
      if (!meRef || !cache.uid) return;
      meRef.set({ typingIn: yes ? roomId : '' }, { merge: true }).catch(function () {});
    }
  };

  global.addEventListener('pagehide', function () {
    if (meRef) meRef.set({ online: false, lastSeen: Date.now() }, { merge: true }).catch(function () {});
  });

  API.useTransport(FirebaseTransport);
})(window);
