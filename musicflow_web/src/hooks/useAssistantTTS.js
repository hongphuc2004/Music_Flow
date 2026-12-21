import { useState, useRef, useEffect, useCallback } from 'react';
import { clientAssistantApi } from '../services/api';
import { useClientPlayerActions } from '../components/Layout/client/ClientPlayerProvider';

/**
 * useAssistantTTS — Hook phát giọng đọc Google Vietnamese TTS streaming từ backend.
 * 
 * Tính năng chính:
 * 1. Stream âm thanh tiếng Việt tự nhiên 100% từ POST /api/ai/tts mà không phụ thuộc vào hệ điều hành.
 * 2. Hạ nhạc nền thông minh (Audio Ducking): Giảm nhạc nền xuống 25% khi AI cất tiếng nói, và phục hồi lại 100% khi AI nói xong.
 * 3. Chế độ Tự động đọc (Auto-TTS): Bật/tắt giọng nói tự động, lưu vào localStorage.
 * 4. Quản lý trạng thái nói: Theo dõi `isSpeaking` và `speakingMessageId` để tạo hiệu ứng âm thanh phát sáng / sóng nhạc.
 */
export default function useAssistantTTS() {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [autoTTS, setAutoTTS] = useState(() => {
    try {
      const saved = localStorage.getItem('musicflow_assistant_auto_tts_enabled');
      if (saved !== null) return saved === 'true';
      return true; // Mặc định BẬT: gửi yêu cầu xong AI tự động nói lại bằng voice
    } catch {
      return true;
    }
  });

  const { duckAudio } = useClientPlayerActions();
  const audioRef = useRef(null);
  const request = useRef(null);
  const objectUrl = useRef(null);
  const release = useCallback(() => {
    request.current?.abort();
    request.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioRef.current = audio;

    const handleEnded = () => {
      release();
      setIsSpeaking(false);
      setSpeakingMessageId(null);
      duckAudio?.(false);
    };

    const handleError = handleEnded;

    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      release();
      audio.pause();
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      duckAudio?.(false);
    };
  }, [duckAudio, release]);

  const stop = useCallback(() => {
    release();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsSpeaking(false);
    setSpeakingMessageId(null);
    duckAudio?.(false);
  }, [duckAudio, release]);

  const toggleAutoTTS = useCallback(() => {
    setAutoTTS((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('musicflow_assistant_auto_tts_enabled', String(next));
        localStorage.setItem('musicflow_assistant_auto_tts', String(next));
      } catch {
        // ignore
      }
      if (!next) {
        stop();
      }
      return next;
    });
  }, [stop]);

  const speak = useCallback(async (text, messageId = null) => {
    if (!text || typeof text !== 'string') return;

    // Lọc bỏ markdown, URLs, link ảnh, code block và emoji trước khi gửi lên TTS
    let clean = text
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`]*`/g, '')
      .replace(/[*_~#]/g, '')
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}]/gu, '')
      .trim();

    if (!clean) return;

    // Giới hạn độ dài tối ưu cho 1 lượt nói (cắt câu nếu quá dài để giọng đọc mượt mà)
    if (clean.length > 500) {
      const sentences = clean.split(/(?<=[.!?\n])\s+/);
      let truncated = '';
      for (const s of sentences) {
        if ((truncated + ' ' + s).trim().length <= 500) {
          truncated = (truncated + ' ' + s).trim();
        } else {
          break;
        }
      }
      clean = truncated || clean.slice(0, 500);
    }

    stop();
    const controller = new AbortController();
    request.current = controller;
    try {
      const { data } = await clientAssistantApi.speech(clean, controller.signal);
      if (controller.signal.aborted) return;
      objectUrl.current = URL.createObjectURL(data);
      const audio = audioRef.current;
      audio.src = objectUrl.current;
      duckAudio?.(true);
      await audio.play();
      if (controller.signal.aborted) return;
      setIsSpeaking(true);
      setSpeakingMessageId(messageId);
    } catch {
      if (!controller.signal.aborted) stop();
    }
  }, [duckAudio, stop]);

  return {
    speak,
    stop,
    isSpeaking,
    speakingMessageId,
    autoTTS,
    toggleAutoTTS,
  };
}

