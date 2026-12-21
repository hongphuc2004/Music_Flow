/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { resolveSongStreamUrl, clientSongsApi, clientUserApi, clientAdsApi } from '../../../services/client.service.js';
import { useAssistant } from '../../../features/assistant/AssistantProvider.jsx';
import { API_BASE_URL } from '../../../services/api.js';
import useAppToast from '../../../components/common/js/useAppToast';
import { KaraokeAudioEngine } from '../../../utils/karaokeAudioEngine.js';

// Custom hooks extracted from this file
import { useTracking } from '../../../hooks/player/useTracking.js';
import { useLyrics } from '../../../hooks/player/useLyrics.js';
import { useMoodRadio } from '../../../hooks/player/useMoodRadio.js';
import { useAutoplay } from '../../../hooks/player/useAutoplay.js';

// ---------------------------------------------------------------------------
// Contexts
// ---------------------------------------------------------------------------

const ClientPlayerStateContext = createContext(null);
const ClientPlayerActionsContext = createContext(null);
const ClientPlayerMetaContext = createContext(null);

// ---------------------------------------------------------------------------
// Local helpers
// ---------------------------------------------------------------------------

const MAX_RECENT_PLAYED = 40;

function getRecentPlayedStorageKey() {
  const userId = localStorage.getItem('userId') || 'anonymous';
  return `musicflow_recent_played_${userId}`;
}

function saveRecentPlayedSong(song) {
  if (!song?._id) return;
  try {
    const key = getRecentPlayedStorageKey();
    const current = JSON.parse(localStorage.getItem(key) || '[]');
    const next = [
      { ...song, playedAt: new Date().toISOString() },
      ...current.filter((item) => item?._id !== song._id),
    ].slice(0, MAX_RECENT_PLAYED);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore malformed localStorage history and start a fresh list next time.
  }
}

function normalizeSong(song) {
  if (!song) return null;
  const artistText = Array.isArray(song.artists)
    ? song.artists.map((a) => a?.name).filter(Boolean).join(', ')
    : song.artistText || song.artist || '';
  return {
    ...song,
    _id: song._id,
    title: song.title || 'Unknown song',
    imageUrl: song.imageUrl || '',
    artistText,
    duration: song.duration || 0,
    audioMetadata: song.audioMetadata || null,
    isPremium: Boolean(song.isPremium),
    streamUrl: song._id
      ? resolveSongStreamUrl(song._id)
      : song.streamUrl || song.audioUrl || '',
  };
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function ClientPlayerProvider({ children }) {
  const { showToast } = useAppToast();
  // --- Core audio state ---
  const audioRef = useRef(null);
  const [currentSong, setCurrentSong] = useState(null);
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState('off');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isKaraokeMode, setIsKaraokeMode] = useState(false);
  const karaokeEngineRef = useRef(null);

  const [autoplay, setAutoplay] = useState(
    () => localStorage.getItem('musicflow_autoplay') !== 'false'
  );

  // --- Refs kept in sync with state for use inside event callbacks ---
  const currentSongRef = useRef(null);
  const queueRef = useRef([]);
  const queueIndexRef = useRef(0);
  const shuffleRef = useRef(false);
  const repeatModeRef = useRef('off');
  const autoplayRef = useRef(autoplay);
  const lastTimelineUpdateRef = useRef(0);
  const playRequestVersionRef = useRef(0);
  const { radio, session: radioRef, selectRadio, refill } = useMoodRadio({
    queue, queueIndex, queueRef, setQueue, isPlaying, shuffle, repeatMode,
  });

  // The last track can finish (or be skipped) before prefetch completes.
  const ensureNext = useCallback(async () => {
    const session = radioRef.current;
    if (!session.enabled || shuffleRef.current || repeatModeRef.current !== 'off'
        || queueIndexRef.current < queueRef.current.length - 1) return true;
    const version = playRequestVersionRef.current;
    await refill();
    return session === radioRef.current && version === playRequestVersionRef.current;
  }, [radioRef, refill]);

  useEffect(() => { autoplayRef.current = autoplay; localStorage.setItem('musicflow_autoplay', String(autoplay)); }, [autoplay]);
  useEffect(() => { currentSongRef.current = currentSong; }, [currentSong]);
  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { queueIndexRef.current = queueIndex; }, [queueIndex]);
  useEffect(() => { shuffleRef.current = shuffle; }, [shuffle]);
  useEffect(() => { repeatModeRef.current = repeatMode; }, [repeatMode]);

  const toggleAutoplay = useCallback(() => setAutoplay((prev) => !prev), []);

  const toggleKaraokeMode = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return false;

    try {
      if (!karaokeEngineRef.current) {
        karaokeEngineRef.current = new KaraokeAudioEngine(audio);
        await karaokeEngineRef.current.init();
      }

      const next = !isKaraokeMode;
      await karaokeEngineRef.current.setKaraokeMode(next);
      setIsKaraokeMode(next);

      showToast({
        severity: next ? 'info' : 'success',
        title: next ? 'Chế độ Karaoke: BẬT 🎤' : 'Chế độ Karaoke: TẮT',
        message: next
          ? 'Đã triệt tiêu giọng ca sĩ, bảo toàn tiếng Bass để bạn thỏa sức hát!'
          : 'Đã khôi phục bản phối gốc của ca sĩ.',
      });

      return next;
    } catch (err) {
      console.error('[ClientPlayerProvider] Karaoke toggle error:', err);
      showToast({
        severity: 'warning',
        title: 'Không thể kích hoạt Karaoke',
        message: 'Trình duyệt chưa hỗ trợ xử lý Web Audio DSP cho bài hát này.',
      });
      return false;
    }
  }, [isKaraokeMode, showToast]);

  // Đồng bộ tiêu đề tab trình duyệt (document.title) và Web Media Session khi phát bài hát
  useEffect(() => {
    if (currentSong?.title) {
      const artist = currentSong.artistText || 'MusicFlow';
      document.title = `${currentSong.title} - ${artist} | MusicFlow`;

      if ('mediaSession' in navigator && window.MediaMetadata) {
        try {
          navigator.mediaSession.metadata = new window.MediaMetadata({
            title: currentSong.title,
            artist: artist,
            album: 'MusicFlow',
            artwork: currentSong.imageUrl
              ? [
                  { src: currentSong.imageUrl, sizes: '96x96', type: 'image/jpeg' },
                  { src: currentSong.imageUrl, sizes: '128x128', type: 'image/jpeg' },
                  { src: currentSong.imageUrl, sizes: '256x256', type: 'image/jpeg' },
                  { src: currentSong.imageUrl, sizes: '512x512', type: 'image/jpeg' },
                ]
              : [],
          });
          navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
        } catch {
          // Bỏ qua nếu không hỗ trợ
        }
      }
    } else {
      document.title = 'MusicFlow – Nghe nhạc trực tuyến';
    }
  }, [currentSong, isPlaying]);

  const [audioQuality, setAudioQualityState] = useState(
    () => localStorage.getItem('musicflow_audio_quality') || 'std'
  );
  const [actualAudioQuality, setActualAudioQuality] = useState('std');
  const [isPremium, setIsPremium] = useState(false);
  const [userTier, setUserTier] = useState('basic');
  const [isQualityLoading, setIsQualityLoading] = useState(false);
  const isLoggedIn = Boolean(localStorage.getItem('role'));

  useEffect(() => {
    if (!isLoggedIn) {
      setIsPremium(false);
      setUserTier('basic');
      return;
    }
    clientUserApi.getMe()
      .then((res) => {
        const userObj = res.data?.user;
        const premium = Boolean(
          userObj?.isPremium &&
          userObj?.premiumExpiry &&
          new Date(userObj.premiumExpiry) > new Date()
        );
        setIsPremium(premium);
        if (!premium) {
          setUserTier('basic');
        } else {
          const planName = userObj?.premiumPlan?.name || '';
          if (planName === 'Gói PLUS') {
            setUserTier('plus');
          } else {
            setUserTier('premium');
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load user premium status:", err);
      });
  }, [isLoggedIn]);

  // --- Ad State & Zing MP3 Interruption System ---
  const [adState, setAdState] = useState({
    isAdPlaying: false,
    currentAd: null,
    remainingSeconds: 0,
    canSkip: false,
  });
  const adAudioRef = useRef(null);
  const completedSongsCountRef = useRef(0);
  const adCountdownTimerRef = useRef(null);
  const nextPendingSongRef = useRef(null);
  const userTierRef = useRef(userTier);
  useEffect(() => { userTierRef.current = userTier; }, [userTier]);
  const isPremiumRef = useRef(isPremium);
  useEffect(() => { isPremiumRef.current = isPremium; }, [isPremium]);

  // --- Kho nhạc Premium 45s Preview State ---
  const [openPremiumRequiredModal, setOpenPremiumRequiredModal] = useState(false);
  const isPremiumPreview = Boolean(currentSong?.isPremium) && !(isPremium && userTier === 'premium');

  const handleSkipAd = useCallback(() => {
    if (adCountdownTimerRef.current) {
      clearInterval(adCountdownTimerRef.current);
      adCountdownTimerRef.current = null;
    }
    if (adAudioRef.current) {
      try {
        adAudioRef.current.pause();
        adAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setAdState({
      isAdPlaying: false,
      currentAd: null,
      remainingSeconds: 0,
      canSkip: false,
    });

    const pending = nextPendingSongRef.current;
    if (pending) {
      nextPendingSongRef.current = null;
      if (typeof pending.play === 'function') {
        pending.play();
      }
    }
  }, []);

  const triggerAdInterruption = useCallback((ad, onFinishedPlay) => {
    const duration = ad.duration > 0 ? ad.duration : 12;
    nextPendingSongRef.current = { play: onFinishedPlay };

    setAdState({
      isAdPlaying: true,
      currentAd: ad,
      remainingSeconds: duration,
      canSkip: false,
    });

    // Ghi nhận impression lên server
    if (ad._id || ad.id) {
      clientAdsApi.recordImpression(ad._id || ad.id).catch(() => {});
    }

    // Tạm dừng audio chính
    if (audioRef.current) {
      audioRef.current.pause();
    }

    // Bắt đầu phát Ad audio
    if (adAudioRef.current && ad.audioUrl) {
      adAudioRef.current.src = ad.audioUrl;
      adAudioRef.current.currentTime = 0;
      adAudioRef.current.play().catch(() => {});
    }

    let elapsed = 0;
    if (adCountdownTimerRef.current) clearInterval(adCountdownTimerRef.current);

    adCountdownTimerRef.current = setInterval(() => {
      elapsed += 1;
      const remaining = Math.max(0, duration - elapsed);
      // Cho phép bỏ qua sau 5 giây hoặc khi đếm ngược về 0
      const canSkipNow = elapsed >= 5 || remaining <= 0;

      setAdState((prev) => ({
        ...prev,
        remainingSeconds: remaining,
        canSkip: canSkipNow,
      }));

      if (elapsed >= duration) {
        clearInterval(adCountdownTimerRef.current);
        adCountdownTimerRef.current = null;
        handleSkipAd();
      }
    }, 1000);
  }, [handleSkipAd]);

  const canPlayHQ = userTier === 'plus' || userTier === 'premium';

  const audioQualityRef = useRef(audioQuality);
  useEffect(() => {
    audioQualityRef.current = audioQuality;
  }, [audioQuality]);

  const fetchStreamUrl = useCallback(async (songId, quality) => {
    if (quality === 'hq') {
      try {
        const response = await clientSongsApi.getPlaybackTicket(songId, 'hq');
        if (response.data && response.data.ticket) {
          return {
            url: `${resolveSongStreamUrl(songId)}?ticket=${response.data.ticket}`,
            resolvedQuality: 'hq'
          };
        }
      } catch (err) {
        const errCode = err.response?.data?.code;
        if (errCode === 'PREMIUM_REQUIRED' || errCode === 'PLUS_OR_PREMIUM_REQUIRED' || errCode === 'HQ_NOT_AVAILABLE') {
          console.warn(`HQ quality not available (${errCode}). Falling back to Standard.`);
          try {
            const stdResponse = await clientSongsApi.getPlaybackTicket(songId, 'std');
            if (stdResponse.data && stdResponse.data.ticket) {
              return {
                url: `${resolveSongStreamUrl(songId)}?ticket=${stdResponse.data.ticket}`,
                resolvedQuality: 'std',
                fallbackCode: errCode
              };
            }
          } catch (stdErr) {
            console.error("Standard playback ticket fallback failed:", stdErr);
          }
          if (errCode === 'HQ_NOT_AVAILABLE') {
            const hqNotAvailErr = new Error("HQ_NOT_AVAILABLE");
            hqNotAvailErr.code = "HQ_NOT_AVAILABLE";
            throw hqNotAvailErr;
          }
        }
      }
    }

    try {
      const response = await clientSongsApi.getPlaybackTicket(songId, 'std');
      if (response.data && response.data.ticket) {
        return {
          url: `${resolveSongStreamUrl(songId)}?ticket=${response.data.ticket}`,
          resolvedQuality: 'std'
        };
      }
    } catch (err) {
      console.error("Failed to fetch standard playback ticket:", err);
    }

    return {
      url: resolveSongStreamUrl(songId),
      resolvedQuality: 'std'
    };
  }, []);

  const setAudioQuality = useCallback(async (quality) => {
    if (quality === audioQuality) return;
    localStorage.setItem('musicflow_audio_quality', quality);
    setAudioQualityState(quality);
    
    const activeSong = currentSongRef.current;
    const audio = audioRef.current;
    if (audio && activeSong?._id) {
      const wasPlaying = !audio.paused;
      const currentTimeVal = audio.currentTime;
      const currentVersion = ++playRequestVersionRef.current;
      
      setIsQualityLoading(true);
      try {
        const result = await fetchStreamUrl(activeSong._id, quality);
        if (currentVersion !== playRequestVersionRef.current) {
          setIsQualityLoading(false);
          return;
        }
        
        if (result.fallbackCode) {
          console.log(`Fallback occurred during switch: ${result.fallbackCode}. No reload needed.`);
          setActualAudioQuality('std');
          setIsQualityLoading(false);
          return;
        }
        
        if (audio.src !== result.url) {
          audio.src = result.url;
          setActualAudioQuality(result.resolvedQuality);
          
          const onLoadedMetadata = () => {
            audio.currentTime = currentTimeVal;
            if (wasPlaying) {
              audio.play().catch(() => {});
            }
            setIsQualityLoading(false);
            showToast({
              severity: 'success',
              title: 'Thành công',
              message: quality === 'hq' ? 'Đã chuyển sang HQ 320kbps.' : 'Đã chuyển sang Standard 128kbps.',
            });
          };
          audio.addEventListener('loadedmetadata', onLoadedMetadata, { once: true });
        } else {
          setIsQualityLoading(false);
        }
      } catch (err) {
        console.error("Failed to change audio quality mid-song:", err);
        setIsQualityLoading(false);
      }
    }
  }, [audioQuality, fetchStreamUrl, showToast]);

  // --- Custom hooks ---
  const {
    resetPlayTracking,
    finishListeningSegment,
    startListeningSegment,
    maybeTrackQualifiedPlay,
    finishSessionAndReportFeedback,
  } = useTracking(audioRef, currentSongRef);


  const { lyricsData, loadLyrics, activeLyricIndex, activeWordIndex, lyricsLoading } = useLyrics(audioRef, currentTime);

  const {
    isPrefetchingAutoplayRef,
    prefetchedSongIdRef,
    prefetchAutoplaySongs,
    handleAutoplayEnd,
  } = useAutoplay({
    currentSongRef,
    queueRef,
    queueIndexRef,
    normalizeSong,
    resetPlayTracking,
    loadLyrics,
    saveRecentPlayedSong,
    setQueue,
    setQueueIndex,
    setCurrentSong,
    setCurrentTime,
    setIsPlaying,
  });

  // ---------------------------------------------------------------------------
  // Audio engine — create the HTMLAudioElement and wire all events
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.crossOrigin = 'anonymous';
    audioRef.current = audio;

    // Intercept play calls to dynamically fetch and attach the ticket if not present
    const originalPlay = audio.play;
    audio.play = async function (...args) {
      const streamPrefix = `${API_BASE_URL}/songs/`;
      if (audio.src && audio.src.includes(streamPrefix) && !audio.src.includes('ticket=')) {
        const match = audio.src.match(/\/songs\/([a-f\d]{24})\/stream/i);
        if (match && match[1]) {
          const songId = match[1];
          const currentVersion = ++playRequestVersionRef.current;
          try {
            const result = await fetchStreamUrl(songId, audioQualityRef.current);
            if (currentVersion === playRequestVersionRef.current) {
              audio.src = result.url;
              setActualAudioQuality(result.resolvedQuality);
            }
          } catch (err) {
            console.error('Error attaching playback ticket during intercept:', err);
            if (currentVersion === playRequestVersionRef.current) {
              const separator = audio.src.includes('?') ? '&' : '?';
              audio.src = `${audio.src}${separator}ticket=error`;
            }
          }
        }
      }
      return originalPlay.apply(this, args);
    };

    const handleTimeUpdate = () => {
      const now = performance.now();
      if (now - lastTimelineUpdateRef.current < 400 && !audio.ended) return;
      lastTimelineUpdateRef.current = now;
      setCurrentTime(audio.currentTime || 0);

      // GIỚI HẠN 45s CHO KHO NHẠC PREMIUM NẾU CHƯA CÓ GÓI PREMIUM VIP
      const activeSong = currentSongRef.current;
      const isSongPremium = Boolean(activeSong?.isPremium);
      const isFullPremium = isPremiumRef.current && userTierRef.current === 'premium';
      if (isSongPremium && !isFullPremium && audio.currentTime >= 45) {
        audio.pause();
        audio.currentTime = 45;
        setCurrentTime(45);
        setIsPlaying(false);
        setOpenPremiumRequiredModal(true);
        return;
      }

      // PREFETCH AUTOPLAY TRIGGER at 80% progress on last queue item
      const rawDuration = audio.duration;
      const durationVal = (rawDuration && Number.isFinite(rawDuration) && rawDuration > 0)
        ? rawDuration
        : (activeSong?.duration || 0);
      if (
        !radioRef.current.enabled && autoplayRef.current &&
        activeSong?._id &&
        durationVal > 0 &&
        audio.currentTime / durationVal >= 0.8 &&
        prefetchedSongIdRef.current !== activeSong._id &&
        !isPrefetchingAutoplayRef.current &&
        queueIndexRef.current === queueRef.current.length - 1
      ) {
        prefetchAutoplaySongs(activeSong._id);
      }
    };

    const handleLoadedMetadata = () => {
      const dur = audio.duration;
      if (dur && Number.isFinite(dur) && dur > 0) {
        setDuration(dur);
      } else {
        setDuration(0);
      }
    };
    const handlePlaying = () => {
      setIsPlaying(true);
      startListeningSegment();
      karaokeEngineRef.current?.resumeIfNeeded();
    };
    const handlePause = () => { finishListeningSegment(); maybeTrackQualifiedPlay(); setIsPlaying(false); };
    const handleWaiting = () => { finishListeningSegment(); maybeTrackQualifiedPlay(); };

    const handleEnded = async () => {
      finishListeningSegment();
      maybeTrackQualifiedPlay();
      finishSessionAndReportFeedback('ended');
      if (radioRef.current.enabled && !(await ensureNext())) return;

      const activeQueue = queueRef.current;
      const activeIndex = queueIndexRef.current;
      const activeRepeatMode = repeatModeRef.current;

      if (activeRepeatMode === 'one') {
        resetPlayTracking(currentSongRef.current?._id || null);
        audio.currentTime = 0;
        audio.play().catch(() => setIsPlaying(false));
        return;
      }


      let nextIndex = null;
      if (shuffleRef.current && activeQueue.length > 1) {
        do { nextIndex = Math.floor(Math.random() * activeQueue.length); }
        while (nextIndex === activeIndex);
      } else if (activeIndex < activeQueue.length - 1) {
        nextIndex = activeIndex + 1;
      } else if (activeRepeatMode === 'all' && activeQueue.length > 0) {
        nextIndex = 0;
      }

      if (nextIndex === null) {
        if (!radioRef.current.enabled && autoplayRef.current && currentSongRef.current?._id) {
          if (radioRef.current.id) selectRadio(null);
          handleAutoplayEnd(audio);
          return;
        }
        setIsPlaying(false);
        return;
      }

      const nextSong = normalizeSong(activeQueue[nextIndex]);
      if (!nextSong?._id) { setIsPlaying(false); return; }

      const playNextSongNormal = async () => {
        const currentVersion = ++playRequestVersionRef.current;

        queueIndexRef.current = nextIndex;
        currentSongRef.current = nextSong;
        resetPlayTracking(nextSong._id);
        
        try {
          const streamResult = await fetchStreamUrl(nextSong._id, audioQualityRef.current);
          if (currentVersion !== playRequestVersionRef.current) return;
          audio.src = streamResult.url;
          setActualAudioQuality(streamResult.resolvedQuality);
        } catch (err) {
          console.error("Ended handler failed to resolve ticket:", err);
          if (currentVersion !== playRequestVersionRef.current) return;
          audio.src = nextSong.streamUrl;
          setActualAudioQuality('std');
        }

        setQueueIndex(nextIndex);
        setCurrentSong(nextSong);
        setCurrentTime(0);
        loadLyrics(nextSong._id);
        saveRecentPlayedSong(activeQueue[nextIndex]);
        audio.play().catch(() => setIsPlaying(false));
      };

      // --- ZING MP3 AD INTERRUPTION CHECK ---
      // Chỉ kiểm tra Ad khi người dùng nghe hết bài hát (handleEnded)
      const currentUserTier = userTierRef.current || 'basic';
      const isPaidTier = currentUserTier === 'plus' || currentUserTier === 'premium';
      completedSongsCountRef.current += 1;

      if (!isPaidTier) {
        try {
          const adCheck = await clientAdsApi.checkNextAd(completedSongsCountRef.current);
          if (adCheck.data?.success && adCheck.data?.hasAd && adCheck.data?.ad) {
            completedSongsCountRef.current = 0;
            triggerAdInterruption(adCheck.data.ad, playNextSongNormal);
            return;
          }
        } catch (adErr) {
          console.warn('[ClientPlayerProvider] Ad check fallback:', adErr);
        }
      }

      await playNextSongNormal();
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('ended', handleEnded);
    const trackingTimer = window.setInterval(maybeTrackQualifiedPlay, 500);

    return () => {
      audio.pause();
      window.clearInterval(trackingTimer);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('ended', handleEnded);
      karaokeEngineRef.current?.destroy();
    };
  }, [
    finishListeningSegment,
    startListeningSegment,
    loadLyrics,
    maybeTrackQualifiedPlay,
    resetPlayTracking,
    handleAutoplayEnd,
    prefetchAutoplaySongs,
    isPrefetchingAutoplayRef,
    prefetchedSongIdRef,
    fetchStreamUrl,
    finishSessionAndReportFeedback,
    triggerAdInterruption, ensureNext, radioRef, selectRadio,
  ]);

  // ---------------------------------------------------------------------------
  // Playback actions
  // ---------------------------------------------------------------------------

  const playSongAtIndex = useCallback(async (nextIndex) => {
    const activeQueue = queueRef.current;
    const audio = audioRef.current;
    if (!audio || nextIndex < 0 || nextIndex >= activeQueue.length) return false;

    const nextSong = normalizeSong(activeQueue[nextIndex]);
    if (!nextSong?._id) return false;

    const currentVersion = ++playRequestVersionRef.current;

    finishSessionAndReportFeedback('change', radioRef.current.id);
    queueIndexRef.current = nextIndex;
    currentSongRef.current = nextSong;
    resetPlayTracking(nextSong._id);
    
    // Resolve ticketed URL
    const streamResult = await fetchStreamUrl(nextSong._id, audioQualityRef.current);
    if (currentVersion !== playRequestVersionRef.current) return false;
    audio.src = streamResult.url;
    setActualAudioQuality(streamResult.resolvedQuality);
    
    setQueueIndex(nextIndex);
    setCurrentSong(nextSong);
    setCurrentTime(0);
    loadLyrics(nextSong._id);
    saveRecentPlayedSong(activeQueue[nextIndex]);

    try {
      await audio.play();
      return true;
    } catch {
      setIsPlaying(false);
      return false;
    }
  }, [finishSessionAndReportFeedback, radioRef, loadLyrics, resetPlayTracking, fetchStreamUrl]);

  const playSong = useCallback(async (song, options = {}) => {
    const audio = audioRef.current;
    if (!audio || !song?._id) return;

    const nextSong = normalizeSong(song);
    const nextQueue = Array.isArray(options.queue) && options.queue.length > 0
      ? options.queue
      : [song];
    const nextIndex = Math.max(0, nextQueue.findIndex((item) => item?._id === song._id));
    const isSameSong = currentSongRef.current?._id === nextSong._id;

    const currentVersion = ++playRequestVersionRef.current;

    if (!isSameSong) finishSessionAndReportFeedback('change', radioRef.current.id);
    if (nextQueue !== queueRef.current || options.moodId) {
      selectRadio(options.moodId, options.continuous);
    }
    setQueue(nextQueue);
    setQueueIndex(nextIndex);
    queueRef.current = nextQueue;
    queueIndexRef.current = nextIndex;

    if (!isSameSong) {
      resetPlayTracking(nextSong._id);
      
      // Resolve ticketed URL
      const streamResult = await fetchStreamUrl(nextSong._id, audioQualityRef.current);
      if (currentVersion !== playRequestVersionRef.current) return;
      audio.src = streamResult.url;
      setActualAudioQuality(streamResult.resolvedQuality);
      
      setCurrentSong(nextSong);
      currentSongRef.current = nextSong;
      setCurrentTime(0);
      loadLyrics(nextSong._id);
    } else if (audio.ended || audio.currentTime < 1) {
      resetPlayTracking(nextSong._id);
    }

    saveRecentPlayedSong(song);

    try {
      await audio.play();
    } catch {
      setIsPlaying(false);
    }
  }, [finishSessionAndReportFeedback, radioRef, selectRadio, loadLyrics, resetPlayTracking, fetchStreamUrl]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    if (!audio.src || audio.src === window.location.href) {
      playSong(currentSong, { queue: queueRef.current });
      return;
    }
    const isSongPremium = Boolean(currentSongRef.current?.isPremium);
    const isFullPremium = isPremium && userTier === 'premium';
    if (isSongPremium && !isFullPremium && audio.currentTime >= 45) {
      setOpenPremiumRequiredModal(true);
      return;
    }
    if (audio.paused) {
      try { await audio.play(); } catch { setIsPlaying(false); }
    } else {
      audio.pause();
    }
  }, [currentSong, playSong, isPremium, userTier]);

  const pauseSong = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
  }, []);

  const resumeSong = useCallback(async () => {
    const audio = audioRef.current;
    if (audio && audio.paused && currentSongRef.current) {
      const isSongPremium = Boolean(currentSongRef.current?.isPremium);
      const isFullPremium = isPremium && userTier === 'premium';
      if (isSongPremium && !isFullPremium && audio.currentTime >= 45) {
        setOpenPremiumRequiredModal(true);
        return;
      }
      try {
        await audio.play();
      } catch {
        setIsPlaying(false);
      }
    }
  }, [isPremium, userTier]);

  const duckAudio = useCallback((shouldDuck) => {
    const audio = audioRef.current;
    if (audio) {
      audio.volume = shouldDuck ? 0.25 : 1.0;
    }
  }, []);

  const seekTo = useCallback((nextTime) => {
    const audio = audioRef.current;
    if (!audio) return;
    const activeSong = currentSongRef.current;
    const isSongPremium = Boolean(activeSong?.isPremium);
    const isFullPremium = isPremium && userTier === 'premium';
    const target = Number(nextTime) || 0;

    if (isSongPremium && !isFullPremium && target > 45) {
      audio.currentTime = 45;
      setCurrentTime(45);
      audio.pause();
      setIsPlaying(false);
      setOpenPremiumRequiredModal(true);
      return;
    }

    audio.currentTime = target;
    setCurrentTime(audio.currentTime || 0);
  }, [isPremium, userTier]);

  const playPrevious = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return false;

    if (audio.currentTime > 3) { seekTo(0); return true; }

    const activeQueue = queueRef.current;
    const activeIndex = queueIndexRef.current;
    let previousIndex = null;

    if (shuffleRef.current && activeQueue.length > 1) {
      do { previousIndex = Math.floor(Math.random() * activeQueue.length); }
      while (previousIndex === activeIndex);
    } else if (activeIndex > 0) {
      previousIndex = activeIndex - 1;
    } else if (repeatModeRef.current === 'all' && activeQueue.length > 0) {
      previousIndex = activeQueue.length - 1;
    }

    return previousIndex === null ? false : playSongAtIndex(previousIndex);
  }, [playSongAtIndex, seekTo]);

  const playNext = useCallback(async () => {
    if (radioRef.current.enabled && !(await ensureNext())) return false;
    const activeQueue = queueRef.current;
    const activeIndex = queueIndexRef.current;
    let nextIndex = null;

    if (shuffleRef.current && activeQueue.length > 1) {
      do { nextIndex = Math.floor(Math.random() * activeQueue.length); }
      while (nextIndex === activeIndex);
    } else if (activeIndex < activeQueue.length - 1) {
      nextIndex = activeIndex + 1;
    } else if (repeatModeRef.current === 'all' && activeQueue.length > 0) {
      nextIndex = 0;
    }

    if (nextIndex === null) {
      if (!radioRef.current.enabled && autoplayRef.current && currentSongRef.current?._id) {
        if (radioRef.current.id) selectRadio(null);
        await handleAutoplayEnd(audioRef.current);
        return true;
      }
      return false;
    }

    return playSongAtIndex(nextIndex);
  }, [playSongAtIndex, handleAutoplayEnd, ensureNext, radioRef, selectRadio]);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => { const next = !prev; shuffleRef.current = next; return next; });
  }, []);

  const cycleRepeatMode = useCallback(() => {
    let nextMode = 'all';
    if (repeatModeRef.current === 'all') nextMode = 'one';
    if (repeatModeRef.current === 'one') nextMode = 'off';
    repeatModeRef.current = nextMode;
    setRepeatMode(nextMode);
    return nextMode;
  }, []);

  // ---------------------------------------------------------------------------
  // Assistant integration
  // ---------------------------------------------------------------------------

  let assistant = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    assistant = useAssistant();
  } catch {
    // Outside assistant provider boundary — safe to ignore.
  }

  useEffect(() => {
    if (!assistant) return;
    assistant.registerCapability('PLAY_SONG', (payload) => {
      if (payload?.song) playSong(payload.song, { queue: payload.songs || [payload.song] });
    });
    assistant.registerCapability('LOAD_PLAYLIST', (payload) => {
      if (payload?.songs?.length > 0) playSong(payload.songs[0], { queue: payload.songs, moodId: payload.playlistId });
    });
    assistant.registerCapability('TOGGLE_PLAY', () => {
      togglePlay();
    });
    assistant.registerCapability('PLAYER_CONTROL', (payload) => {
      if (!currentSongRef.current) return;
      switch (payload?.command) {
        case 'pause': return pauseSong();
        case 'resume': return resumeSong();
        case 'next': return playNext();
        case 'previous': return playPrevious();
      }
    });
    return () => {
      assistant.unregisterCapability('PLAY_SONG');
      assistant.unregisterCapability('LOAD_PLAYLIST');
      assistant.unregisterCapability('TOGGLE_PLAY');
      assistant.unregisterCapability('PLAYER_CONTROL');
    };
  }, [assistant, playSong, togglePlay, pauseSong, resumeSong, playNext, playPrevious]);

  useEffect(() => {
    if (assistant) {
      assistant.setCurrentSong(currentSong);
      assistant.setIsPlaying(isPlaying);
    }
  }, [assistant, currentSong, isPlaying]);

  // ---------------------------------------------------------------------------
  // Context values
  // ---------------------------------------------------------------------------

  const stateValue = useMemo(() => ({
    radio, selectRadio,
    currentSong,
    queue,
    queueIndex,
    shuffle,
    repeatMode,
    isPlaying,
    currentTime,
    duration,
    hasSong: Boolean(currentSong),
    lyricsLines: lyricsData.lines,
    hasSyncedLyrics: lyricsData.isSynced,
    lyricsLoading,
    activeLyricIndex,
    activeWordIndex,
    plainLyricsText: lyricsData.plainText,
    autoplay,
    audioQuality,
    actualAudioQuality,
    isPremium,
    userTier,
    canPlayHQ,
    isQualityLoading,
    adState,
    isAdPlaying: Boolean(adState.isAdPlaying),
    currentAd: adState.currentAd,
    adRemaining: adState.remainingSeconds,
    adCanSkip: adState.canSkip,
    openPremiumRequiredModal,
    isPremiumPreview,
    isKaraokeMode,
  }), [
    radio, selectRadio, currentSong, queue, queueIndex, shuffle, repeatMode,
    isPlaying, currentTime, duration,
    lyricsData.lines, lyricsData.isSynced, lyricsData.plainText,
    lyricsLoading, activeLyricIndex, activeWordIndex, autoplay,
    audioQuality, actualAudioQuality, isPremium, userTier, canPlayHQ, isQualityLoading,
    adState, openPremiumRequiredModal, isPremiumPreview, isKaraokeMode,
  ]);

  const actionsValue = useMemo(() => ({
    audioRef,
    playSong,
    playPrevious,
    playNext,
    handlePrevious: playPrevious,
    handleNext: playNext,
    previousSong: playPrevious,
    nextSong: playNext,
    toggleShuffle,
    cycleRepeatMode,
    togglePlay,
    togglePlayPause: togglePlay,
    seekTo,
    toggleAutoplay,
    toggleKaraokeMode,
    setAudioQuality,
    skipAd: handleSkipAd,
    pauseSong,
    resumeSong,
    duckAudio,
    setOpenPremiumRequiredModal,
    openPremiumModal: () => setOpenPremiumRequiredModal(true),
    closePremiumModal: () => setOpenPremiumRequiredModal(false),
  }), [playSong, playPrevious, playNext, toggleShuffle, cycleRepeatMode, togglePlay, seekTo, toggleAutoplay, toggleKaraokeMode, setAudioQuality, handleSkipAd, pauseSong, resumeSong, duckAudio]);

  const metaValue = useMemo(() => ({ hasSong: Boolean(currentSong) }), [currentSong]);

  return (
    <ClientPlayerMetaContext.Provider value={metaValue}>
      <ClientPlayerActionsContext.Provider value={actionsValue}>
        <ClientPlayerStateContext.Provider value={stateValue}>
          {children}
          <audio
            ref={adAudioRef}
            style={{ display: 'none' }}
            onEnded={handleSkipAd}
            onError={() => {
              console.warn('[ClientPlayerProvider] Ad audio load error, continuing music');
              handleSkipAd();
            }}
          />
        </ClientPlayerStateContext.Provider>
      </ClientPlayerActionsContext.Provider>
    </ClientPlayerMetaContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Public hooks — unchanged interface
// ---------------------------------------------------------------------------

const DEFAULT_FALLBACK_ACTIONS = {
  playSong: () => {},
  playQueue: () => {},
  togglePlayPause: () => {},
  nextSong: () => {},
  previousSong: () => {},
  seekTo: () => {},
  setVolume: () => {},
  toggleMute: () => {},
  setRepeatMode: () => {},
  toggleShuffle: () => {},
  addToQueue: () => {},
  removeFromQueue: () => {},
  clearQueue: () => {},
  reorderQueue: () => {},
  toggleKaraokeMode: () => {},
  duckAudio: () => {},
};

export function useClientPlayer() {
  const state = useContext(ClientPlayerStateContext) || {};
  const actions = useContext(ClientPlayerActionsContext) || DEFAULT_FALLBACK_ACTIONS;
  const meta = useContext(ClientPlayerMetaContext) || {};
  return { ...state, ...actions, ...meta };
}

export function useClientPlayerActions() {
  const context = useContext(ClientPlayerActionsContext);
  return context || DEFAULT_FALLBACK_ACTIONS;
}

export function useClientPlayerMeta() {
  const context = useContext(ClientPlayerMetaContext);
  return context || {};
}


