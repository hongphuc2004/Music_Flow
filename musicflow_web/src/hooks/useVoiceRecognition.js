import { useState, useRef, useCallback, useEffect } from 'react';

/**
 * Normalizes and cleans voice transcript for music search / AI input.
 * Strips common conversational Vietnamese voice command prefixes
 * (e.g., "tìm bài hát", "mở nhạc", "bật bài") and trailing punctuation.
 */
export function cleanVoiceQuery(rawText = '') {
  if (!rawText || typeof rawText !== 'string') return '';
  let text = rawText.trim();

  // 1. Remove trailing punctuations (. , ? ! : ;)
  text = text.replace(/[.,?!:;]+$/g, '').trim();

  // 2. Remove common Vietnamese voice assistant prefixes
  // e.g. "tìm kiếm bài hát", "tìm bài hát", "tìm bài", "tìm nhạc", "mở bài hát", "mở nhạc", "bật bài hát", "bật nhạc", "phát bài hát", "nghe bài hát", "cho tôi nghe bài"
  const prefixRegex = /^(tìm\s+(kiếm\s+)?(bài\s+hát|bài|nhạc)?|mở\s+(bài\s+hát|bài|nhạc)?|bật\s+(bài\s+hát|bài|nhạc)?|phát\s+(bài\s+hát|bài|nhạc)?|nghe\s+(bài\s+hát|bài|nhạc)?|cho\s+(tôi|mình)\s+nghe(\s+bài)?)\s+/i;
  text = text.replace(prefixRegex, '').trim();

  // 3. Remove leading/trailing quotation marks
  text = text.replace(/^["'“”‘’]|["'“”‘’]$/g, '').trim();

  return text;
}

const noSpeechMessage = 'Chưa nghe rõ giọng nói. Hãy thử lại hoặc dùng micro trên bàn phím.';

export default function useVoiceRecognition() {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState(null);

  const recognitionRef = useRef(null);
  const silenceTimerRef = useRef(null);
  const stoppedByUserRef = useRef(false);
  const isSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    if (recognitionRef.current) {
      try {
        stoppedByUserRef.current = true;
        recognitionRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
  }, [clearSilenceTimer]);

  const startListening = useCallback(
    async ({
      lang = 'vi-VN',
      continuous = true,
      interimResults = true,
      silenceTimeoutMs = 1400, // Auto-stop after 1.4s of silence post-speech
      onResult = () => {},
      onEnd = () => {},
      onError = () => {},
      onSpeechStart = () => {},
    } = {}) => {
      if (!isSupported) {
        const errMsg = 'Trình duyệt chưa hỗ trợ nhận diện giọng nói Web Speech API.';
        setError(errMsg);
        onError(new Error(errMsg));
        return false;
      }

      // SpeechRecognition owns the microphone. A second capture stream can
      // compete with Android's speech service and delay start past the tap.
      const previous = recognitionRef.current;
      recognitionRef.current = null;
      clearSilenceTimer();
      try {
        previous?.abort();
      } catch {
        // Already ended.
      }
      const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;
      const recognition = new SpeechRecognition();

      recognition.lang = lang;
      // Android uses one utterance per tap. Keep interim text while speaking.
      recognition.continuous = continuous && !/Android/i.test(window.navigator.userAgent);
      recognition.interimResults = interimResults;
      recognition.maxAlternatives = 1;

      setTranscript('');
      setError(null);
      setIsListening(true);

      let latestFullText = '';

      recognition.onspeechstart = () => {
        if (recognitionRef.current === recognition) onSpeechStart();
      };

      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        let interimTranscript = '';
        let finalTranscript = '';

        // Standard speech accumulation over all result frames
        for (let i = 0; i < event.results.length; ++i) {
          const item = event.results[i];
          const text = item[0]?.transcript || '';
          if (item.isFinal) {
            finalTranscript += (finalTranscript ? ' ' : '') + text.trim();
          } else {
            interimTranscript += (interimTranscript ? ' ' : '') + text.trim();
          }
        }

        const combined = (finalTranscript + (interimTranscript ? ' ' + interimTranscript : '')).trim();
        if (!combined) return;
        latestFullText = combined;
        setTranscript(combined);

        const isLastFinal = Boolean(event.results[event.results.length - 1]?.isFinal);
        onResult(combined, isLastFinal);

        // Reset silence detection timer whenever active speech is heard
        clearSilenceTimer();
        if (combined && silenceTimeoutMs > 0) {
          silenceTimerRef.current = setTimeout(() => {
            // Automatically stop after user finishes speaking and silence is detected
            stopListening();
          }, silenceTimeoutMs);
        }
      };

      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        clearSilenceTimer();
        if (event.error === 'no-speech' && (latestFullText || stoppedByUserRef.current)) {
          recognition.onend();
          return;
        }
        recognitionRef.current = null;
        setIsListening(false);
        if (event.error === 'aborted') {
          onEnd('', '');
          return;
        }

        let msg = 'Đã có lỗi xảy ra khi nhận diện giọng nói.';
        if (event.error === 'no-speech') {
          msg = noSpeechMessage;
        } else if (event.error === 'audio-capture') {
          msg = 'Không mở được micro. Hãy kiểm tra quyền micro và đóng ứng dụng đang dùng micro.';
        } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          msg = 'Vui lòng cho phép quyền truy cập Micro trên trình duyệt để sử dụng tính năng này.';
        } else if (event.error === 'network') {
          msg = 'Lỗi kết nối mạng khi xử lý giọng nói.';
        }

        setError(msg);
        onError(new Error(msg));
      };

      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        clearSilenceTimer();
        setIsListening(false);
        if (!latestFullText && !stoppedByUserRef.current) {
          setError(noSpeechMessage);
          onError(new Error(noSpeechMessage));
          return;
        }

        const cleaned = cleanVoiceQuery(latestFullText);
        onEnd(cleaned, latestFullText);
      };

      try {
        stoppedByUserRef.current = false;
        recognitionRef.current = recognition;
        // Some Android speech services never emit a result, error or end.
        // Reuse the session timer, replaced by silence detection on first text.
        silenceTimerRef.current = setTimeout(() => {
          if (recognitionRef.current !== recognition) return;
          recognitionRef.current = null;
          silenceTimerRef.current = null;
          setIsListening(false);
          setError(noSpeechMessage);
          try {
            recognition.abort();
          } catch {
            // The browser may already have stopped recording.
          }
          onError(new Error(noSpeechMessage));
        }, 12000);
        recognition.start();
        return true;
      } catch (err) {
        clearSilenceTimer();
        recognitionRef.current = null;
        setIsListening(false);
        setError(err.message);
        onError(err);
        return false;
      }
    },
    [isSupported, stopListening, clearSilenceTimer]
  );

  // A submitted or manually edited draft must not be replaced by late STT events.
  const cancelListening = useCallback(() => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    try {
      recognition?.abort();
    } catch {
      // The browser may already have closed the session.
    }
    stopListening();
  }, [stopListening]);

  useEffect(() => {
    return () => {
      cancelListening();
    };
  }, [cancelListening]);

  return {
    isSupported,
    isListening,
    transcript,
    error,
    startListening,
    cancelListening,
    stopListening,
  };
}
