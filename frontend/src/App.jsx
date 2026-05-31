import { useEffect, useMemo, useState } from 'react';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import api from './api/axios.js';

const storageKey = 'nepchat-auth';
const defaultForm = { username: '', email: '', password: '' };

function App() {
  const [activeView, setActiveView] = useState('login');
  const [auth, setAuth] = useState({ access: null, refresh: null, username: null, email: null });
  const [form, setForm] = useState(defaultForm);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [googleReady, setGoogleReady] = useState(false);
  const [googleLoadError, setGoogleLoadError] = useState('');
  const [friends, setFriends] = useState([]);
  const [friendRequests, setFriendRequests] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [newFriendId, setNewFriendId] = useState('');
  const [currentUserId, setCurrentUserId] = useState(null);

  const apiBase = useMemo(() => import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000', []);

  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      setAuth(parsed);
      setCurrentUserId(getCurrentUserId(parsed.access));
      setActiveView('dashboard');
    }
  }, []);

  useEffect(() => {
    if (auth.access) {
      fetchFriendRequests();
      fetchFriendships();
    }
  }, [auth.access, currentUserId]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearchError('');
      return;
    }
    const timeout = setTimeout(() => {
      fetchSearchResults();
    }, 350);
    return () => clearTimeout(timeout);
  }, [searchQuery, auth.access]);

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

  const getApiError = (err, fallback = 'An unexpected error occurred.') => {
    console.error('[NepChat API error]', err);
    return err?.response?.data?.detail || err?.response?.data?.error || err?.message || fallback;
  };


  const getCurrentUserId = (token) => {
    if (!token) return null;
    const payload = parseJwt(token);
    return payload.user_id || payload.sub || null;
  };

  const saveAuth = (values) => {
    localStorage.setItem(storageKey, JSON.stringify(values));
    setAuth(values);
  };

  const filteredSearchResults = useMemo(
    () => searchResults.filter((result) => String(result.id) !== String(currentUserId)),
    [searchResults, currentUserId]
  );

  const clearSession = () => {
    localStorage.removeItem(storageKey);
    setAuth({ access: null, refresh: null, username: null, email: null });
    setFriends([]);
    setFriendRequests([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setSearchQuery('');
    setSearchResults([]);
    setSelectedConversation(null);
    setMessages([]);
    setNewMessage('');
    setNewFriendId('');
    setCurrentUserId(null);
    setMessage('');
    setError('');
  };

  const handleInput = (field) => (event) => {
    setForm({ ...form, [field]: event.target.value });
    setError('');
    setMessage('');
  };

  const authHeaders = () => ({ headers: { Authorization: `Bearer ${auth.access}` } });

  const updateAuthFromToken = (access, refresh, username, email) => {
    const tokenUserId = getCurrentUserId(access);
    setCurrentUserId(tokenUserId);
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
    updateAuthFromToken(data.access, data.refresh, form.username || data.username || '', email || form.email || '');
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
      handleAuthResponse(response.data);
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
      setMessage('Registration successful. Please check your email.');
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
  };

  const fetchFriendRequests = async () => {
    if (!auth.access) return;
    try {
      const response = await api.get('/api/friend-requests/', authHeaders());
      const allRequests = response.data || [];
      setFriendRequests(allRequests);
      setIncomingRequests(allRequests.filter((request) => request.receiver === currentUserId));
    } catch (err) {
      setError(getApiError(err, 'Unable to load friend requests.'));
    }
  };

  const fetchFriendships = async () => {
    if (!auth.access) return;
    try {
      const response = await api.get('/api/friendships/', authHeaders());
      const data = response.data || [];
      const currentFriends = data
        .filter((item) => item.user1 === currentUserId || item.user2 === currentUserId)
        .map((item) => (item.user1 === currentUserId ? item.user2 : item.user1));
      setFriends(currentFriends);
    } catch (err) {
      setError(getApiError(err, 'Unable to load friends.'));
    }
  };

  const fetchSearchResults = async () => {
    if (!searchQuery.trim()) {
      setSearchError('');
      setSearchResults([]);
      return;
    }
    if (!auth.access) {
      setSearchError('Login to search for users.');
      setSearchResults([]);
      return;
    }
    setSearchLoading(true);
    setSearchError('');
    try {
      const response = await api.get('/api/search/', {
        params: { q: searchQuery.trim() },
        headers: { Authorization: `Bearer ${auth.access}` },
      });
      setSearchResults(response.data?.results || []);
    } catch (err) {
      setSearchError(getApiError(err, 'Unable to search users.'));
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSendFriendRequestToUser = async (receiverId, receiverName = '') => {
    if (!receiverId || String(receiverId) === String(currentUserId)) {
      toast.error('Cannot send a request to yourself.');
      return;
    }
    try {
      await api.post('/api/friend-requests/', { receiver: receiverId }, authHeaders());
      const label = receiverName || `User ${receiverId}`;
      toast.success(`Friend request sent to ${label}.`);
      setSearchResults((prev) => prev.map((item) => item.id === receiverId ? { ...item, requestSent: true } : item));
      setOutgoingRequests((prev) => [
        ...prev,
        {
          id: Date.now(),
          sender: currentUserId,
          receiver: receiverId,
          receiver_username: label,
          status: 'pending',
        },
      ]);
      await fetchFriendRequests();
    } catch (err) {
      const message = getApiError(err, 'Unable to send the friend request.');
      setError(message);
      toast.error(message);
    }
  };

  const handleStartChatWithFriend = async (friendId) => {
    if (!friendId || !currentUserId) {
      setError('Unable to start chat without a valid friend.');
      return;
    }
    try {
      const response = await api.post('/api/conversations/', { participants: [currentUserId, friendId] }, authHeaders());
      fetchMessagesForConversation(response.data);
    } catch (err) {
      setError(getApiError(err, 'Unable to open chat with that friend.'));
    }
  };

  const fetchMessagesForConversation = async (conversation) => {
    if (!auth.access) {
      setError('You must be logged in to load messages.');
      return;
    }
    if (!conversation) return;
    setSelectedConversation(conversation);
    setMessages([]);
    try {
      const response = await api.get('/api/messages/', authHeaders());
      const allMessages = response.data;
      const conversationMessages = allMessages
        .filter((item) => item.conversation === conversation.id)
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      setMessages(conversationMessages);
    } catch (err) {
      setError(getApiError(err, 'Unable to load messages.'));
    }
  };

  const handleSendMessage = async (event) => {
    event.preventDefault();
    if (!selectedConversation) {
      setError('Select a friend to start chatting.');
      return;
    }
    if (!newMessage.trim()) {
      setError('Enter a message before sending.');
      return;
    }
    try {
      const payload = {
        conversation: selectedConversation.id,
        sender: currentUserId,
        content: newMessage.trim(),
      };
      const response = await api.post('/api/messages/', payload, authHeaders());
      setMessages((prev) => [...prev, response.data]);
      setNewMessage('');
      setMessage('Message sent.');
    } catch (err) {
      setError(getApiError(err, 'Unable to send message.'));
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
    if (!window.google) return;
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
      theme: 'outline',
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
  }, []);

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto w-full max-w-6xl rounded-3xl border border-slate-200 bg-white/95 p-6 shadow-xl shadow-slate-300/15 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <header className="mb-6 space-y-4 rounded-3xl border border-slate-200 bg-slate-50 p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.4em] text-slate-500 dark:text-slate-400">NepChat</p>
              <h1 className="mt-2 text-3xl font-semibold">Chat Dashboard</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Search users, send friend requests, and chat in one clean interface.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {!auth.access ? (
                <>
                  <button onClick={() => setActiveView('login')} className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700">Login</button>
                  <button onClick={() => setActiveView('register')} className="rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-200">Register</button>
                </>
              ) : (
                <button onClick={handleLogout} className="rounded-full bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400">Logout</button>
              )}
            </div>
          </div>

          {auth.access && (
            <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Incoming</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{incomingRequests.length}</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Outgoing</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{outgoingRequests.length}</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Friends</p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-white">{friends.length}</p>
                </div>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Search users</p>
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by username or email"
                  className="mt-3 w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          )}
        </header>

        {message && <div className="mb-4 rounded-2xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</div>}
        {error && <div className="mb-4 rounded-2xl bg-rose-50 p-4 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

        {!auth.access && activeView === 'login' && (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <form onSubmit={handleLogin} className="rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
              <h2 className="text-2xl font-semibold">Login</h2>
              <label className="mt-5 block text-sm text-slate-700 dark:text-slate-300">
                Username
                <input
                  value={form.username}
                  onChange={handleInput('username')}
                  required
                  className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="mt-4 block text-sm text-slate-700 dark:text-slate-300">
                Password
                <input
                  type="password"
                  value={form.password}
                  onChange={handleInput('password')}
                  required
                  className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </label>
              <button className="mt-6 w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700">Login</button>
            </form>
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
              <h2 className="text-2xl font-semibold">Continue with Google</h2>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Use your Google account for fast login.</p>
              <div id="google-signin" className="mt-6"></div>
              {googleLoadError && <p className="mt-4 text-sm text-rose-600">{googleLoadError}</p>}
              {!googleReady && !googleLoadError && <p className="mt-4 text-sm text-slate-500">Loading Google sign-in…</p>}
            </div>
          </div>
        )}

        {!auth.access && activeView === 'register' && (
          <form onSubmit={handleRegister} className="rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
            <h2 className="text-2xl font-semibold">Register</h2>
            <label className="mt-5 block text-sm text-slate-700 dark:text-slate-300">
              Username
              <input
                value={form.username}
                onChange={handleInput('username')}
                required
                className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="mt-4 block text-sm text-slate-700 dark:text-slate-300">
              Email
              <input
                type="email"
                value={form.email}
                onChange={handleInput('email')}
                required
                className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="mt-4 block text-sm text-slate-700 dark:text-slate-300">
              Password
              <input
                type="password"
                value={form.password}
                onChange={handleInput('password')}
                required
                className="mt-3 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
            <button className="mt-6 w-full rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700">Register</button>
          </form>
        )}

        {auth.access && activeView === 'dashboard' && (
          <div className="space-y-5">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Search results</p>
                  <h2 className="text-2xl font-semibold">{searchQuery.trim() ? 'Users matching your search' : 'Use the search bar above to find friends'}</h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{filteredSearchResults.length} result{filteredSearchResults.length === 1 ? '' : 's'}</span>
              </div>
              <div className="space-y-3">
                {searchLoading && <p className="text-sm text-slate-500 dark:text-slate-400">Searching users…</p>}
                {!searchLoading && searchQuery.trim() && filteredSearchResults.length === 0 && (
                  <p className="text-sm text-slate-500 dark:text-slate-400">No users found for "{searchQuery.trim()}".</p>
                )}
                <div className="grid gap-3">
                  {filteredSearchResults.map((result) => {
                      const isFriend = friends.includes(result.id);
                      const hasOutgoing = outgoingRequests.some((req) => req.receiver === result.id);
                      const hasIncoming = incomingRequests.some((req) => req.sender === result.id);
                      const canRequest = !isFriend && !hasOutgoing && !hasIncoming;
                      const statusLabel = isFriend
                        ? 'Friend'
                        : hasOutgoing
                        ? 'Request sent'
                        : hasIncoming
                        ? 'Incoming request'
                        : 'Add friend';

                      return (
                        <div key={result.id} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">{result.username || 'Unknown user'}</p>
                              <p className="text-sm text-slate-500 dark:text-slate-400">{result.email || 'No email provided'}</p>
                            </div>
                            <button
                              type="button"
                              disabled={!canRequest}
                              onClick={() => handleSendFriendRequestToUser(result.id, result.username)}
                              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${canRequest ? 'bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200' : 'cursor-default bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'}`}
                            >
                              {statusLabel}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
                {searchError && <p className="text-sm text-rose-600 dark:text-rose-300">{searchError}</p>}
              </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
              <aside className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Friends</p>
                    <h3 className="text-xl font-semibold">Your network</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{friends.length}</span>
                </div>
                <div className="mb-4 rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  <div className="flex items-center justify-between">
                    <span>Incoming</span>
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{incomingRequests.length}</span>
                  </div>
                  <div className="mt-3 space-y-3">
                    {incomingRequests.length ? incomingRequests.map((item) => (
                      <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-slate-100">User {item.sender}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Requested</p>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => handleAcceptFriendRequest(item.id)} className="rounded-full bg-emerald-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-400">Accept</button>
                            <button onClick={() => handleRejectFriendRequest(item.id)} className="rounded-full bg-rose-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-400">Decline</button>
                          </div>
                        </div>
                      </div>
                    )) : (
                      <p className="text-sm text-slate-500 dark:text-slate-400">No incoming requests.</p>
                    )}
                  </div>
                </div>

                <div className="mb-4 rounded-3xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                  <div className="flex items-center justify-between">
                    <span>Outgoing</span>
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{outgoingRequests.length}</span>
                  </div>
                  <div className="mt-3 space-y-3">
                    {outgoingRequests.length ? outgoingRequests.map((item) => (
                      <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{item.receiver_username || `User ${item.receiver}`}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Request sent</p>
                      </div>
                    )) : (
                      <p className="text-sm text-slate-500 dark:text-slate-400">No outgoing requests.</p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {friends.length ? friends.map((friendId) => (
                    <button
                      key={friendId}
                      onClick={() => handleStartChatWithFriend(friendId)}
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-left transition hover:border-slate-400 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800"
                    >
                      <p className="font-semibold text-slate-900 dark:text-slate-100">User {friendId}</p>
                      <p className="text-sm text-slate-500 dark:text-slate-400">Tap to chat</p>
                    </button>
                  )) : (
                    <p className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">No friends yet. Search users above and send a request.</p>
                  )}
                </div>
              </aside>

              <main className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
                <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Chat panel</p>
                    <h3 className="text-2xl font-semibold">{selectedConversation ? `Conversation #${selectedConversation.id}` : 'Select a friend to chat'}</h3>
                  </div>
                  {selectedConversation && (
                    <button onClick={() => fetchMessagesForConversation(selectedConversation)} className="rounded-2xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Reload</button>
                  )}
                </div>
                <div className="min-h-[360px] rounded-3xl border border-slate-200 bg-slate-50 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/90">
                  {selectedConversation ? (
                    <div className="flex h-full flex-col gap-4 overflow-y-auto pr-2">
                      {messages.length ? messages.map((messageItem) => (
                        <div key={`${messageItem.id}-${messageItem.timestamp}`} className={`max-w-[80%] rounded-3xl p-4 shadow-sm ${messageItem.sender === currentUserId ? 'ml-auto bg-slate-900 text-white' : 'mr-auto bg-white text-slate-900 dark:bg-slate-900/80 dark:text-slate-100'}`}>
                          <div className="mb-2 flex items-center justify-between gap-3 text-xs uppercase tracking-[0.2em] text-slate-500 dark:text-slate-400">
                            <span>{messageItem.sender === currentUserId ? 'You' : `User ${messageItem.sender}`}</span>
                            <span>{new Date(messageItem.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <p className="text-sm leading-6">{messageItem.content}</p>
                        </div>
                      )) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400">No messages yet. Send the first message.</p>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-center text-slate-500 dark:text-slate-400">
                      <p className="text-base">Click a friend card on the left to open your conversation.</p>
                    </div>
                  )}
                </div>
                {selectedConversation && (
                  <form onSubmit={handleSendMessage} className="mt-4 flex flex-col gap-3">
                    <textarea
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      rows={4}
                      placeholder="Type your message here..."
                      className="w-full resize-none rounded-3xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-600 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="flex justify-end">
                      <button type="submit" className="rounded-3xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Send message</button>
                    </div>
                  </form>
                )}
              </main>
            </div>
          </div>
        )}
      </div>
      <ToastContainer
        position="top-right"
        autoClose={4000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
        theme="colored"
        toastClassName="rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        bodyClassName="font-semibold"
      />
      <footer className="mx-auto mt-6 max-w-6xl text-center text-sm text-slate-500 dark:text-slate-400">Powered by Vite React and Tailwind CDN • Backend endpoints: /token/, /api/register/, /api/logout/, /api/google/, /api/search/, /api/conversations/, /api/messages/, /api/friend-requests/, /api/friendships/</footer>
    </div>
  );
}

export default App;
