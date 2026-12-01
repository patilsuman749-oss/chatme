/* ============================================================
   ChatMe — UI logic
   All data comes from / goes to ChatMeAPI (see js/api.js).
   ============================================================ */
(function () {
  'use strict';

  var API = window.ChatMeAPI;
  var $ = function (id) { return document.getElementById(id); };

  var el = {
    onboarding: $('onboarding'),
    onboardingForm: $('onboardingForm'),
    nameInput: $('nameInput'),
    app: $('app'),
    conversationList: $('conversationList'),
    searchInput: $('searchInput'),
    myAvatar: $('myAvatar'),
    myName: $('myName'),
    chatAvatar: $('chatAvatar'),
    chatName: $('chatName'),
    chatStatus: $('chatStatus'),
    messages: $('messages'),
    typing: $('typingIndicator'),
    typingLabel: $('typingLabel'),
    composer: $('composer'),
    messageInput: $('messageInput'),
    sendButton: $('sendButton'),
    backButton: $('backButton'),
    inviteButton: $('inviteButton'),
    attachButton: $('attachButton'),
    emojiButton: $('emojiButton'),
    emojiPanel: $('emojiPanel'),
    openSettings: $('openSettings'),
    settingsModal: $('settingsModal'),
    settingsName: $('settingsName'),
    demoToggle: $('demoToggle'),
    saveSettings: $('saveSettings'),
    clearChatButton: $('clearChatButton'),
    switchUserButton: $('switchUserButton'),
    toast: $('toast')
  };

  var activeId = null;
  var toastTimer = null;
  var replyTimer = null;
  var typingTimer = null;
  var typingDebounce = null;

  var AVATAR_COLORS = ['#0aa47e', '#7c6cf0', '#ef7c5a', '#2f80ed', '#d9518f', '#f2a93b', '#45aab3', '#8e6bb5'];
  var EMOJIS = ['😀', '😂', '😍', '🥰', '😎', '🤔', '👍', '👎', '❤️', '🔥', '🎉', '🙏', '👋', '😊', '😅', '😭', '🤝', '💯', '✨', '🚀', '☕', '🍕', '🐱', '🌈'];

  /* ---------- helpers ---------- */

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }

  function colorFor(name) {
    var hash = 0;
    String(name || '').split('').forEach(function (ch) { hash = (hash * 31 + ch.charCodeAt(0)) >>> 0; });
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  function setAvatar(node, name, color) {
    node.textContent = initials(name);
    node.style.background = color || colorFor(name);
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function formatTime(ts) {
    var d = new Date(ts);
    var h = d.getHours();
    var suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return h + ':' + pad(d.getMinutes()) + ' ' + suffix;
  }

  function isSameDay(a, b) {
    var da = new Date(a), db = new Date(b);
    return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
  }

  function formatListTime(ts) {
    if (!ts) return '';
    if (isSameDay(ts, Date.now())) return formatTime(ts).replace(' ', '').toLowerCase();
    var yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    if (isSameDay(ts, yesterday)) return 'Yesterday';
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function dayLabel(ts) {
    if (isSameDay(ts, Date.now())) return 'Today';
    var yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    if (isSameDay(ts, yesterday)) return 'Yesterday';
    return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  }

  function getConversation(id) {
    return (API.getConversations() || []).find(function (c) { return c.id === id; }) || null;
  }

  function lastMessage(id) {
    var list = API.getMessages(id);
    return list.length ? list[list.length - 1] : null;
  }

  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.add('hidden'); }, 2600);
  }

  function scrollToBottom() {
    requestAnimationFrame(function () { el.messages.scrollTop = el.messages.scrollHeight; });
  }

  /* ---------- rendering ---------- */

  function renderConversations() {
    var query = el.searchInput.value.trim().toLowerCase();
    var conversations = (API.getConversations() || []).filter(function (c) {
      if (!query) return true;
      var last = lastMessage(c.id);
      return c.name.toLowerCase().indexOf(query) !== -1 ||
        (last && last.text.toLowerCase().indexOf(query) !== -1);
    });

    if (!conversations.length) {
      el.conversationList.innerHTML = '<p class="empty-list">No chats found.</p>';
      return;
    }

    el.conversationList.innerHTML = conversations.map(function (c) {
      var last = lastMessage(c.id);
      var preview = last ? ((last.sender === 'me' ? 'You: ' : '') + last.text) : 'Say hello 👋';
      var previewClass = last ? 'conv-preview' : 'conv-preview empty';
      return '' +
        '<button class="conversation' + (c.id === activeId ? ' active' : '') + '" type="button" data-id="' + escapeHTML(c.id) + '" role="listitem">' +
          '<span class="avatar" style="background:' + escapeHTML(c.color || colorFor(c.name)) + '">' + escapeHTML(initials(c.name)) + '</span>' +
          '<span class="conv-body">' +
            '<span class="conv-top"><span class="conv-name">' + escapeHTML(c.name) + '</span>' +
              '<span class="conv-time">' + escapeHTML(formatListTime(last && last.ts)) + '</span></span>' +
            '<span class="conv-bottom"><span class="' + previewClass + '">' + escapeHTML(preview) + '</span>' +
              (c.unread ? '<span class="badge">' + escapeHTML(c.unread) + '</span>' : '') +
            '</span>' +
          '</span>' +
        '</button>';
    }).join('');
  }

  function renderChat() {
    var conv = getConversation(activeId);
    if (API.getMode() === 'firebase') {
      if (conv && conv.typing) {
        el.typingLabel.textContent = (conv.name || 'They').split(' ')[0] + ' is typing…';
        el.typing.classList.remove('hidden');
      } else {
        el.typing.classList.add('hidden');
      }
    }
    if (!conv) {
      el.chatName.textContent = '';
      el.chatStatus.textContent = '';
      el.messages.innerHTML = '<div class="empty-state"><h2>ChatMe</h2><p>Select a chat to start talking.</p></div>';
      return;
    }

    setAvatar(el.chatAvatar, conv.name, conv.color);
    el.chatName.textContent = conv.name;
    el.chatStatus.textContent = conv.online ? 'online' : 'offline';

    var messages = API.getMessages(activeId);
    if (!messages.length) {
      el.messages.innerHTML = '<div class="empty-state"><h2>' + escapeHTML(conv.name) + '</h2><p>No messages yet. Say hello 👋</p></div>';
      return;
    }

    var html = '';
    var previousDay = null;
    messages.forEach(function (m) {
      var day = new Date(m.ts).toDateString();
      if (day !== previousDay) {
        html += '<div class="day-sep"><span>' + escapeHTML(dayLabel(m.ts)) + '</span></div>';
        previousDay = day;
      }
      var out = m.sender === 'me';
      html += '' +
        '<div class="msg-row ' + (out ? 'out' : 'in') + '">' +
          '<div class="bubble">' +
            '<div class="bubble-text">' + escapeHTML(m.text) + '</div>' +
            '<div class="msg-meta"><span>' + escapeHTML(formatTime(m.ts)) + '</span>' +
              (out ? '<span class="tick" title="' + (m.read === false ? 'Sent' : 'Read') + '">' +
                (m.read === false ? '✓' : '✓✓') + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
    });
    el.messages.innerHTML = html;
    scrollToBottom();
  }

  function renderProfile() {
    var me = API.getMe() || 'You';
    setAvatar(el.myAvatar, me);
    el.myName.textContent = me;
  }

  function render() {
    renderConversations();
    renderChat();
    renderProfile();
  }

  function updateSendState() {
    el.sendButton.disabled = !el.messageInput.value.trim();
  }

  function autoResize() {
    el.messageInput.style.height = 'auto';
    el.messageInput.style.height = Math.min(el.messageInput.scrollHeight, 120) + 'px';
  }

  /* ---------- demo replies ---------- */

  function hideTyping() {
    clearTimeout(typingTimer);
    el.typing.classList.add('hidden');
  }

  function pickReply(text) {
    var t = String(text).toLowerCase();
    var random = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
    if (/^(hi|hello|hey|yo)\b/.test(t)) return random(['Hey! 👋', 'Hi there!', 'Hello 😊']);
    if (/how are you|how r u|how's it going/.test(t)) return "I'm doing well, thanks! How about you?";
    if (/\b(thanks|thank you|ty)\b/.test(t)) return random(["You're welcome! 😊", 'Anytime 👍']);
    if (/\b(bye|goodbye|cya|see you)\b/.test(t)) return 'Talk soon! 👋';
    if (/\?$/.test(t)) return random(['Good question 😄', 'Let me get back to you on that.', 'Hmm, what do you think?']);
    return random(['Got it 👍', 'Sounds good!', 'Haha, nice 😄', 'Sure thing!', 'Tell me more…', 'Okay!']);
  }

  function scheduleReply(conversationId, incomingText) {
    if (!API.getDemoMode()) return;
    clearTimeout(replyTimer);
    hideTyping();

    var conv = getConversation(conversationId);
    var name = conv ? conv.name.split(' ')[0] : 'They';

    typingTimer = setTimeout(function () {
      if (!API.getDemoMode()) { hideTyping(); return; }
      el.typingLabel.textContent = name + ' is typing…';
      el.typing.classList.remove('hidden');
    }, 450);

    replyTimer = setTimeout(function () {
      hideTyping();
      if (!API.getDemoMode()) return;
      API.sendMessage(conversationId, pickReply(incomingText), 'them');
      if (activeId === conversationId) API.markRead(conversationId);
    }, 1700);
  }

  /* ---------- actions ---------- */

  function showOnboarding() {
    el.app.classList.add('hidden');
    el.onboarding.classList.remove('hidden');
  }

  function showApp() {
    el.onboarding.classList.add('hidden');
    el.app.classList.remove('hidden');

    // One friendly welcome message, only on first run.
    API.seedIfEmpty('demo-partner', {
      id: 'welcome',
      sender: 'them',
      text: "Hi! I'm Alex 👋 This is a demo chat — try sending me a message.",
      ts: Date.now() - 60000
    });

    var conversations = API.getConversations() || [];
    if (window.innerWidth > 768 && conversations.length) openConversation(conversations[0].id, false);
    render();
  }

  function openConversation(id, focus) {
    activeId = id;
    API.markRead(id);
    el.app.classList.add('show-chat');
    render();
    if (focus !== false && window.innerWidth > 768) el.messageInput.focus();
  }

  function sendMessage() {
    var text = el.messageInput.value.trim();
    if (!text || !activeId) return;
    var conversationId = activeId;

    API.sendMessage(conversationId, text, 'me');
    el.messageInput.value = '';
    autoResize();
    updateSendState();
    el.emojiPanel.classList.add('hidden');
    el.messageInput.focus();
    clearTimeout(typingDebounce);
    API.setTyping(false);

    scheduleReply(conversationId, text);
  }

  function signalTyping() {
    if (API.getMode() !== 'firebase') return;
    API.setTyping(true);
    clearTimeout(typingDebounce);
    typingDebounce = setTimeout(function () { API.setTyping(false); }, 1500);
  }

  function openSettings() {
    el.settingsName.value = API.getMe() || '';
    el.demoToggle.checked = !!API.getDemoMode();
    el.settingsModal.classList.remove('hidden');
  }

  function closeSettings() {
    el.settingsModal.classList.add('hidden');
  }

  /* ---------- events ---------- */

  el.onboardingForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var name = el.nameInput.value.trim();
    if (!name) return;
    Promise.resolve(API.setMe(name)).then(showApp);
  });

  el.conversationList.addEventListener('click', function (event) {
    var button = event.target.closest('.conversation');
    if (button) openConversation(button.getAttribute('data-id'));
  });

  el.searchInput.addEventListener('input', renderConversations);
  el.backButton.addEventListener('click', function () { el.app.classList.remove('show-chat'); });
  el.inviteButton.addEventListener('click', function () {
    var link = API.getInviteLink();
    if (!link) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(function () {
        toast('Invite link copied — send it to a friend.');
      }).catch(function () { toast(link); });
    } else {
      toast(link);
    }
  });
  el.composer.addEventListener('submit', function (event) { event.preventDefault(); sendMessage(); });

  el.messageInput.addEventListener('input', function () { autoResize(); updateSendState(); signalTyping(); });
  el.messageInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  });

  el.attachButton.addEventListener('click', function () {
    toast('File sharing will work once your backend is connected.');
  });

  el.emojiPanel.innerHTML = EMOJIS.map(function (e) {
    return '<button type="button" data-emoji="' + e + '" aria-label="Emoji ' + e + '">' + e + '</button>';
  }).join('');

  el.emojiButton.addEventListener('click', function (event) {
    event.stopPropagation();
    el.emojiPanel.classList.toggle('hidden');
  });

  el.emojiPanel.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-emoji]');
    if (!button) return;
    var emoji = button.getAttribute('data-emoji');
    var input = el.messageInput;
    var start = input.selectionStart, end = input.selectionEnd;
    input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
    input.focus();
    input.setSelectionRange(start + emoji.length, start + emoji.length);
    autoResize();
    updateSendState();
    el.emojiPanel.classList.add('hidden');
  });

  document.addEventListener('click', function (event) {
    if (!el.emojiPanel.contains(event.target) && event.target !== el.emojiButton && !el.emojiButton.contains(event.target)) {
      el.emojiPanel.classList.add('hidden');
    }
  });

  el.openSettings.addEventListener('click', openSettings);
  el.settingsModal.addEventListener('click', function (event) {
    if (event.target.hasAttribute('data-close-modal')) closeSettings();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeSettings();
  });

  el.demoToggle.addEventListener('change', function () {
    if (!el.demoToggle.checked) { clearTimeout(replyTimer); hideTyping(); }
  });

  el.saveSettings.addEventListener('click', function () {
    var name = el.settingsName.value.trim() || API.getMe();
    API.setMe(name);
    API.setDemoMode(el.demoToggle.checked);
    if (!el.demoToggle.checked) { clearTimeout(replyTimer); hideTyping(); }
    closeSettings();
    renderProfile();
    toast('Settings saved.');
  });

  el.clearChatButton.addEventListener('click', function () {
    if (activeId) { API.clearMessages(activeId); toast('Chat cleared.'); }
    closeSettings();
  });

  el.switchUserButton.addEventListener('click', function () {
    clearTimeout(replyTimer);
    hideTyping();
    clearTimeout(typingDebounce);
    API.setTyping(false);
    Promise.resolve(API.setMe(null)).then(function () {
      activeId = null;
      el.app.classList.remove('show-chat');
      closeSettings();
      el.nameInput.value = '';
      showOnboarding();
      el.nameInput.focus();
    });
  });

  API.subscribe(function () {
    render();
    if (activeId) {
      var conv = getConversation(activeId);
      if (conv && conv.unread) API.markRead(activeId); // terminates after one extra render
    }
  });

  window.addEventListener('resize', function () {
    if (window.innerWidth > 768 && !activeId) {
      var conversations = API.getConversations() || [];
      if (conversations.length) openConversation(conversations[0].id, false);
    }
  });

  /* ---------- start ---------- */
  if (API.getMode() === 'firebase') document.body.classList.add('firebase-mode');
  updateSendState();
  API.ready().then(function () {
    var error = API.getError && API.getError();
    if (error) toast('Firebase: ' + error);
    if (API.getMe()) showApp(); else showOnboarding();
  }).catch(function (err) {
    console.error('[ChatMe] startup failed:', err);
    showOnboarding();
    toast('Could not connect to Firebase.');
  });
})();
