/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';

import { useLocation, useNavigate } from 'react-router-dom';
import { clientAssistantApi } from '../../services/api';
import useAppToast from '../../components/common/js/useAppToast';
import useClientSession from '../../hooks/useClientSession';

const AssistantContext = createContext(null);

export const useAssistant = () => {
  const context = useContext(AssistantContext);
  if (!context) {
    throw new Error('useAssistant must be used within an AssistantProvider');
  }
  return context;
};

export const AssistantProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const requestRef = useRef(null);
  const retryRef = useRef(null);
  const cancelRequest = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    setMessages(items => items.filter(m => !m._id.startsWith('temp-user-')));
    setIsLoading(false);
  }, []);
  const [isLoading, setIsLoading] = useState(false);
  const [scope, setScope] = useState('global'); // 'global' | 'mood'
  const [upgradeDialogOpen, setUpgradeDialogOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useAppToast();
  const { userId } = useClientSession();
  const actorRole = localStorage.getItem('role') || '';
  const actorId = userId || localStorage.getItem('artistId') || '';
  const actorSessionKey = actorRole && actorId ? `${actorRole}:${actorId}` : actorRole || 'guest';
  const actorSessionKeyRef = useRef(actorSessionKey);
  const previousActorSessionKeyRef = useRef(actorSessionKey);
  actorSessionKeyRef.current = actorSessionKey;
  
  // Dynamic capabilities registry
  const capabilitiesRef = useRef({});
  const currentSongRef = useRef(null);

  // Register capabilities (e.g. PLAY_SONG, OPEN_ROUTE)
  const registerCapability = useCallback((name, handler) => {
    capabilitiesRef.current[name] = handler;
  }, []);

  const unregisterCapability = useCallback((name) => {
    delete capabilitiesRef.current[name];
  }, []);

  const executeCapability = useCallback((name, payload) => {
    if (capabilitiesRef.current[name]) {
      capabilitiesRef.current[name](payload);
      return true;
    }
    return false;
  }, []);

  // Update current path in context automatically
  const currentContext = useMemo(() => ({
    surface: location.pathname.startsWith('/admin')
      ? 'admin'
      : location.pathname.startsWith('/artist')
      ? 'artist'
      : 'client',
    route: location.pathname,
    currentSong: currentSongRef.current,
  }), [location.pathname]);

  // The provider stays mounted across logout/login, so discard private chat state
  // whenever the authenticated actor changes.
  useEffect(() => {
    if (previousActorSessionKeyRef.current === actorSessionKey) return;
    previousActorSessionKeyRef.current = actorSessionKey;
    retryRef.current = null;
    requestRef.current?.abort();
    requestRef.current = null;
    setConversations([]);
    setActiveConversationId(null);
    setMessages([]);
    setPlaylists([]);
    setIsLoading(false);
    setUpgradeDialogOpen(false);
  }, [actorSessionKey]);

  // Check current user quota and reset modal state if quota restored
  const checkUserQuota = useCallback(async () => {
    const requestSessionKey = actorSessionKeyRef.current;
    try {
      const res = await clientAssistantApi.getQuota();
      if (res.data?.success) {
        if (actorSessionKeyRef.current !== requestSessionKey) return null;
        const data = res.data.data;
        if (data?.unlimited) {
          setUpgradeDialogOpen(false);
          return data;
        }
        const remaining = data?.remaining ?? 5;
        if (remaining > 0) {
          setUpgradeDialogOpen(false);
        }
        return data;
      }
    } catch (err) {
      if (actorSessionKeyRef.current !== requestSessionKey) return null;
      console.warn('Failed to check user quota:', err);
    }
    return null;
  }, []);

  // Load list of conversations for current role
  const historyVersion = useRef(0);
  const loadConversations = useCallback(async () => {
    const version = ++historyVersion.current;
    const requestSessionKey = actorSessionKeyRef.current;
    try {
      checkUserQuota();
      const res = await clientAssistantApi.getConversations({ scope: 'all' });
      if (res.data?.success) {
        const convList = res.data.data || [];
        if (actorSessionKeyRef.current !== requestSessionKey || version !== historyVersion.current) return [];
        setConversations(convList);
        return convList;
      }
    } catch (err) {
      if (actorSessionKeyRef.current !== requestSessionKey) return [];
      console.warn('Failed to load assistant conversations:', err);
    }
    return [];
  }, [checkUserQuota]);



  // Load details and message history of a conversation
  const loadConversationDetail = useCallback(async (convId) => {
    if (!convId) return;
    cancelRequest();
    const controller = new AbortController();
    requestRef.current = controller;
    const requestSessionKey = actorSessionKeyRef.current;
    setIsLoading(true);
    try {
      const res = await clientAssistantApi.getConversation(convId, controller.signal);
      if (res.data?.success) {
        if (controller.signal.aborted || actorSessionKeyRef.current !== requestSessionKey) return;
        const { conversation, messages: chatMsgs, playlists: chatPlaylists } = res.data.data;
        setActiveConversationId(conversation._id);
        setScope(conversation.scope || 'global');
        setPlaylists(chatPlaylists || []);
        
        // Map messages role format
        const mapped = (chatMsgs || []).map((m) => ({
          ...m,
          role: m.role === 'model' ? 'assistant' : 'user',
          playlistId: m.metadata?.playlistId || null,
        }));
        setMessages(mapped);
      }
    } catch (err) {
      if (controller.signal.aborted || actorSessionKeyRef.current !== requestSessionKey) return;
      console.warn('Failed to load conversation detail:', err);
      showToast({ message: 'Không thể tải lịch sử cuộc trò chuyện.', severity: 'error' });
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsLoading(false);
      }
    }
  }, [showToast, cancelRequest]);

  // Start a new blank conversation
  const startNewConversation = useCallback((newScope = 'global') => {
    retryRef.current = null;
    setActiveConversationId(null);
    setMessages([]);
    setPlaylists([]);
    setScope(newScope);
    cancelRequest();
  }, [cancelRequest]);

  // Execute client-side actions returned by AI
  const executeClientActions = useCallback((actions) => {
    if (!actions || !Array.isArray(actions)) return;

    actions.forEach((action) => {
      const { type, payload } = action;

      if (type === 'OPEN_ROUTE' && payload?.route) {
        navigate(payload.route);
        showToast('Đang chuyển hướng...', 'info');
      } else if (capabilitiesRef.current[type]) {
        // Run registered handler (e.g. playing a song)
        capabilitiesRef.current[type](payload);
      } else {
        console.warn(`No handler registered for clientAction: ${type}`);
      }
    });
  }, [navigate, showToast]);

  // Send a message
  const sendMessage = useCallback(async (text, preferredModel, edit = {}) => {
    if (!text || !text.trim() || requestRef.current) return;
    const requestSessionKey = actorSessionKeyRef.current;
    
    // Check if user is logged in
    const userRole = localStorage.getItem('role');
    if (!userRole) {
      // Trigger login prompt or toast
      showToast({ message: 'Vui lòng đăng nhập để sử dụng trợ lý AI.', severity: 'warning' });
      window.dispatchEvent(new Event('musicflow-trigger-login-dialog'));
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    const tempUserMessage = {
      _id: `temp-user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, tempUserMessage]);
    setIsLoading(true);

    try {
      const payload = {
        prompt: text,
        mode: edit.mode,
        sourcePlaylistId: edit.sourcePlaylistId,
        targetSongId: edit.targetSongId,
        conversationId: activeConversationId || undefined,
        scope,
        context: currentContext,
        model: preferredModel || undefined,
      };

      const signature = JSON.stringify([requestSessionKey, activeConversationId, scope, text.trim(),
        preferredModel, edit.sourcePlaylistId, edit.targetSongId, edit.mode]);
      if (retryRef.current?.signature !== signature || retryRef.current.until < Date.now()) {
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)),
          value => value.toString(16).padStart(2, '0')).join('');
        retryRef.current = { signature, id, until: Date.now() + 300000 };
      }
      payload.requestId = retryRef.current.id;
      const res = await clientAssistantApi.sendMessage(payload, controller.signal);
      if (res.data?.success) {
        if (retryRef.current?.id === payload.requestId) retryRef.current = null;
        if (controller.signal.aborted || actorSessionKeyRef.current !== requestSessionKey) return;
        const { conversation, message, messages: resMessages, assistantMessage: aiText, clientActions: actions, playlist } = res.data.data;
        
        setActiveConversationId(conversation._id);
        if (playlist) {
          setPlaylists((prev) => {
            const exists = prev.some((p) => p._id === playlist._id);
            return exists ? prev : [...prev, playlist];
          });
        }
        
        setMessages((prev) => {
          const filtered = prev.filter((m) => !m._id.startsWith('temp-user-'));
          if (Array.isArray(resMessages) && resMessages.length >= 2) {
            const mappedNew = resMessages.map((m) => ({
              ...m,
              role: m.role === 'model' ? 'assistant' : 'user',
              playlistId: m.metadata?.playlistId || playlist?._id || null,
            }));
            return [...filtered, ...mappedNew];
          }

          const responseMsg = {
            _id: message?._id || `assistant-${Date.now()}`,
            role: 'assistant',
            content: message?.content || aiText || 'Đã nhận yêu cầu.',
            metadata: message?.metadata || {},
            playlistId: message?.metadata?.playlistId || playlist?._id || null,
            createdAt: message?.createdAt || new Date().toISOString(),
          };

          return [
            ...filtered,
            { _id: `user-${Date.now()}`, role: 'user', content: text, createdAt: new Date().toISOString() },
            responseMsg,
          ];
        });


        // Trigger action callbacks (e.g., play song or redirect)
        if (actions && actions.length > 0) {
          executeClientActions(actions);
        }

        // Refresh conversation history list
        loadConversations();

        return res.data.data;
      }
    } catch (err) {
      if (controller.signal.aborted || actorSessionKeyRef.current !== requestSessionKey) return;
      console.error('Failed to send message to assistant:', err);
      const errMessage = err.response?.data?.message || '';
      const isQuotaError = err.response?.status === 403 && 
        (err.response?.data?.code === "AI_QUOTA_EXCEEDED" ||
         errMessage.includes("vượt quá hạn mức") ||
         errMessage.includes("hạn mức") || 
         errMessage.includes("yêu cầu AI") ||
         errMessage.includes("nâng cấp"));

      if (isQuotaError) {
        setUpgradeDialogOpen(true);
      } else {
        showToast({ message: errMessage || 'Có lỗi xảy ra khi trò chuyện với trợ lý.', severity: 'error' });
      }
      
      // Rollback temporary user message on failure
      setMessages((prev) => prev.filter((m) => !m._id.startsWith('temp-user-')));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsLoading(false);
      }
    }
  }, [activeConversationId, scope, currentContext, executeClientActions, loadConversations, showToast]);

  const deleteConversation = useCallback(async (convId) => {
    const requestSessionKey = actorSessionKeyRef.current;
    try {
      const res = await clientAssistantApi.deleteConversation(convId);
      if (res.data?.success) {
        if (actorSessionKeyRef.current !== requestSessionKey) return;
        showToast({ message: 'Đã xóa cuộc hội thoại.', severity: 'success' });
        
        historyVersion.current++;
        setConversations((prev) => prev.filter((c) => String(c._id) !== String(convId)));

        const isDeletingActive = !activeConversationId || String(activeConversationId) === String(convId);
        if (isDeletingActive) {
          startNewConversation(scope);
        }
      }
    } catch (err) {
      if (actorSessionKeyRef.current !== requestSessionKey) return;
      console.warn('Failed to delete conversation:', err);
      showToast({ message: 'Không thể xóa cuộc trò chuyện.', severity: 'error' });
    }
  }, [activeConversationId, scope, startNewConversation, showToast]);

  // Load conversation lists when opening panel
  useEffect(() => {
    if (!isOpen) return;
    loadConversations();
    window.addEventListener('focus', loadConversations);
    return () => window.removeEventListener('focus', loadConversations);
  }, [isOpen, loadConversations, actorSessionKey]);

  // Sync current playing song ref and state
  const [currentSong, setCurrentSongState] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const setCurrentSong = useCallback((song) => {
    currentSongRef.current = song;
    setCurrentSongState(song);
  }, []);

  return (
    <AssistantContext.Provider
      value={{
        isOpen,
        setIsOpen,
        conversations,
        activeConversationId,
        messages,
        playlists,
        setPlaylists,
        isLoading,
        scope,
        setScope,
        sendMessage,
        cancelRequest,
        loadConversations,
        loadConversationDetail,
        startNewConversation,
        deleteConversation,
        registerCapability,
        unregisterCapability,
        executeCapability,
        setCurrentSong,
        currentSong,
        isPlaying,
        setIsPlaying,
        currentContext,
        upgradeDialogOpen,
        setUpgradeDialogOpen,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
};
