import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import {
  Box,
  IconButton,
  Paper,
  Typography,
  Stack,
  TextField,
  InputAdornment,
  Avatar,
  CircularProgress,
  List,
  ListItem,
  ListItemText,
  ListItemButton,
  Divider,
  Collapse,
  Button,
  useTheme,
  useMediaQuery,
  Tooltip,
  Dialog,
  DialogContent,
} from '@mui/material';
import {
  AutoAwesomeRounded as SparklesIcon,
  SendRounded as SendIcon,
  AddRounded as AddIcon,
  DeleteOutlineRounded as DeleteIcon,
  CloseRounded as CloseIcon,
  HistoryRounded as HistoryIcon,
  ChatBubbleOutlineRounded as ChatIcon,
  ChevronLeftRounded as BackIcon,
  MusicNoteRounded as MusicIcon,
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  DownloadRounded as DownloadIcon,
  OpenInNewRounded as OpenIcon,
  MicRounded as MicIcon,
  VolumeUpRounded as VolumeUpIcon,
  VolumeOffRounded as VolumeOffIcon,
} from '@mui/icons-material';
import useAssistantTTS from '../../hooks/useAssistantTTS';
import { useAssistant } from './AssistantProvider';
import { useClientPlayer, useClientPlayerActions } from '../../components/Layout/client/ClientPlayerProvider';
import useVoiceRecognition from '../../hooks/useVoiceRecognition';
import { PaperPlaneSendButton } from './PaperPlaneSendButton';
import FormattedBotContent from './FormattedBotContent';

export default function AssistantHost() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    isOpen,
    setIsOpen,
    conversations,
    activeConversationId,
    messages,
    playlists,
    isLoading,
    sendMessage,
    loadConversationDetail,
    startNewConversation,
    deleteConversation,
    executeCapability,
    upgradeDialogOpen,
    setUpgradeDialogOpen,
  } = useAssistant();

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [inputText, setInputText] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [isInputShaking, setIsInputShaking] = useState(false);
  const messagesEndRef = useRef(null);
  const panelRef = useRef(null);
  const sendButtonRef = useRef(null);

  const { isPlaying } = useClientPlayer();
  const { playSong, pauseSong, resumeSong } = useClientPlayerActions();
  const wasPlayingRef = useRef(false);

  const handlePlaySong = (song, queue) => {
    playSong?.(song, { queue: queue || [song] });
  };

  const {
    isSupported: isVoiceSupported,
    isListening: isVoiceListening,
    startListening: startVoiceListening,
    stopListening: stopVoiceListening,
  } = useVoiceRecognition();

  const {
    speak: speakTTS,
    stop: stopTTS,
    speakingMessageId,
    autoTTS,
    toggleAutoTTS,
  } = useAssistantTTS();

  const pendingUserPromptRef = useRef(false);
  const pendingVoicePromptRef = useRef(false);
  const isVoicePromptRef = useRef(false);
  const lastSpokenMessageIdRef = useRef(null);

  // Auto-speak new assistant messages ONLY when user actively sent a prompt via VOICE
  useEffect(() => {
    if (messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.role !== 'assistant' || lastMsg._id.startsWith('temp-')) {
      return;
    }

    if (!pendingUserPromptRef.current) {
      lastSpokenMessageIdRef.current = lastMsg._id;
      return;
    }

    const wasVoice = pendingVoicePromptRef.current;
    pendingUserPromptRef.current = false;
    pendingVoicePromptRef.current = false;

    // Chỉ tự động phát giọng đọc khi yêu cầu của người dùng được gửi bằng Giọng nói (Voice)
    if (wasVoice && autoTTS && lastMsg._id !== lastSpokenMessageIdRef.current) {
      lastSpokenMessageIdRef.current = lastMsg._id;
      const clean = lastMsg.content?.replace(/!\[.*?\]\(https:\/\/.*?\)/g, '').trim();
      if (clean) {
        speakTTS(clean, lastMsg._id);
      }
    } else {
      lastSpokenMessageIdRef.current = lastMsg._id;
    }
  }, [messages, autoTTS, speakTTS]);

  // Stop speech if assistant window is closed
  useEffect(() => {
    if (!isOpen) {
      stopTTS();
    }
  }, [isOpen, stopTTS]);

  const handleToggleVoice = () => {
    if (isVoiceListening) {
      stopVoiceListening();
      if (wasPlayingRef.current) {
        wasPlayingRef.current = false;
        resumeSong?.();
      }
      return;
    }
    if (!isVoiceSupported) {
      alert(t('assistant.voiceUnsupported', 'Trình duyệt của bạn chưa hỗ trợ nhận diện giọng nói Web Speech API.'));
      return;
    }

    if (isPlaying) {
      wasPlayingRef.current = true;
      pauseSong?.();
    } else {
      wasPlayingRef.current = false;
    }

    startVoiceListening({
      lang: 'vi-VN',
      silenceTimeoutMs: 1400,
      onResult: (text) => {
        setInputText(text);
        isVoicePromptRef.current = true;
      },
      onEnd: (cleanedText, rawText) => {
        if (wasPlayingRef.current) {
          wasPlayingRef.current = false;
          resumeSong?.();
        }
        const text = cleanedText || rawText || '';
        if (text) {
          setInputText(text);
          isVoicePromptRef.current = true;
        }
      },
      onError: (err) => {
        if (wasPlayingRef.current) {
          wasPlayingRef.current = false;
          resumeSong?.();
        }
        console.warn('Assistant voice error:', err.message);
      },
    });
  };

  const userRole = localStorage.getItem('role');
  const hasPlayer = location.pathname.startsWith('/client');

  // Custom panel size state (user can drag/resize width and height)
  const DEFAULT_PANEL_SIZE = { width: 420, height: 600 };
  const MIN_PANEL_SIZE = { width: 360, height: 460 };

  const [panelSize, setPanelSize] = useState(() => {
    try {
      const saved = localStorage.getItem('musicflow_ai_assistant_size');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
          const clampW = Math.max(MIN_PANEL_SIZE.width, Math.min(window.innerWidth - 48, parsed.width));
          const clampH = Math.max(MIN_PANEL_SIZE.height, Math.min(window.innerHeight - 120, parsed.height));
          return { width: clampW, height: clampH };
        }
      }
    } catch (err) {
      console.warn('Failed to read saved assistant size:', err);
    }
    return DEFAULT_PANEL_SIZE;
  });

  const [isResizing, setIsResizing] = useState(false);
  const resizeStateRef = useRef({
    startX: 0,
    startY: 0,
    startW: 0,
    startH: 0,
    direction: '',
  });

  // Drag and drop state for launcher button (allows free movement across the entire system)
  const [position, setPosition] = useState(() => {
    try {
      const saved = localStorage.getItem('musicflow_ai_assistant_btn_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return { x: 0, y: 0 };
  });

  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const buttonPosRef = useRef({ x: 0, y: 0 });
  const dragThreshold = 5;

  // Collision prevention: guarantees the round button never enters or overlaps the chat panel
  const getSafePosition = (candidateX, candidateY, openState, width, height) => {
    const btnSize = 58;
    const padding = 12;
    const nativeRight = 24;
    const nativeBottom = hasPlayer ? 104 : 24;

    const maxRight = nativeRight - padding;
    const maxLeft = -(window.innerWidth - nativeRight - btnSize - padding);
    const maxBottom = nativeBottom - padding;
    const maxTop = -(window.innerHeight - nativeBottom - btnSize - padding);

    let clampedX = Math.max(maxLeft, Math.min(maxRight, candidateX));
    let clampedY = Math.max(maxTop, Math.min(maxBottom, candidateY));

    // When chat is closed, user can freely drag button anywhere on screen
    if (!openState) {
      return { x: clampedX, y: clampedY };
    }

    // When chat is open, prevent button from overlapping the chat panel area
    // Panel right is 24px, bottom is (nativeBottom + 70)px.
    const buffer = 12; // Safety buffer gap

    // Horizontal overlap: button's x is within panel width
    const forbiddenXMin = -(width + buffer);
    const forbiddenXMax = btnSize + buffer;

    // Vertical overlap: button's y encroaches from nativeBottom into the panel height
    const forbiddenYMin = -(70 + height + buffer);
    const forbiddenYMax = -2; // Below this (y < -2), button encroaches into panel area

    const isInsideForbidden =
      clampedX >= forbiddenXMin &&
      clampedX <= forbiddenXMax &&
      clampedY >= forbiddenYMin &&
      clampedY <= forbiddenYMax;

    if (isInsideForbidden) {
      const distBelow = Math.abs(clampedY - 0);
      const safeLeft = forbiddenXMin - 8;
      const distLeft = Math.abs(clampedX - safeLeft);
      const safeAbove = forbiddenYMin - 8;
      const canGoAbove = safeAbove >= maxTop;
      const distAbove = canGoAbove ? Math.abs(clampedY - safeAbove) : Infinity;

      const minDist = Math.min(distBelow, distLeft, distAbove);

      if (minDist === distBelow) {
        clampedY = 0; // Snap cleanly below the chat panel
      } else if (minDist === distLeft) {
        clampedX = Math.max(maxLeft, safeLeft); // Snap cleanly to the left of chat panel
      } else {
        clampedY = Math.max(maxTop, safeAbove); // Snap cleanly above the chat panel
      }
    }

    return { x: clampedX, y: clampedY };
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    buttonPosRef.current = { ...effectivePosition };

    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.addEventListener('pointermove', handlePointerMove);
    e.currentTarget.addEventListener('pointerup', handlePointerUp);
    e.currentTarget.addEventListener('pointercancel', handlePointerUp);
  };

  const handlePointerMove = (e) => {
    const deltaX = e.clientX - dragStartRef.current.x;
    const deltaY = e.clientY - dragStartRef.current.y;

    if (!isDragging && (Math.abs(deltaX) > dragThreshold || Math.abs(deltaY) > dragThreshold)) {
      setIsDragging(true);
    }

    const rawX = buttonPosRef.current.x + deltaX;
    const rawY = buttonPosRef.current.y + deltaY;

    const safe = getSafePosition(rawX, rawY, isOpen, panelSize.width, panelSize.height);
    setPosition(safe);
  };

  const handlePointerUp = (e) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    e.currentTarget.removeEventListener('pointermove', handlePointerMove);
    e.currentTarget.removeEventListener('pointerup', handlePointerUp);
    e.currentTarget.removeEventListener('pointercancel', handlePointerUp);

    setTimeout(() => {
      setIsDragging(false);
    }, 60);

    // Persist position whenever user drops the button (both when open or closed)
    setPosition((current) => {
      try {
        localStorage.setItem('musicflow_ai_assistant_btn_pos', JSON.stringify(current));
      } catch {
        // ignore
      }
      return current;
    });
  };

  // Ensure button never overlaps the chat panel when open without triggering cascading effect renders
  const effectivePosition = isOpen
    ? getSafePosition(position.x, position.y, true, panelSize.width, panelSize.height)
    : position;

  const handleResizeStart = (e, direction) => {
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    resizeStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startW: panelSize.width,
      startH: panelSize.height,
      direction,
    };

    const handlePointerMoveResize = (moveEvt) => {
      const { startX, startY, startW, startH, direction: dir } = resizeStateRef.current;
      const deltaX = startX - moveEvt.clientX; // Dragging left increases width
      const deltaY = startY - moveEvt.clientY; // Dragging up increases height

      const maxW = Math.max(MIN_PANEL_SIZE.width, window.innerWidth - 48);
      const maxH = Math.max(MIN_PANEL_SIZE.height, window.innerHeight - (hasPlayer ? 190 : 110));

      let newW = startW;
      let newH = startH;

      if (dir.includes('w')) {
        newW = Math.max(MIN_PANEL_SIZE.width, Math.min(maxW, startW + deltaX));
      }
      if (dir.includes('n')) {
        newH = Math.max(MIN_PANEL_SIZE.height, Math.min(maxH, startH + deltaY));
      }

      setPanelSize({ width: Math.round(newW), height: Math.round(newH) });
    };

    const handlePointerUpResize = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', handlePointerMoveResize);
      window.removeEventListener('pointerup', handlePointerUpResize);
      window.removeEventListener('pointercancel', handlePointerUpResize);

      setPanelSize((current) => {
        try {
          localStorage.setItem('musicflow_ai_assistant_size', JSON.stringify(current));
        } catch (err) {
          console.warn('Failed to save assistant size:', err);
        }
        return current;
      });
    };

    window.addEventListener('pointermove', handlePointerMoveResize);
    window.addEventListener('pointerup', handlePointerUpResize);
    window.addEventListener('pointercancel', handlePointerUpResize);
  };

  const handleButtonClick = (e) => {
    if (isDragging) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    setIsOpen((prev) => !prev);
  };

  // Close assistant on Escape key (Lucian UX/UI Prompt #215 interaction)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, setIsOpen]);

  // Scroll to bottom of chat
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]);

  if (!userRole) return null; // Only show for logged in users

  const handleSend = async (overrideText, isVoiceOverride = false) => {
    const text = (typeof overrideText === 'string' ? overrideText : inputText).trim();
    if (!text) return;

    const isVoice = isVoiceOverride || isVoicePromptRef.current;
    isVoicePromptRef.current = false;
    pendingUserPromptRef.current = true;
    pendingVoicePromptRef.current = isVoice;
    setInputText('');

    const data = await sendMessage(text);
    if (data && isVoice && autoTTS) {
      const assistantMsg = data.message || (data.messages && data.messages.find((m) => m.role === 'model' || m.role === 'assistant'));
      const textToSpeak = data.assistantMessage || assistantMsg?.content || '';
      const msgId = assistantMsg?._id || 'assistant-latest';
      if (textToSpeak) {
        lastSpokenMessageIdRef.current = msgId;
        pendingUserPromptRef.current = false;
        pendingVoicePromptRef.current = false;
        speakTTS(textToSpeak, msgId);
      }
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendButtonRef.current?.triggerSend();
    }
  };

  const getActorRole = () => {
    if (location.pathname.startsWith('/artist')) return 'artist';
    if (location.pathname.startsWith('/client') || location.pathname.startsWith('/ai-mood')) return 'user';
    if (location.pathname.startsWith('/admin')) return 'admin';
    if (location.pathname === '/') {
      return userRole === 'admin' ? 'admin' : 'user';
    }
    return userRole || 'user';
  };

  const getQuickPrompts = () => {
    const actor = getActorRole();
    if (actor === 'artist') {
      return [
        { label: t('assistant.prompts.artistStatsLabel', '📊 Thống kê lượt nghe'), text: t('assistant.prompts.artistStatsText', 'Thống kê lượt nghe của tôi') },
        { label: t('assistant.prompts.artistSongsLabel', '🎵 Nhạc đã đăng'), text: t('assistant.prompts.artistSongsText', 'Danh sách nhạc tôi đã upload') },
        { label: t('assistant.prompts.artistUploadLabel', '📤 Tải bài hát mới'), text: t('assistant.prompts.artistUploadText', 'Mở trang upload nhạc') },
      ];
    }
    if (actor === 'admin') {
      return [
        { label: t('assistant.prompts.adminStatsLabel', '📈 Stats hệ thống'), text: t('assistant.prompts.adminStatsText', 'Hệ thống có bao nhiêu bài hát') },
        { label: t('assistant.prompts.adminAccountsLabel', '👥 Quản lý tài khoản'), text: t('assistant.prompts.adminAccountsText', 'Tìm tài khoản email admin@musicflow.com') },
        { label: t('assistant.prompts.adminDashboardLabel', '⚙️ Trang Dashboard'), text: t('assistant.prompts.adminDashboardText', 'Mở trang Dashboard admin') },
      ];
    }
    return [
      { label: t('assistant.prompts.sadLofiLabel'), text: t('assistant.prompts.sadLofiText') },
      { label: t('assistant.prompts.chillLabel'), text: t('assistant.prompts.chillText') },
      { label: t('assistant.prompts.trendingLabel'), text: t('assistant.prompts.trendingText') },
      { label: t('assistant.prompts.favoritesLabel'), text: t('assistant.prompts.favoritesText') },
    ];
  };

  return (
    <Box sx={{ position: 'fixed', zIndex: 9999 }}>
      {/* LAUNCHER BUTTON - Lucian UX/UI Prompt #215 with Draggable Mobility & Collision Avoidance */}
      <Tooltip title={isOpen ? t('assistant.tooltipClose') : t('assistant.tooltipOpen')} placement="left">
        <Box
          sx={{
            position: 'fixed',
            bottom: hasPlayer ? '104px' : '24px', // Shift up on client view to clear player bar
            right: '24px',
            transform: `translate(${effectivePosition.x}px, ${effectivePosition.y}px)`,
            cursor: isDragging ? 'grabbing' : 'pointer',
            touchAction: 'none',
            zIndex: 9999,
            transition: isDragging ? 'none' : 'transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)',
          }}
        >
          {/* Outer Breathing Glow Halo */}
          <Box
            sx={{
              position: 'absolute',
              inset: -6,
              borderRadius: '50%',
              background: isOpen
                ? 'linear-gradient(135deg, #EC4899 0%, #D93A55 100%)'
                : 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 40%, #06b6d4 100%)',
              opacity: isOpen ? 0.35 : 0.55,
              filter: 'blur(10px)',
              animation: isOpen ? 'none' : 'aiHaloPulse 2.8s ease-in-out infinite',
              '@keyframes aiHaloPulse': {
                '0%, 100%': { transform: 'scale(0.92)', opacity: 0.4 },
                '50%': { transform: 'scale(1.18)', opacity: 0.8 },
              },
              transition: 'background 0.35s ease, opacity 0.35s ease',
              pointerEvents: 'none',
            }}
          />

          {/* Main Interactive Button with Icon Morphing */}
          <IconButton
            onPointerDown={handlePointerDown}
            onClick={handleButtonClick}
            aria-label={isOpen ? t('assistant.tooltipClose', 'Đóng trợ lý AI') : t('assistant.tooltipOpen', 'Mở trợ lý AI')}
            aria-expanded={isOpen}
            sx={{
              position: 'relative',
              width: 58,
              height: 58,
              p: 0,
              borderRadius: '50%',
              boxShadow: isOpen
                ? '0 14px 28px -10px rgba(217, 58, 85, 0.6), 0 6px 16px rgba(0, 0, 0, 0.25)'
                : '0 14px 28px -10px rgba(106, 87, 242, 0.7), 0 0 20px rgba(6, 182, 212, 0.35)',
              background: isOpen
                ? 'linear-gradient(135deg, #EC4899 0%, #D93A55 100%)'
                : 'linear-gradient(135deg, #7B61FF 0%, #3D8BFF 55%, #1FB89A 100%)',
              border: '2px solid rgba(255, 255, 255, 0.8)',
              overflow: 'hidden',
              display: 'grid',
              placeItems: 'center',
              color: '#ffffff',
              cursor: 'pointer',
              transition: 'transform 0.3s cubic-bezier(0.3, 1.6, 0.5, 1), background 0.35s ease, box-shadow 0.35s ease',
              '&:hover': {
                transform: 'scale(1.1) rotate(4deg)',
                boxShadow: isOpen
                  ? '0 16px 36px -8px rgba(217, 58, 85, 0.7)'
                  : '0 16px 36px -8px rgba(106, 87, 242, 0.8), 0 0 24px rgba(6, 182, 212, 0.5)',
              },
              '&:active': {
                transform: 'scale(0.92)',
              },
            }}
          >
            {/* Assistant Icon (.c in Prompt #215) */}
            <Box
              sx={{
                position: 'absolute',
                width: 32,
                height: 32,
                display: 'grid',
                placeItems: 'center',
                transform: isOpen ? 'rotate(90deg) scale(0.5)' : 'none',
                opacity: isOpen ? 0 : 1,
                transition: 'transform 0.35s cubic-bezier(0.3, 1.5, 0.5, 1), opacity 0.2s ease',
                pointerEvents: 'none',
              }}
            >
              <Box
                component="img"
                src="/ai-assistant-icon.png"
                alt="AI Assistant"
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))',
                }}
              />
            </Box>

            {/* Close 'X' Icon (.x in Prompt #215) */}
            <Box
              sx={{
                position: 'absolute',
                width: 24,
                height: 24,
                display: 'grid',
                placeItems: 'center',
                transform: isOpen ? 'none' : 'rotate(-90deg) scale(0.5)',
                opacity: isOpen ? 1 : 0,
                transition: 'transform 0.35s cubic-bezier(0.3, 1.5, 0.5, 1), opacity 0.2s ease',
                pointerEvents: 'none',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            </Box>
          </IconButton>

          {/* Glowing Online Status Dot */}
          <Box
            sx={{
              position: 'absolute',
              top: 1,
              right: 1,
              width: 14,
              height: 14,
              borderRadius: '50%',
              bgcolor: '#10b981',
              border: '2.5px solid #0f172a',
              boxShadow: '0 0 10px #10b981',
              pointerEvents: 'none',
              transform: isOpen ? 'scale(0)' : 'scale(1)',
              opacity: isOpen ? 0 : 1,
              transition: 'transform 0.25s ease, opacity 0.2s ease',
            }}
          />
        </Box>
      </Tooltip>

      {/* CHAT PANEL - Lucian UX/UI Prompt #215 Scale & Spring Transform with Custom Resizing */}
      <Paper
        ref={panelRef}
        elevation={24}
        role="dialog"
        aria-modal="false"
        aria-hidden={!isOpen}
        sx={{
          position: 'fixed',
          bottom: isMobile ? '80px' : (hasPlayer ? '174px' : '94px'), // Always positioned above the round button with 12px gap
          right: isMobile ? '12px' : '24px',
          width: isMobile ? 'calc(100vw - 24px)' : panelSize.width,
          height: isMobile ? 'calc(100dvh - 170px)' : panelSize.height,
          maxHeight: isMobile ? 'calc(100dvh - 170px)' : `calc(100vh - ${hasPlayer ? 190 : 110}px)`,
          maxWidth: isMobile ? 'calc(100vw - 24px)' : 'calc(100vw - 48px)',
          minWidth: isMobile ? 'calc(100vw - 24px)' : MIN_PANEL_SIZE.width,
          minHeight: isMobile ? 'calc(100dvh - 170px)' : MIN_PANEL_SIZE.height,
          borderRadius: '24px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid',
          borderColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(22, 21, 27, 0.09)',
          backdropFilter: 'blur(20px)',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark'
              ? 'rgba(19, 20, 28, 0.94)'
              : 'rgba(255, 255, 255, 0.96)',
          boxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? '0 0 0 1px rgba(255, 255, 255, 0.08), 0 30px 60px -20px rgba(0, 0, 0, 0.7)'
              : '0 0 0 1px rgba(22, 21, 27, 0.09), 0 30px 60px -20px rgba(40, 30, 80, 0.25)',
          zIndex: 9998,
          userSelect: isResizing ? 'none' : 'auto',
          // Prompt #215 Transform Origin & Spring Scale Transitions
          transformOrigin: isMobile
            ? 'calc(100% - 24px) calc(100% + 44px)'
            : 'calc(100% - 29px) calc(100% + 41px)',
          transform: isOpen ? 'none' : 'scale(0.1)',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          visibility: isOpen ? 'visible' : 'hidden',
          transition: isResizing
            ? 'none'
            : (isOpen
                ? 'transform 0.45s cubic-bezier(0.3, 1.15, 0.4, 1), opacity 0.25s ease'
                : 'transform 0.45s cubic-bezier(0.3, 1.15, 0.4, 1), opacity 0.25s ease, visibility 0.45s'),
          '@media (prefers-reduced-motion: reduce)': {
            transition: 'none !important',
            transform: isOpen ? 'none' : 'scale(0.1)',
          },
        }}
      >
        {/* RESIZE HANDLES (Desktop only) */}
        {!isMobile && (
          <>
            {/* Top-Left Corner Handle (Width & Height) */}
            <Tooltip title={t('assistant.resizeCornerTooltip', 'Kéo để chỉnh kích thước (Rộng & Cao)')} placement="top-start">
              <Box
                onPointerDown={(e) => handleResizeStart(e, 'nw')}
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: 26,
                  height: 26,
                  cursor: 'nwse-resize',
                  zIndex: 30,
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'flex-start',
                  p: '5px',
                  touchAction: 'none',
                  userSelect: 'none',
                  '&:hover .corner-grip': {
                    borderColor: '#8b5cf6',
                    opacity: 1,
                    transform: 'scale(1.2)',
                  },
                }}
              >
                <Box
                  className="corner-grip"
                  sx={{
                    width: 10,
                    height: 10,
                    borderTop: '2.5px solid',
                    borderLeft: '2.5px solid',
                    borderColor: 'rgba(255, 255, 255, 0.45)',
                    opacity: 0.7,
                    transition: 'all 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)',
                    borderRadius: '2px 0 0 0',
                  }}
                />
              </Box>
            </Tooltip>

            {/* Left Edge Handle (Width) */}
            <Tooltip title={t('assistant.resizeWidthTooltip', 'Kéo để chỉnh độ rộng')} placement="left">
              <Box
                onPointerDown={(e) => handleResizeStart(e, 'w')}
                sx={{
                  position: 'absolute',
                  top: 26,
                  left: 0,
                  bottom: 26,
                  width: 8,
                  cursor: 'ew-resize',
                  zIndex: 25,
                  touchAction: 'none',
                  '&:hover': {
                    bgcolor: 'rgba(139, 92, 246, 0.3)',
                  },
                  transition: 'background-color 0.2s',
                }}
              />
            </Tooltip>

            {/* Top Edge Handle (Height) */}
            <Tooltip title={t('assistant.resizeHeightTooltip', 'Kéo để chỉnh độ cao')} placement="top">
              <Box
                onPointerDown={(e) => handleResizeStart(e, 'n')}
                sx={{
                  position: 'absolute',
                  top: 0,
                  left: 26,
                  right: 50,
                  height: 8,
                  cursor: 'ns-resize',
                  zIndex: 25,
                  touchAction: 'none',
                  '&:hover': {
                    bgcolor: 'rgba(139, 92, 246, 0.3)',
                  },
                  transition: 'background-color 0.2s',
                }}
              />
            </Tooltip>
          </>
        )}

        {/* HEADER */}
        <Box
          sx={{
            p: 2,
            background: 'linear-gradient(135deg, rgba(108,99,255,0.15) 0%, rgba(0,188,212,0.1) 100%)',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Avatar
              src="/ai-assistant-icon.png"
              sx={{
                width: 40,
                height: 40,
                boxShadow: '0 2px 10px rgba(124, 58, 237, 0.4)',
                border: '1.5px solid rgba(255, 255, 255, 0.3)',
              }}
            />
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={800} noWrap>
                {t('assistant.title')}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                {isLoading ? t('assistant.processing') : t('assistant.online')}
              </Typography>
            </Box>

            {/* Toolbar Actions */}
            <Stack direction="row" spacing={0.5}>
              {showHistory ? (
                <Tooltip title={t('assistant.back')}>
                  <IconButton size="small" onClick={() => setShowHistory(false)}>
                    <BackIcon />
                  </IconButton>
                </Tooltip>
              ) : (
                <>
                  <Tooltip title={autoTTS ? t('assistant.autoTtsOn', 'Tự động phản hồi bằng giọng nói khi dùng Voice: BẬT') : t('assistant.autoTtsOff', 'Tự động phản hồi bằng giọng nói: TẮT')}>
                    <IconButton
                      size="small"
                      onClick={toggleAutoTTS}
                      sx={{
                        color: autoTTS ? '#00e5ff' : 'text.secondary',
                        bgcolor: autoTTS ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
                        border: autoTTS ? '1px solid rgba(0, 229, 255, 0.35)' : '1px solid transparent',
                        transition: 'all 0.2s ease',
                        '&:hover': {
                          color: '#00e5ff',
                          bgcolor: 'rgba(0, 229, 255, 0.22)',
                        },
                      }}
                    >
                      {autoTTS ? <VolumeUpIcon sx={{ fontSize: 18 }} /> : <VolumeOffIcon sx={{ fontSize: 18 }} />}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('assistant.newChatTooltip', 'Cuộc trò chuyện mới')}>
                    <IconButton size="small" onClick={() => startNewConversation('global')}>
                      <AddIcon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('assistant.historyTooltip', 'Lịch sử chat')}>
                    <IconButton size="small" onClick={() => setShowHistory(true)}>
                      <HistoryIcon />
                    </IconButton>
                  </Tooltip>
                  {!isMobile && (
                    <Tooltip title={panelSize.width > 500 ? t('assistant.shrinkPanelTooltip', 'Thu nhỏ về kích thước chuẩn (420x600)') : t('assistant.expandPanelTooltip', 'Mở rộng khung chat (680x720)')}>
                      <IconButton
                        size="small"
                        onClick={() => {
                          const nextSize = panelSize.width > 500 ? DEFAULT_PANEL_SIZE : { width: 680, height: 720 };
                          setPanelSize(nextSize);
                          try {
                            localStorage.setItem('musicflow_ai_assistant_size', JSON.stringify(nextSize));
                          } catch {
                            // ignore
                          }
                        }}
                        sx={{ color: 'text.secondary', '&:hover': { color: 'primary.main' } }}
                      >
                        {panelSize.width > 500 ? (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="4 14 10 14 10 20" />
                            <polyline points="20 10 14 10 14 4" />
                            <line x1="14" y1="10" x2="21" y2="3" />
                            <line x1="3" y1="21" x2="10" y2="14" />
                          </svg>
                        ) : (
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="15 3 21 3 21 9" />
                            <polyline points="9 21 3 21 3 15" />
                            <line x1="21" y1="3" x2="14" y2="10" />
                            <line x1="3" y1="21" x2="10" y2="14" />
                          </svg>
                        )}
                      </IconButton>
                    </Tooltip>
                  )}
                </>
              )}
              <IconButton size="small" onClick={() => setIsOpen(false)}>
                <CloseIcon />
              </IconButton>
            </Stack>
          </Stack>
        </Box>

          {/* MAIN PANEL CONTENT */}
          <Box sx={{ flexGrow: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            {showHistory ? (
              /* HISTORY VIEW */
              <Box sx={{ p: 1.5 }}>
                <Typography variant="overline" color="text.secondary" sx={{ px: 1, display: 'block', mb: 1 }}>
                  {t('assistant.historyTitle', 'Lịch sử hội thoại')}
                </Typography>
                {conversations.length === 0 ? (
                  <Stack spacing={2} alignItems="center" justifyContent="center" sx={{ py: 8, color: 'text.secondary' }}>
                    <ChatIcon sx={{ fontSize: 40, opacity: 0.5 }} />
                    <Typography variant="body2">{t('assistant.historyEmpty', 'Chưa có cuộc hội thoại nào.')}</Typography>
                  </Stack>
                ) : (
                  <List disablePadding>
                    {conversations.map((conv) => (
                      <ListItem
                        key={conv._id}
                        disablePadding
                        secondaryAction={
                          <IconButton
                            edge="end"
                            size="small"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteConversation(conv._id);
                            }}
                            sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        }
                        sx={{
                          mb: 0.5,
                          borderRadius: 2,
                          overflow: 'hidden',
                          bgcolor: activeConversationId === conv._id ? 'action.selected' : 'transparent',
                        }}
                      >
                        <ListItemButton
                          onClick={async () => {
                            setShowHistory(false);
                            await loadConversationDetail(conv._id);
                          }}
                        >
                          <ListItemText
                            primary={conv.title || t('assistant.untitledConversation', 'Hội thoại không tiêu đề')}
                            secondary={conv.lastMessage || t('assistant.emptyConversation', 'Trống')}
                            primaryTypographyProps={{
                              noWrap: true,
                              fontSize: 14,
                              fontWeight: activeConversationId === conv._id ? 700 : 500,
                            }}
                            secondaryTypographyProps={{
                              noWrap: true,
                              fontSize: 12,
                            }}
                          />
                        </ListItemButton>
                      </ListItem>
                    ))}
                  </List>
                )}
              </Box>
            ) : (
              /* CHAT MESSAGES VIEW */
              <Box sx={{ p: 2, flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {messages.length === 0 ? (
                  <Stack
                    spacing={2.5}
                    alignItems="center"
                    justifyContent="center"
                    sx={{ flexGrow: 1, py: 6, textAlign: 'center', px: 2 }}
                  >
                    <Box
                      component="img"
                      src="/ai-assistant-icon.png"
                      alt=""
                      sx={{ width: 48, height: 48, objectFit: 'contain' }}
                    />
                    <Box>
                      <Typography variant="subtitle1" fontWeight={800} gutterBottom>
                        {t('assistant.welcomeTitle')}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t('assistant.welcomeSubtitle')}
                      </Typography>
                    </Box>
                  </Stack>
                ) : (
                  messages.map((msg) => {
                    const isAssistant = msg.role === 'assistant';
                    const imageUrl = isAssistant ? (msg.metadata?.imageUrl || 
                      msg.metadata?.image || 
                      (msg.content && msg.content.match(/\((https:\/\/image\.pollinations\.ai[^)]+)\)/)?.[1])) : null;
                    const cleanContent = msg.content 
                      ? msg.content.replace(/!\[.*?\]\(https:\/\/.*?\)/g, '').trim() 
                      : '';

                    return (
                      <Stack
                        key={msg._id}
                        direction="row"
                        justifyContent={isAssistant ? 'flex-start' : 'flex-end'}
                        spacing={1}
                        sx={{ maxWidth: '85%', alignSelf: isAssistant ? 'flex-start' : 'flex-end' }}
                      >
                        {isAssistant && (
                          <Avatar
                            src="/ai-assistant-icon.png"
                            alt="MusicFlow AI"
                            sx={{ width: 28, height: 28 }}
                          />
                        )}
                        <Stack spacing={1} sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Paper
                            sx={{
                              p: 1.5,
                              borderRadius: isAssistant ? '0px 14px 14px 14px' : '14px 0px 14px 14px',
                              bgcolor: isAssistant
                                ? (theme) => (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9')
                                : 'primary.main',
                              color: isAssistant ? 'text.primary' : 'white',
                              border: isAssistant ? '1px solid' : 'none',
                              borderColor: 'divider',
                              animation: isAssistant ? 'none' : 'u005-pop .45s cubic-bezier(.3,1.5,.5,1) both',
                            }}
                          >
                            {cleanContent && (
                              isAssistant ? (
                                <FormattedBotContent
                                  content={cleanContent}
                                  metadata={msg.metadata}
                                  playlists={playlists}
                                  onPlaySong={handlePlaySong}
                                />
                              ) : (
                                <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.5 }}>
                                  {cleanContent}
                                </Typography>
                              )
                            )}

                            {/* Render AI Generated Image Preview if available */}
                            {imageUrl && (
                              <Box
                                sx={{
                                  mt: cleanContent ? 1.5 : 0,
                                  borderRadius: 2.5,
                                  overflow: 'hidden',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                                  width: '100%',
                                }}
                              >
                                <Box
                                  sx={{
                                    position: 'relative',
                                    width: '100%',
                                    paddingTop: '100%', // 1:1 Aspect Ratio Square
                                    overflow: 'hidden',
                                    bgcolor: '#0f172a',
                                    cursor: 'pointer',
                                    '&:hover .artwork-overlay': { opacity: 1 },
                                    '&:hover .artwork-img': { transform: 'scale(1.04)' },
                                  }}
                                  onClick={() => window.open(imageUrl, '_blank')}
                                >
                                  <Box
                                    className="artwork-img"
                                    component="img"
                                    src={imageUrl}
                                    alt={msg.metadata?.prompt || 'AI Artwork'}
                                    sx={{
                                      position: 'absolute',
                                      top: 0,
                                      left: 0,
                                      width: '100%',
                                      height: '100%',
                                      objectFit: 'cover',
                                      transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                                    }}
                                  />

                                  {/* Glassmorphic Overlay on Hover */}
                                  <Box
                                    className="artwork-overlay"
                                    sx={{
                                      position: 'absolute',
                                      inset: 0,
                                      bgcolor: 'rgba(15, 23, 42, 0.45)',
                                      backdropFilter: 'blur(4px)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      opacity: 0,
                                      transition: 'opacity 0.25s ease',
                                    }}
                                  >
                                    <Button
                                      variant="contained"
                                      size="small"
                                      startIcon={<OpenIcon sx={{ fontSize: 14 }} />}
                                      sx={{
                                        borderRadius: 20,
                                        bgcolor: 'rgba(255,255,255,0.9)',
                                        color: '#0f172a',
                                        fontWeight: 700,
                                        fontSize: 11,
                                        textTransform: 'none',
                                        px: 1.5,
                                        '&:hover': { bgcolor: '#ffffff' },
                                      }}
                                    >
                                      {t('assistant.viewFullHd', 'Xem full HD')}
                                    </Button>
                                  </Box>
                                </Box>

                                {/* Bottom Action Footer Bar */}
                                <Stack
                                  direction="row"
                                  alignItems="center"
                                  justifyContent="space-between"
                                  sx={{
                                    px: 1.5,
                                    py: 1,
                                    bgcolor: (theme) =>
                                      theme.palette.mode === 'dark' ? 'rgba(15, 23, 42, 0.95)' : '#f1f5f9',
                                    borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                                  }}
                                >
                                  <Stack direction="row" spacing={0.5} alignItems="center">
                                    <SparklesIcon sx={{ fontSize: 13, color: '#a855f7' }} />
                                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 10 }}>
                                      AI Cover (1024×1024)
                                    </Typography>
                                  </Stack>

                                  <Button
                                    variant="contained"
                                    size="small"
                                    startIcon={<DownloadIcon sx={{ fontSize: 13 }} />}
                                    onClick={() => window.open(imageUrl, '_blank')}
                                    sx={{
                                      borderRadius: 10,
                                      background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                                      color: '#fff',
                                      fontWeight: 700,
                                      fontSize: 10,
                                      textTransform: 'none',
                                      px: 1.25,
                                      py: 0.25,
                                      minWidth: 0,
                                      boxShadow: '0 2px 6px rgba(124, 58, 237, 0.35)',
                                      '&:hover': {
                                        background: 'linear-gradient(135deg, #6d28d9, #4338ca)',
                                      },
                                    }}
                                  >
                                    {t('assistant.download', 'Tải về')}
                                  </Button>
                                </Stack>
                              </Box>
                            )}

                            {/* TTS Voice Speaker Button */}
                            {isAssistant && cleanContent && (
                              <Stack direction="row" spacing={0.8} alignItems="center" sx={{ mt: 0.8 }}>
                                <Tooltip title={speakingMessageId === msg._id ? t('assistant.stopTtsTooltip', 'Tắt giọng nói AI (Dừng đọc)') : t('assistant.playTtsTooltip', 'Nghe giọng đọc tiếng Việt')}>
                                  <IconButton
                                    size="small"
                                    onClick={() => {
                                      if (speakingMessageId === msg._id) {
                                        stopTTS();
                                      } else {
                                        speakTTS(cleanContent, msg._id);
                                      }
                                    }}
                                    sx={{
                                      p: 0.45,
                                      color: speakingMessageId === msg._id ? '#ff5252' : 'text.secondary',
                                      bgcolor: speakingMessageId === msg._id ? 'rgba(255, 82, 82, 0.18)' : 'rgba(255, 255, 255, 0.05)',
                                      border: speakingMessageId === msg._id ? '1px solid rgba(255, 82, 82, 0.45)' : '1px solid transparent',
                                      transition: 'all 0.2s ease',
                                      '&:hover': {
                                        color: speakingMessageId === msg._id ? '#ff7878' : '#00e5ff',
                                        bgcolor: speakingMessageId === msg._id ? 'rgba(255, 82, 82, 0.28)' : 'rgba(0, 229, 255, 0.22)',
                                      },
                                    }}
                                  >
                                    {speakingMessageId === msg._id ? (
                                      <VolumeOffIcon
                                        sx={{
                                          fontSize: 15,
                                          animation: 'pulseTTS 1.2s infinite ease-in-out',
                                          '@keyframes pulseTTS': {
                                            '0%, 100%': { transform: 'scale(1)' },
                                            '50%': { transform: 'scale(1.25)' },
                                          },
                                        }}
                                      />
                                    ) : (
                                      <VolumeUpIcon sx={{ fontSize: 15 }} />
                                    )}
                                  </IconButton>
                                </Tooltip>
                                {speakingMessageId === msg._id && (
                                  <Typography
                                    variant="caption"
                                    onClick={stopTTS}
                                    sx={{
                                      fontSize: 11,
                                      color: '#00e5ff',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                      userSelect: 'none',
                                      '&:hover': { color: '#ff5252', textDecoration: 'underline' },
                                    }}
                                  >
                                    {t('assistant.speakingIndicator', 'Đang phát giọng nói (nhấn để tắt)...')}
                                  </Typography>
                                )}
                              </Stack>
                            )}
                          </Paper>
                          {isAssistant && msg.playlistId && (
                            <CompactPlaylistCard
                              playlistId={msg.playlistId}
                              playlists={playlists}
                              onPlaySong={(song, songs) => executeCapability('PLAY_SONG', { song, songs })}
                              onPlayAll={(songs) => executeCapability('LOAD_PLAYLIST', { songs })}
                            />
                          )}

                        </Stack>
                      </Stack>
                    );
                  })
                )}

                {/* Loader Pulse bubble */}
                {isLoading && (
                  <Stack direction="row" spacing={1} sx={{ maxWidth: '85%', alignSelf: 'flex-start' }}>
                    <Avatar
                      src="/ai-assistant-icon.png"
                      alt="MusicFlow AI"
                      sx={{ width: 28, height: 28 }}
                    />
                    <Paper
                      sx={{
                        p: 1.5,
                        borderRadius: '0px 14px 14px 14px',
                        bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9'),
                        border: '1px solid',
                        borderColor: 'divider',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: 60,
                      }}
                    >
                      <CircularProgress size={16} color="primary" />
                    </Paper>
                  </Stack>
                )}
                <div ref={messagesEndRef} />
              </Box>
            )}
          </Box>

          {/* COMPOSER & QUICK ACTIONS */}
          {!showHistory && (
            <Box
              sx={{
                p: 2,
                borderTop: '1px solid',
                borderColor: 'divider',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(31, 41, 55, 0.4)'
                    : 'rgba(248, 250, 252, 0.8)',
              }}
            >
              {/* Quick Actions Tags */}
              {messages.length === 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1, fontWeight: 700 }}>
                    {t('assistant.quickSuggestions')}
                  </Typography>
                  <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ gap: 1 }}>
                    {getQuickPrompts().map((prompt, idx) => (
                      <Button
                        key={idx}
                        variant="outlined"
                        size="small"
                        onClick={() => {
                          isVoicePromptRef.current = false;
                          handleSend(prompt.text, false);
                        }}
                        sx={{
                          borderRadius: 4,
                          textTransform: 'none',
                          fontSize: 11,
                          py: 0.5,
                          px: 1.5,
                          color: 'text.secondary',
                          borderColor: 'divider',
                          '&:hover': {
                            color: 'primary.main',
                            borderColor: 'primary.main',
                            bgcolor: 'primary.lighter',
                          },
                        }}
                      >
                        {prompt.label}
                      </Button>
                    ))}
                  </Stack>
                </Box>
              )}

              {/* Live Voice Indicator Banner */}
              {isVoiceListening && (
                <Box
                  sx={{
                    mb: 1,
                    px: 1.5,
                    py: 0.75,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                  }}
                >
                  <MicIcon
                    sx={{
                      fontSize: 16,
                      color: '#ef4444',
                      animation: 'pulseVoiceAssistant 1.4s infinite ease-in-out',
                      '@keyframes pulseVoiceAssistant': {
                        '0%': { transform: 'scale(1)' },
                        '50%': { transform: 'scale(1.2)' },
                        '100%': { transform: 'scale(1)' },
                      },
                    }}
                  />
                  <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 600, flexGrow: 1 }} noWrap>
                    {inputText ? `"${inputText}"` : t('assistant.listeningQuestion')}
                  </Typography>
                  <Button
                    size="small"
                    color="error"
                    onClick={stopVoiceListening}
                    sx={{ minWidth: 0, p: 0, fontSize: 11, fontWeight: 700, textTransform: 'none' }}
                  >
                    {t('assistant.done')}
                  </Button>
                </Box>
              )}

              {/* Text Input */}
              <TextField
                fullWidth
                size="small"
                className={isInputShaking ? 'u005-shake' : ''}
                placeholder={isVoiceListening ? t('assistant.listeningPlaceholder') : t('assistant.inputPlaceholder')}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  isVoicePromptRef.current = false;
                }}
                onKeyDown={handleKeyPress}
                disabled={isLoading}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end" sx={{ gap: 0.5, alignItems: 'center' }}>
                        <Tooltip title={isVoiceListening ? t('assistant.voiceListeningTooltip', 'Đang nghe... Bấm để dừng') : t('assistant.voiceSpeakTooltip', 'Nói chuyện bằng giọng nói')}>
                          <IconButton
                            size="small"
                            onClick={handleToggleVoice}
                            disabled={isLoading}
                            sx={{
                              color: isVoiceListening ? '#ef4444' : 'text.secondary',
                              bgcolor: isVoiceListening ? 'rgba(239, 68, 68, 0.15)' : 'transparent',
                              animation: isVoiceListening ? 'pulseVoiceAssistantBtn 1.4s infinite ease-in-out' : 'none',
                              '@keyframes pulseVoiceAssistantBtn': {
                                '0%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(239, 68, 68, 0.6)' },
                                '50%': { transform: 'scale(1.15)', boxShadow: '0 0 0 6px rgba(239, 68, 68, 0)' },
                                '100%': { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(239, 68, 68, 0)' },
                              },
                              '&:hover': {
                                color: isVoiceListening ? '#dc2626' : 'primary.main',
                                bgcolor: isVoiceListening ? 'rgba(239, 68, 68, 0.25)' : 'rgba(108, 99, 255, 0.1)',
                              },
                            }}
                          >
                            <MicIcon sx={{ fontSize: 19 }} />
                          </IconButton>
                        </Tooltip>

                        <PaperPlaneSendButton
                          ref={sendButtonRef}
                          onSend={handleSend}
                          disabled={isLoading}
                          hasContent={Boolean(inputText.trim())}
                          rootRef={panelRef}
                          onEmptyTrigger={() => {
                            setIsInputShaking(true);
                            setTimeout(() => setIsInputShaking(false), 450);
                          }}
                        />
                      </InputAdornment>
                    ),
                    sx: {
                      borderRadius: '24px',
                      pr: 1,
                    },
                  },
                }}
              />
            </Box>
          )}
        </Paper>

      {/* Dialog Nâng cấp cước khi hết hạn mức AI */}
      <Dialog
        open={upgradeDialogOpen}
        onClose={() => setUpgradeDialogOpen(false)}
        PaperProps={{
          sx: {
            background: 'rgba(21, 21, 35, 0.95)',
            backdropFilter: 'blur(10px)',
            borderRadius: '16px',
            border: '1px solid rgba(108, 99, 255, 0.2)',
            color: 'white',
            maxWidth: '400px',
            width: '100%',
            p: 1,
            zIndex: 1400,
          }
        }}
      >
        <DialogContent sx={{ textAlign: 'center', p: 3 }}>
          <Box
            sx={{
              width: 54,
              height: 54,
              borderRadius: '50%',
              bgcolor: 'rgba(108, 99, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              border: '1px solid rgba(108, 99, 255, 0.3)',
            }}
          >
            <SparklesIcon sx={{ color: '#ffd700', fontSize: 28 }} />
          </Box>
          
          <Typography variant="h6" fontWeight={850} gutterBottom sx={{
            background: 'linear-gradient(90deg, #6c63ff, #00bcd4)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}>
            {t('assistant.quotaTitle', 'Hết hạn mức AI hôm nay')}
          </Typography>
          
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3 }}>
            {localStorage.getItem('role') === 'artist'
              ? t('assistant.quotaArtistDesc', 'Tài khoản Nghệ sĩ của bạn đã đạt giới hạn yêu cầu trợ lý AI Studio trong ngày. Nâng cấp Artist Studio Pro để nhận 20 lượt/ngày và mở rộng kho lưu trữ 5GB!')
              : t('assistant.quotaUserDesc', 'Tài khoản của bạn đã sử dụng hết số lượt yêu cầu trợ lý AI trong ngày. Nâng cấp các gói cước Premium để mở rộng hạn mức và trò chuyện AI không giới hạn!')}
          </Typography>

          <Stack spacing={1}>
            <Button
              variant="contained"
              fullWidth
              onClick={() => {
                setUpgradeDialogOpen(false);
                setIsOpen(false);
                if (localStorage.getItem('role') === 'artist') {
                  navigate('/artist/pro');
                } else {
                  navigate('/premium');
                }
              }}
              sx={{
                bgcolor: '#6c63ff',
                '&:hover': { bgcolor: '#574feb' },
                fontWeight: 700,
                borderRadius: '8px',
                py: 1,
                textTransform: 'none',
              }}
            >
              {localStorage.getItem('role') === 'artist' ? t('assistant.upgradeArtistPro', 'Nâng cấp Artist Studio Pro') : t('assistant.upgradePremiumNow', 'Nâng cấp tài khoản ngay')}
            </Button>
            <Button
              variant="text"
              fullWidth
              onClick={() => setUpgradeDialogOpen(false)}
              sx={{
                color: 'text.secondary',
                fontWeight: 600,
                borderRadius: '8px',
                textTransform: 'none',
              }}
            >
              {t('assistant.later', 'Để sau')}
            </Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </Box>
  );
}

// Hỗ trợ hiển thị Playlist thu nhỏ trong khung chat trợ lý
function CompactPlaylistCard({ playlistId, playlists, onPlaySong, onPlayAll }) {
  const { t } = useLanguage();
  const playlist = playlists.find(p => p._id === playlistId || p.id === playlistId);
  const { currentSong, isPlaying, executeCapability } = useAssistant();
  const containerRef = useRef(null);
  
  const songs = playlist?.songs || [];

  const isCurrentPlaylistPlaying = (() => {
    if (!isPlaying || !currentSong) return false;
    return songs.some(song => song._id === currentSong._id || song.id === currentSong._id);
  })();

  useEffect(() => {
    if (!currentSong || !containerRef.current) return;

    // Find the element of the currently playing song inside our container
    const activeElement = containerRef.current.querySelector('.active-song-item');
    if (activeElement) {
      const container = containerRef.current;
      const parentRect = container.getBoundingClientRect();
      const childRect = activeElement.getBoundingClientRect();

      // Check if the playing song element is out of the container's visible area
      const isOutOfView = childRect.top < parentRect.top || childRect.bottom > parentRect.bottom;

      if (isOutOfView) {
        activeElement.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest'
        });
      }
    }
  }, [currentSong]);

  const handlePlayAllClick = (e) => {
    e.stopPropagation();
    if (isCurrentPlaylistPlaying) {
      executeCapability('TOGGLE_PLAY');
    } else {
      const isSongInPlaylist = currentSong && songs.some(song => song._id === currentSong._id || song.id === currentSong._id);
      if (isSongInPlaylist) {
        executeCapability('TOGGLE_PLAY');
      } else {
        onPlayAll(songs);
      }
    }
  };

  return (
    <Paper
      elevation={2}
      sx={{
        mt: 1,
        p: 1.5,
        borderRadius: 2.5,
        border: '1px solid rgba(139, 92, 246, 0.25)',
        background: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.7)' : '#f8fafc',
        width: '100%',
        boxSizing: 'border-box',
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <SparklesIcon sx={{ color: '#8b5cf6', fontSize: 16 }} />
        <Typography variant="caption" fontWeight={850} noWrap sx={{ flexGrow: 1, color: 'text.primary' }}>
          {playlist.title}
        </Typography>

        {songs.length > 0 && (
          <Tooltip title={isCurrentPlaylistPlaying ? t('assistant.pause', 'Tạm dừng') : t('assistant.playAll', 'Phát tất cả')}>
            <IconButton
              size="small"
              onClick={handlePlayAllClick}
              sx={{
                color: '#8b5cf6',
                p: 0.5,
                bgcolor: 'rgba(139, 92, 246, 0.1)',
                '&:hover': {
                  bgcolor: 'rgba(139, 92, 246, 0.2)',
                }
              }}
            >
              {isCurrentPlaylistPlaying ? (
                <PauseIcon sx={{ fontSize: 18 }} />
              ) : (
                <PlayIcon sx={{ fontSize: 18 }} />
              )}
            </IconButton>
          </Tooltip>
        )}
      </Stack>
      <Divider sx={{ my: 0.75 }} />
      <Stack
        ref={containerRef}
        spacing={0.5}
        sx={{
          maxHeight: '30vh',
          overflowY: 'auto',
          pr: 0.5,
          '&::-webkit-scrollbar': {
            width: '4px',
          },
          '&::-webkit-scrollbar-track': {
            background: 'transparent',
          },
          '&::-webkit-scrollbar-thumb': {
            background: 'rgba(139, 92, 246, 0.3)',
            borderRadius: '4px',
          },
          '&::-webkit-scrollbar-thumb:hover': {
            background: 'rgba(139, 92, 246, 0.5)',
          },
        }}
      >
        {songs.map((song, index) => {
          if (!song) return null;
          const artistName = Array.isArray(song.artists)
            ? song.artists.map((a) => a?.name || a).filter(Boolean).join(', ')
            : t('assistant.unknownArtist', 'Nghệ sĩ ẩn danh');

          const isCurrentSong = currentSong && (currentSong._id === song._id || currentSong.id === song._id);

          return (
            <Stack
              key={song._id || index}
              direction="row"
              alignItems="center"
              spacing={1}
              onClick={() => onPlaySong(song, songs)}
              className={isCurrentSong ? 'active-song-item' : ''}
              sx={{
                p: 0.5,
                borderRadius: 1,
                cursor: 'pointer',
                bgcolor: isCurrentSong ? 'rgba(139, 92, 246, 0.12)' : 'transparent',
                transition: 'all 0.2s ease',
                '&:hover': {
                  bgcolor: isCurrentSong ? 'rgba(139, 92, 246, 0.2)' : 'action.hover'
                }
              }}
            >
              <Avatar
                src={song.imageUrl}
                variant="rounded"
                sx={{ width: 24, height: 24, borderRadius: 0.5 }}
              >
                <MusicIcon sx={{ fontSize: 14 }} />
              </Avatar>
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography
                  variant="caption"
                  fontWeight={isCurrentSong ? 850 : 700}
                  noWrap
                  sx={{
                    display: 'block',
                    fontSize: 11,
                    lineHeight: 1.2,
                    color: isCurrentSong ? '#8b5cf6' : 'text.primary'
                  }}
                >
                  {song.title}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontSize: 9, lineHeight: 1 }}>
                  {artistName}
                </Typography>
              </Box>
            </Stack>
          );
        })}
        {songs.length === 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', p: 1, textAlign: 'center' }}>
            {t('assistant.noSongs', 'Chưa có bài hát nào.')}
          </Typography>
        )}
      </Stack>
    </Paper>
  );
}
