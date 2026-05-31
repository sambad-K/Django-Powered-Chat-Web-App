import { useEffect, useMemo, useState } from 'react';
import api from './api/axios.js';

const storageKey = 'nepchat-auth';
const themeKey = 'nepchat-theme';

const defaultForm = { username: '', email: '', password: '' };

function App() {
  const [activeView, setActiveView] = useState('login');
  const [auth, setAuth] = useState({ access: null, refresh: null, username: null, email: null });
  const [form, setForm] = useState(defaultForm);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [dashboardMessage, setDashboardMessage] = useState('');
  const [theme, setTheme] = useState('light');
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoadError, setGoogleLoadError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [conversationParticipants, setConversationParticipants] = useState('');
  const [chatMessage, setChatMessage] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messageLoading, setMessageLoading] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      setAuth(parsed);
      setCurrentUserId(getCurrentUserId(parsed.access));
      setActiveView('dashboard');
    }

    const savedTheme = localStorage.getItem(themeKey) || 'light';
    setTheme(savedTheme);
    document.documentElement.classList.toggle('dark', savedTheme === 'dark');
  }, []);

  const apiBase = useMemo(() => {
    return import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(themeKey, theme);
  }, [theme]);

  useEffect(() => {
    if (window.google && auth.access) {
      window.google.accounts.id.disableAutoSelect();
    }
  }, [auth.access]);

  const saveAuth = (values) => {
    localStorage.setItem(storageKey, JSON.stringify(values));
    setAuth(values);
  };

  const clearSession = () => {
    localStorage.removeItem(storageKey);
    setAuth({ access: null, refresh: null, username: null, email: null });
  };

  const handleInput = (field) => (event) => {
    setForm({ ...form, [field]: event.target.value });
    setError('');
    setMessage('');
  };

  const parseJwt = (token) => {
    try {
      const payload = token.split('.')[1];
      const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
      const json = decodeURIComponent(decoded.split('').map((c) => {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      return JSON.parse(json);
    } catch {
      return {};
    }
  };

  const getCurrentUserId = (token) => {
    if (!token) return null;
    const payload = parseJwt(token);
    return payload.user_id || payload.sub || null;
  };

  const updateAuthFromToken = (access, refresh, username, email) => {
    const tokenUser = getCurrentUserId(access);
    setCurrentUserId(tokenUser);
    const payload = {
      access,
      refresh,
      username: username || form.username || '',
      email: email || form.email || '',
    };
    saveAuth(payload);
    return payload;
  };

  const handleAuthResponse = (data, email = null) => {
    const payload = updateAuthFromToken(data.access, data.refresh, form.username || data.username || '', email || form.email || '');
    setMessage(data.message || 'Authentication successful.');
    setError('');
    setActiveView('dashboard');
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const response = await api.post('/token/', {
        username: form.username,
        password: form.password,
      });
      handleAuthResponse(response.data, form.email);
    } catch (err) {
      setError(err.response?.data?.detail || 'Login failed. Check username and password.');
    }
  };

  const handleRegister = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      const response = await api.post('/api/register/', {
        username: form.username,
        email: form.email,
        password: form.password,
      });
      handleAuthResponse(response.data, form.email);
      setMessage('Registration successful. The backend will trigger the welcome email signal for the provided address.');
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed.');
    }
  };

  const handleLogout = async () => {
    setError('');
    setMessage('');
    try {
      await api.post('/api/logout/', { refresh: auth.refresh });
    } catch (err) {
      console.warn('Logout endpoint failed', err);
    }
    clearSession();
    setActiveView('login');
    setMessage('Logged out successfully.');
  };

  const authHeaders = () => ({ headers: { Authorization: `Bearer ${auth.access}` } });

  const fetchConversations = async () => {
    if (!auth.access) {
      setChatError('You must be logged in to load conversations.');
      return;
    }
    setChatLoading(true);
    setChatError('');
    try {
      const response = await api.get('/api/conversations/', authHeaders());
      setConversations(response.data);
    } catch (err) {
      setChatError('Unable to load conversations.');
    } finally {
      setChatLoading(false);
    }
  };

  const fetchMessagesForConversation = async (conversation) => {
    if (!auth.access) {
      setChatError('You must be logged in to load messages.');
      return;
    }
    setSelectedConversation(conversation);
    setMessageLoading(true);
    setMessages([]);
    setChatError('');
    try {
      const response = await api.get('/api/messages/', authHeaders());
      const allMessages = response.data;
      const conversationMessages = allMessages
        .filter((item) => item.conversation === conversation.id)
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      setMessages(conversationMessages);
    } catch (err) {
      setChatError('Unable to load messages for this conversation.');
    } finally {
      setMessageLoading(false);
    }
  };

  const handleSendMessage = async (event) => {
    event.preventDefault();
    if (!selectedConversation) {
      setChatError('Select a conversation first.');
      return;
    }
    if (!newMessage.trim()) {
      setChatError('Type a message before sending.');
      return;
    }
    setChatError('');
    try {
      const payload = {
        conversation: selectedConversation.id,
        sender: currentUserId,
        content: newMessage.trim(),
      };
      const response = await api.post('/api/messages/', payload, authHeaders());
      setMessages((prev) => [...prev, response.data]);
      setNewMessage('');
      setChatMessage('Message sent successfully.');
    } catch (err) {
      setChatError('Unable to send message.');
    }
  };

  const handleCreateConversation = async (event) => {
    event.preventDefault();
    if (!conversationParticipants.trim()) {
      setChatError('Enter at least one participant ID.');
      return;
    }
    const ids = conversationParticipants
      .split(',')
      .map((item) => Number(item.trim()))
      .filter(Boolean);
    if (!ids.length) {
      setChatError('Provide valid numeric participant IDs separated by commas.');
      return;
    }
    if (currentUserId && !ids.includes(currentUserId)) {
      ids.push(currentUserId);
    }
    setChatError('');
    try {
      const response = await api.post('/api/conversations/', { participants: ids }, authHeaders());
      setConversations((prev) => [response.data, ...prev]);
      setConversationParticipants('');
      fetchMessagesForConversation(response.data);
      setChatMessage('Conversation created.');
    } catch (err) {
      setChatError('Unable to create conversation.');
    }
  };

  const handleGoogleLogin = async (credential) => {
    setError('');
    setMessage('');
    try {
      const response = await api.post('/api/google/', { id_token: credential });
      handleAuthResponse(response.data);
    } catch (err) {
      const detail = err.response?.data?.error || err.response?.data?.detail || err.message;
      setError(detail || 'Google login failed.');
    }
  };

  const loadGoogle = () => {
    if (!window.google) {
      return;
    }
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setGoogleLoadError('Google client ID is not configured in frontend/.env.');
      return;
    }
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response.credential) {
          handleGoogleLogin(response.credential);
        } else {
          setError('Google sign-in was not completed.');
        }
      },
    });
    window.google.accounts.id.renderButton(document.getElementById('google-signin'), {
      theme: theme === 'dark' ? 'outline' : 'filled_blue',
      size: 'large',
      shape: 'pill',
      text: 'signin_with',
    });
    setGoogleReady(true);
  };

  useEffect(() => {
    if (window.google) {
      loadGoogle();
    } else {
      const interval = setInterval(() => {
        if (window.google) {
          loadGoogle();
          clearInterval(interval);
        }
      }, 200);
      return () => clearInterval(interval);
    }
  }, [theme]);

  useEffect(() => {
    if (auth.access && activeView === 'chat') {
      fetchConversations();
    }
  }, [auth.access, activeView]);

  const fetchDashboard = async () => {
    if (!auth.access) {
      setError('You must be logged in to view the dashboard.');
      return;
    }
    setError('');
    try {
      const response = await api.get('/api/dashboard/', {
        headers: { Authorization: `Bearer ${auth.access}` },
      });
      setDashboardMessage(response.data.message || 'Welcome to your dashboard.');
    } catch (err) {
      setError('Unable to fetch dashboard data. Please login again.');
    }
  };

  const navButton = (view, label) => (
    <button
      onClick={() => {
        setActiveView(view);
        setError('');
        setMessage('');
      }}
      className={`rounded-full px-4 py-2 text-sm transition ${activeView === view ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-4xl rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-xl shadow-slate-300/20 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <header className="mb-6 flex flex-col gap-4 rounded-3xl border border-slate-200 bg-slate-50 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/80 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.4em] text-slate-500 dark:text-slate-400">NepChat</p>
            <h1 className="mt-2 text-3xl font-semibold">Frontend Auth Portal</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Register, login, logout, Google auth and dashboard backed by Django JWT.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {navButton('login', 'Login')}
            {navButton('register', 'Register')}
            {auth.access && navButton('dashboard', 'Dashboard')}
            {auth.access && navButton('chat', 'Chat')}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>
        </header>

        {message && <div className="mb-4 rounded-2xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</div>}
        {error && <div className="mb-4 rounded-2xl bg-rose-50 p-4 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

        {!auth.access && activeView === 'login' && (
          <div className="grid gap-6 md:grid-cols-[1.5fr_1fr]">
            <form onSubmit={handleLogin} className="space-y-4 rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
              <h2 className="text-2xl font-semibold">Login</h2>
              <label className="block">
                <span className="text-sm text-slate-600 dark:text-slate-400">Username</span>
                <input
                  value={form.username}
                  onChange={handleInput('username')}
                  required
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
                />
              </label>
              <label className="block">
                <span className="text-sm text-slate-600 dark:text-slate-400">Password</span>
                <input
                  type="password"
                  value={form.password}
                  onChange={handleInput('password')}
                  required
                  className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
                />
              </label>
              <button className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Login</button>
            </form>

            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
              <h2 className="text-2xl font-semibold">Continue with Google</h2>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Use your Google account to login or register instantly.</p>
              <div id="google-signin" className="mt-6"></div>
              {googleLoadError && <p className="mt-3 text-sm text-rose-600 dark:text-rose-300">{googleLoadError}</p>}
              {!googleReady && !googleLoadError && <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Loading Google sign-in…</p>}
              <div className="mt-6 text-sm text-slate-600 dark:text-slate-400">
                If the button fails, use the backend Google login link below.
              </div>
              <button
                type="button"
                onClick={() => window.open(`${apiBase}/account/google/login/`, '_blank')}
                className="mt-4 rounded-2xl bg-slate-900 px-4 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              >
                Open backend Google login page
              </button>
            </div>
          </div>
        )}

        {!auth.access && activeView === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4 rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <h2 className="text-2xl font-semibold">Register</h2>
            <label className="block">
              <span className="text-sm text-slate-600 dark:text-slate-400">Username</span>
              <input
                value={form.username}
                onChange={handleInput('username')}
                required
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
              />
            </label>
            <label className="block">
              <span className="text-sm text-slate-600 dark:text-slate-400">Email</span>
              <input
                type="email"
                value={form.email}
                onChange={handleInput('email')}
                required
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
              />
            </label>
            <label className="block">
              <span className="text-sm text-slate-600 dark:text-slate-400">Password</span>
              <input
                type="password"
                value={form.password}
                onChange={handleInput('password')}
                required
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
              />
            </label>
            <button className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Register</button>
          </form>
        )}

        {auth.access && activeView === 'dashboard' && (
          <div className="space-y-6 rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Dashboard</p>
                <h2 className="text-3xl font-semibold">Welcome back, {auth.username || 'User'}!</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">You are signed in with JWT and ready to access protected endpoints.</p>
              </div>
              <button onClick={handleLogout} className="rounded-2xl bg-rose-500 px-5 py-3 text-white transition hover:bg-rose-400">Logout</button>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
              <p className="text-sm text-slate-600 dark:text-slate-400">Protected backend endpoint</p>
              <button onClick={fetchDashboard} className="mt-4 rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Fetch Dashboard Message</button>
              <p className="mt-4 text-base text-slate-700 dark:text-slate-300">{dashboardMessage || 'Press the button to call /api/dashboard/.'}</p>
            </div>
          </div>
        )}

        {auth.access && activeView === 'chat' && (
          <div className="space-y-6 rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Chat</p>
                <h2 className="text-3xl font-semibold">Conversations</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Use the backend conversation and message APIs to send chat messages.</p>
              </div>
              <button onClick={fetchConversations} className="rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Refresh Conversations</button>
            </div>

            {(chatError || chatMessage) && (
              <div className={`mt-4 rounded-2xl p-4 ${chatError ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200' : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'}`}>
                {chatError || chatMessage}
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-[1.2fr_1.8fr]">
              <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xl font-semibold">Conversation list</h3>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">{conversations.length}</span>
                </div>
                {chatLoading ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Loading conversations…</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {conversations.length ? conversations.map((conversation) => (
                      <button
                        key={conversation.id}
                        onClick={() => fetchMessagesForConversation(conversation)}
                        className={`w-full rounded-3xl border px-4 py-4 text-left transition ${selectedConversation?.id === conversation.id ? 'border-slate-900 bg-slate-100 dark:border-slate-100 dark:bg-slate-900/80' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/90'}`}
                      >
                        <p className="font-semibold">Conversation #{conversation.id}</p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Participants: {conversation.participants?.join(', ')}</p>
                      </button>
                    )) : (
                      <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No conversations found. Create one below.</p>
                    )}
                  </div>
                )}

                <form onSubmit={handleCreateConversation} className="mt-6 space-y-4">
                  <label className="block">
                    <span className="text-sm text-slate-600 dark:text-slate-400">Participant IDs</span>
                    <input
                      value={conversationParticipants}
                      onChange={(event) => setConversationParticipants(event.target.value)}
                      placeholder="e.g. 2, 3"
                      className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
                    />
                  </label>
                  <button type="submit" className="w-full rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Create Conversation</button>
                </form>
              </section>

              <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold">Messages</h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Select a conversation to view messages.</p>
                  </div>
                  <span className="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">User ID: {currentUserId || 'unknown'}</span>
                </div>

                {selectedConversation ? (
                  <>
                    <div className="mt-4 max-h-[380px] space-y-3 overflow-y-auto rounded-3xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/80">
                      {messageLoading ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400">Loading messages…</p>
                      ) : messages.length ? (
                        messages.map((messageItem) => (
                          <div key={`${messageItem.id}-${messageItem.timestamp}`} className="rounded-3xl bg-slate-100 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                            <div className="flex items-center justify-between gap-3 text-sm text-slate-500 dark:text-slate-400">
                              <span>Sender: {messageItem.sender}</span>
                              <span>{new Date(messageItem.timestamp).toLocaleString()}</span>
                            </div>
                            <p className="mt-2 text-base">{messageItem.content}</p>
                          </div>
                        ))
                      ) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400">No messages yet. Send the first message below.</p>
                      )}
                    </div>

                    <form onSubmit={handleSendMessage} className="mt-4 space-y-4">
                      <label className="block">
                        <span className="text-sm text-slate-600 dark:text-slate-400">New Message</span>
                        <textarea
                          value={newMessage}
                          onChange={(event) => setNewMessage(event.target.value)}
                          rows={4}
                          className="mt-2 w-full rounded-3xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400 dark:focus:ring-slate-800"
                        />
                      </label>
                      <button type="submit" className="rounded-2xl bg-slate-900 px-5 py-3 text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Send Message</button>
                    </form>
                  </>
                ) : (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Choose a conversation from the list to view and send messages.</p>
                )}
              </section>
            </div>
          </div>
        )}

        {auth.access && !dashboardMessage && (
          <div className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-6 text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">Dashboard is ready. Use the button above to load backend content.</div>
        )}
      </div>
      <footer className="mx-auto mt-6 max-w-4xl text-center text-sm text-slate-500 dark:text-slate-400">Powered by Vite React and Tailwind CDN • Backend endpoints: /token/, /api/register/, /api/logout/, /api/google/, /api/dashboard/, /api/conversations/, /api/messages/</footer>
    </div>
  );
}

export default App;
