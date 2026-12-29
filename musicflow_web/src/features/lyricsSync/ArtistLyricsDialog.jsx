import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,

  Paper,

  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,

  UploadFileRounded as UploadFileIcon,
  CheckCircleRounded as CheckCircleIcon,
  WarningRounded as WarningIcon,
  DraftsRounded as DraftIcon,
  PublicRounded as PublicIcon,
  VisibilityOffRounded as UnpublishIcon,
  SaveRounded as SaveIcon,
  PublishRounded as PublishIcon,
  MusicNoteRounded as MusicNoteIcon,
  FormatAlignLeftRounded as PlainTextIcon,
  TimerRounded as SyncedIcon,
  AutoAwesomeRounded as AiIcon,
  RefreshRounded as RefreshIcon,
  DeleteOutlineRounded as DeleteIcon,
  CloudDownloadRounded as AutoFetchIcon,
} from '@mui/icons-material';
import { artistApi } from '../../services/artist.service';
import { parseLyrics, parseTtmlToEnhancedLrc } from '../../utils/lyrics';
import LyricsPreview from './LyricsPreview';
import { formatTime } from './formatTime';
import SyncProgress from './SyncProgress';
import { reviewLrc } from './lrcReview';
import useAppToast from '../../components/common/js/useAppToast';
import { useLanguage } from '../../context/LanguageContext';


function reviewNotice(review, t) {
  const label = (key, params = {}) => t('artistPortal.lyricsDialog.' + key, params);
  const severity = review?.severity || 'warning';
  const title = label(review?.gap?.severe ? 'lrcSparseTitle' : severity !== 'success'
    ? 'qualityWarningTitle' : review.auto ? 'lrcTranscriptTitle' : 'lrcVerified');
  let message;
  if (!review) message = label('lrcMissing');
  else if (review.badRow) message = label('lrcBadTime', { row: review.badRow });
  else if (review.gap) message = label(review.gap.severe ? 'lrcSparse' : 'lrcGap', {
    lines: review.lineCount, start: formatTime(review.gap.start), end: formatTime(review.gap.end),
  });
  else if (review.duplicate) message = label('lrcDuplicate', { row: review.duplicate });
  else if (!review.hasReference) message = label('lrcNoReference');
  else if (!review.complete) message = label('lrcMismatch', review);
  else {
    const timing = review.longLines.length
      ? label('lrcLongWords', { rows: review.longLines.join(', ') })
      : label(review.status === 'GOOD' ? 'lrcValidTimes' : review.status ? 'lrcCheckTimes' : 'lrcUnknownTimes');
    message = label(review.auto ? 'lrcTranscript' : 'lrcTextMatch', review) + ' ' + timing;
  }
  return { title, message, severity };
}

function formatAiQualityGuidance(qualityNotes, t) {
  if (!Array.isArray(qualityNotes) || qualityNotes.length === 0) return null;

  const longWords = [];
  const shortWords = [];
  let hasNonMonotonic = false;
  let hasLowConfidence = false;
  let hasLowCoverage = false;
  const otherNotes = [];

  qualityNotes.forEach((note) => {
    if (typeof note !== 'string') return;
    if (
      note.includes('DRAFT_MODIFIED_DURING_ALIGNMENT') ||
      note.includes('RECLAIMED_FROM_STALE_LOCK') ||
      note.startsWith('Căn nhịp bằng AI') ||
      note.startsWith('Xử lý thành công')
    ) {
      return;
    }

    if (note.includes('ABNORMAL_LONG_WORD')) {
      const match = note.match(/Từ\s+'([^']+)'/i);
      if (match && match[1]) {
        if (!longWords.includes(match[1])) longWords.push(match[1]);
      } else {
        longWords.push(t('artistPortal.lyricsDialog.someWords', 'một số từ'));
      }
      return;
    }

    if (note.includes('ABNORMAL_SHORT_WORD')) {
      const match = note.match(/Từ\s+'([^']+)'/i);
      if (match && match[1]) {
        if (!shortWords.includes(match[1])) shortWords.push(match[1]);
      }
      return;
    }

    if (note.includes('WORD_NON_MONOTONIC') || note.includes('CUMULATIVE_DRIFT')) {
      hasNonMonotonic = true;
      return;
    }

    if (note.includes('LOW_ACOUSTIC_CONFIDENCE')) {
      hasLowConfidence = true;
      return;
    }

    if (note.includes('LOW_LYRICS_COVERAGE')) {
      hasLowCoverage = true;
      return;
    }

    if (note.startsWith('LONG_LYRICS_GAP:')) return;
    const clean = note.replace(/^[A-Z_]+:\s*/, '').trim();
    if (clean && !otherNotes.includes(clean)) otherNotes.push(clean);
  });

  const issues = [];

  if (longWords.length > 0) {
    issues.push(
      t('artistPortal.lyricsDialog.issueLongWords', {
        defaultValue: 'Phát hiện từ bị ngân dài bất thường (thường do ca sĩ luyến láy ngân giọng hoặc khoảng dạo nhạc dài giữa 2 câu): {{words}}.',
        words: longWords.map((w) => `"${w}"`).join(', '),
      })
    );
  }

  if (hasNonMonotonic) {
    issues.push(t('artistPortal.lyricsDialog.issueNonMonotonic', 'Một số câu hoặc từ có mốc thời gian bị đảo lộn (nhảy nhịp ngược về trước).'));
  }

  if (shortWords.length > 0) {
    issues.push(
      t('artistPortal.lyricsDialog.issueShortWords', {
        defaultValue: 'Một số từ lướt qua quá nhanh: {{words}}.',
        words: shortWords.map((w) => `"${w}"`).join(', '),
      })
    );
  }

  if (hasLowConfidence) {
    issues.push(t('artistPortal.lyricsDialog.issueLowConfidence', 'Độ rõ âm học ở một vài đoạn chưa cao (do nhạc nền lấn tiếng hát hoặc ca sĩ hát nhanh).'));
  }

  if (hasLowCoverage) {
    issues.push(t('artistPortal.lyricsDialog.issueLowCoverage', 'AI chưa nhận diện trọn vẹn toàn bộ lời bài hát.'));
  }

  if (issues.length === 0 && otherNotes.length > 0) {
    issues.push(...otherNotes);
  }

  if (issues.length === 0) return null;

  return {
    issues,
    advice: t('artistPortal.lyricsDialog.qualityAdvice', 'Bạn vui lòng nhấn nút Play ở khung "Studio Audio Sync Previewer" bên phải để nghe kiểm tra lại các đoạn trên và chỉnh lại số giây [mm:ss.xx] ở khung bên trái nếu cần trước khi xuất bản.'),
  };
}

export default function ArtistLyricsDialog({ open, onClose, song, onUpdated }) {
  const { showToast } = useAppToast();
  const { t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null);
  const [lyricsData, setLyricsData] = useState(null);

  // Form State
  const [tabIndex, setTabIndex] = useState(0); // 0: Plain, 1: Synced LRC
  const [plainText, setPlainText] = useState('');
  const [lrcText, setLrcText] = useState('');
  const fileInputRef = useRef(null);

  // AI Alignment State Machine
  // alignmentState: 'IDLE' | 'PROCESSING' | 'SUCCEEDED' | 'WARNING' | 'FAILED'
  const [alignmentState, setAlignmentState] = useState('IDLE');
  const [alignmentJob, setAlignmentJob] = useState(null);

  const [aiResultAvailable, setAiResultAvailable] = useState(null);
  const [draftConflictNote, setDraftConflictNote] = useState(null);
  const pollingRef = useRef(null);
  const isMountedRef = useRef(true);

  // AI Audio Transcription State Machine
  const [_transcriptionState, setTranscriptionState] = useState('IDLE'); // 'IDLE' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED'
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [confirmOverwriteMode, setConfirmOverwriteMode] = useState('transcribe'); // 'transcribe' | 'autofetch'
  const [transcriptionProgress, setTranscriptionProgress] = useState({});
  const transcribePollingRef = useRef(null);

  // Cleanup transcribe polling timer
  const stopTranscribePolling = useCallback(() => {
    if (transcribePollingRef.current) {
      clearInterval(transcribePollingRef.current);
      transcribePollingRef.current = null;
    }
  }, []);



  // Cleanup polling timer
  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  // Polling implementation for AI alignment status
  const startPolling = useCallback(
    (songId, reference) => {
      stopPolling();
      let pollCount = 0;
      let inFlight = false;
      const MAX_POLL_CYCLES = 504; // 5 min cold start + 15 min processing + 1 min margin

      const poll = async () => {
        if (!isMountedRef.current || inFlight) return;
        const timer = pollingRef.current;
        pollCount++;

        if (pollCount > MAX_POLL_CYCLES) {
          stopPolling();
          setAlignmentState('FAILED');
          showToast({
            severity: 'error',
            title: t('artistPortal.lyricsDialog.aiTimeoutTitle', 'Hết thời gian chờ AI'),
            message: t('artistPortal.lyricsDialog.aiTimeoutMessage', 'Tác vụ AI căn nhịp mất nhiều thời gian hơn dự kiến hoặc Worker AI chưa sẵn sàng. Vui lòng thử lại sau.'),
          });
          return;
        }

        try {
          inFlight = true;
          const res = await artistApi.getLyricsAlignmentStatus(songId);
          if (timer !== pollingRef.current || !isMountedRef.current) return;
          const job = res.data?.data;
          if (!job || !job.hasJob) return;

          setAlignmentJob({ ...job, checkedAt: Date.now() });

          if (job.status === 'succeeded') {
            stopPolling();
            const review = reviewLrc(reference, job.result?.lrcData, job, song?.duration);
            const hasWarning = review?.severity !== 'success';
            setAlignmentState(hasWarning ? 'WARNING' : 'SUCCEEDED');

            // Check if draft was modified during alignment
            const isOccConflict = job.qualityNotes?.some((n) =>
              n.includes('DRAFT_MODIFIED_DURING_ALIGNMENT')
            );

            if (isOccConflict) {
              setDraftConflictNote(t('artistPortal.lyricsDialog.occConflictRecent', 'Bản nháp của bạn đã được chỉnh sửa gần đây. Kết quả AI được lưu an toàn và chưa ghi đè.'));
              if (job.result) {
                setAiResultAvailable(job.result);
              }
            } else {
              // Apply result to editor
              if (job.result?.lrcData) {
                setLrcText(job.result.lrcData);
              }
              setTabIndex(1);
              showToast(reviewNotice(review, t));
            }

            // Refresh draft metadata from server
            const freshRes = await artistApi.getSongLyrics(songId);
            if (freshRes.data?.data) {
              setLyricsData(freshRes.data.data);
            }
            if (onUpdated) onUpdated();
          } else if (['failed', 'cancelled', 'canceled'].includes(job.status)) {
            stopPolling();
            setAlignmentState('FAILED');
            showToast({
              severity: 'error',
              title: t('artistPortal.lyricsDialog.aiAlignFailedTitle', 'AI căn nhịp thất bại'),
              message: job.errorMessage || t('artistPortal.lyricsDialog.aiAlignFailedMessage', 'Không thể căn nhịp bài hát tự động.'),
            });
          }
        } catch {
          // Retry on the next interval.
        } finally {
          inFlight = false;
        }
      };

      pollingRef.current = setInterval(poll, 2500);
      poll();
    },
    [stopPolling, showToast, onUpdated, t, song?.duration]
  );

  // Fetch lyrics & alignment status when dialog opens
  const fetchLyrics = useCallback(async (isSilent = false) => {
    if (!song?._id) return;
    try {
      if (!isSilent) setLoading(true);
      const res = await artistApi.getSongLyrics(song._id);
      const data = res.data?.data || {};
      setLyricsData(data);

      if (!isSilent) {
        setDraftConflictNote(null);
        setAiResultAvailable(null);
        setAlignmentJob(null);
        setTranscriptionProgress({});
        const initialPlain = data.plainLyrics !== undefined ? data.plainLyrics : (data.publishedPlainLyrics || '');
        const initialLrc = data.lrcData !== undefined ? data.lrcData : (data.publishedLrcData || '');
        setPlainText(initialPlain);
        setLrcText(initialLrc);
        setTabIndex((data.lyricsType === 'synced' || initialLrc) ? 1 : 0);
      }

      // Check existing alignment job status
      try {
        const [jobRes, transcription] = await Promise.all([
          artistApi.getLyricsAlignmentStatus(song._id).catch(() => null),
          !isSilent && (data.lrcData || data.publishedLrcData)
            ? artistApi.getLyricsTranscriptionStatus(song._id).catch(() => null) : null,
        ]);
        if (!isSilent) setTranscriptionProgress(transcription?.data?.data || {});
        const jobData = jobRes?.data?.data;
        if (jobData && jobData.hasJob) {
          setAlignmentJob({ ...jobData, checkedAt: Date.now() });
          if (['pending', 'processing'].includes(jobData.status)) {
            setAlignmentState('PROCESSING');
            startPolling(song._id, data.plainLyrics);
          } else if (
            jobData.status === 'succeeded' &&
            ((data.lrcData && data.lrcData === jobData.result?.lrcData) ||
              jobData.qualityNotes?.some(n => n.includes('DRAFT_MODIFIED_DURING_ALIGNMENT')))
          ) {
            const hasWarning = jobData.qualityStatus !== 'GOOD';
            setAlignmentState(hasWarning ? 'WARNING' : 'SUCCEEDED');
            // Check for OCC conflict notice
            const isOccConflict = jobData.qualityNotes?.some((n) =>
              n.includes('DRAFT_MODIFIED_DURING_ALIGNMENT')
            );
            if (isOccConflict) {
              setDraftConflictNote(t('artistPortal.lyricsDialog.occConflictDuring', 'Bản nháp đã được chỉnh sửa trong lúc AI xử lý. Kết quả AI được lưu an toàn.'));
              if (jobData.result) {
                setAiResultAvailable(jobData.result);
              }
            }
          } else {
            setAlignmentState('IDLE');
          }
        } else {
          setAlignmentState('IDLE');
        }
      } catch {
        setAlignmentState('IDLE');
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.loadErrorTitle', 'Lỗi tải lời bài hát'),
        message: err.response?.data?.message || t('artistPortal.lyricsDialog.loadErrorMessage', 'Không thể tải thông tin lời bài hát'),
      });
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [song?._id, showToast, startPolling, t]);

  // Trigger AI Alignment
  const handleTriggerAiAlignment = async (options = {}) => {
    if (!song?._id) return;
    if (!plainText || plainText.trim().length < 10) {
      showToast({
        severity: 'warning',
        title: t('artistPortal.lyricsDialog.lyricsTooShortTitle', 'Lời bài hát chưa đủ'),
        message: t('artistPortal.lyricsDialog.lyricsTooShortMessage', 'Vui lòng nhập ít nhất 10 ký tự lời bài hát thường (Plain Lyrics) trước khi tạo nhịp AI.'),
      });
      return;
    }

    try {
      setAlignmentJob(null);
      setActionLoading(true);
      setAlignmentState('PROCESSING');
      setDraftConflictNote(null);
      setAiResultAvailable(null);

      // Auto-save current plain text draft before triggering alignment
      await artistApi.saveDraftLyrics(song._id, {
        lyricsType: 'plain',
        plainLyrics: plainText,
        lrcData: lrcText,
      });

      const isForce = options?.forceRealign !== false; // Default to true so artist trigger always performs fresh alignment

      const res = await artistApi.triggerLyricsAlignment(song._id, {
        forceRealign: isForce,
      });
      const data = res.data?.data || {};

      if (data.isCached && !isForce) {
        // Cached Result Hit (HTTP 200)
        if (data.result?.lrcData) {
          setLrcText(data.result.lrcData);
        }
        setAlignmentJob(data);
        const review = reviewLrc(plainText, data.result?.lrcData, data, song.duration);
        setAlignmentState(review?.severity === 'success' ? 'SUCCEEDED' : 'WARNING');
        showToast(reviewNotice(review, t));
        await fetchLyrics();
        setTabIndex(1);
      } else {
        // Pending Job Created (HTTP 202)
        setAlignmentState('PROCESSING');
        showToast({
          severity: 'info',
          title: t('artistPortal.lyricsDialog.aiAlignStartingTitle', 'Đang tạo nhịp AI'),
          message: t('artistPortal.lyricsDialog.aiAlignStartingMessage', 'Hệ thống đang tiến hành bóc tách giọng hát và căn nhịp bằng Neural CTC...'),
        });
        startPolling(song._id, plainText);
      }
    } catch (err) {
      setAlignmentState('FAILED');
      const msg = err.response?.data?.message || t('artistPortal.lyricsDialog.aiAlignStartFailedMessage', 'Không thể bắt đầu tác vụ AI căn nhịp.');
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.aiAlignStartFailedTitle', 'Lỗi kích hoạt AI'),
        message: msg,
      });
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel / Stop ongoing AI alignment job
  const handleCancelAlignment = async () => {
    if (!song?._id) return;
    try {
      setActionLoading('cancel_alignment');
      stopPolling();
      await artistApi.cancelLyricsAlignment(song._id);
      setAlignmentState('IDLE');
      setAlignmentJob(null);
      showToast({
        severity: 'info',
        title: t('artistPortal.lyricsDialog.cancelSuccessTitle', 'Đã dừng tác vụ'),
        message: t('artistPortal.lyricsDialog.cancelSuccessMessage', 'Đã dừng tiến trình AI căn nhịp theo yêu cầu của bạn.'),
      });
      await fetchLyrics(true);
      if (onUpdated) onUpdated();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.errorTitle', 'Lỗi'),
        message: err.response?.data?.message || t('artistPortal.lyricsDialog.cancelFailedMessage', 'Không thể dừng tác vụ AI.'),
      });
    } finally {
      setActionLoading(null);
    }
  };

  // 🎙️ Auto-Transcription: Handle user click on "Nhận diện lời từ audio"
  const handleStartTranscriptionClick = () => {
    if (plainText && plainText.trim().length > 0) {
      setConfirmOverwriteMode('transcribe');
      setConfirmOverwriteOpen(true);
      return;
    }
    executeTranscription();
  };

  // 🌐 Auto-Fetch Lyrics (BetterLyrics / lrc.red -> fallback LiriQo) into Draft
  const handleAutoFetchClick = () => {
    if ((plainText && plainText.trim().length > 0) || (lrcText && lrcText.trim().length > 0)) {
      setConfirmOverwriteMode('autofetch');
      setConfirmOverwriteOpen(true);
      return;
    }
    executeAutoFetch();
  };

  const executeAutoFetch = async () => {
    setConfirmOverwriteOpen(false);
    if (!song?._id) return;
    try {
      setActionLoading('autofetch');
      const res = await artistApi.autoFetchLyrics(song._id);
      const payload = res.data;

      if (!payload?.found || !payload?.data) {
        showToast({
          severity: 'warning',
          title: t('artistPortal.lyricsDialog.autoFetchNotFoundTitle', 'Không tìm thấy lời tự động'),
          message:
            payload?.message ||
            t(
              'artistPortal.lyricsDialog.autoFetchNotFoundMessage',
              'Không tìm thấy lời bài hát trên lrc.red hoặc LiriQo. Bạn có thể nhập tay hoặc dùng AI nhận diện.'
            ),
        });
        return;
      }

      const draft = payload.data;
      setPlainText(draft.plainLyrics || '');
      setLrcText(draft.lrcData || '');
      setLyricsData((prev) => ({
        ...(prev || {}),
        ...draft,
      }));
      setTabIndex(draft.lyricsType === 'synced' ? 1 : 0);

      if (payload.durationWarning) {
        showToast({
          severity: 'warning',
          title: t('artistPortal.lyricsDialog.autoFetchDurationWarningTitle', 'Đã tải vào bản nháp (Cần kiểm tra nhịp)'),
          message: payload.durationWarning,
        });
      } else {
        const sourceLabel = payload.providerName || payload.source || 'external';
        showToast({
          severity: 'success',
          title: t('artistPortal.lyricsDialog.autoFetchSuccessTitle', 'Đã tải lời vào bản nháp'),
          message: t('artistPortal.lyricsDialog.autoFetchSuccessMessage', {
            defaultValue: 'Đã lấy lời ({{level}}) từ {{source}}. Hãy nghe thử và bấm Xuất Bản khi sẵn sàng.',
            level: payload.syncLevel || draft.lyricsType,
            source: sourceLabel,
          }),
        });
      }
    } catch (err) {
      console.error('[LyricsAutoFetch] Error fetching lyrics:', err);
      const msg =
        err.response?.data?.message ||
        err.message ||
        t('artistPortal.lyricsDialog.autoFetchErrorMessage', 'Không thể tìm lời bài hát tự động.');
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.autoFetchErrorTitle', 'Lỗi tìm lời tự động'),
        message: msg,
      });
    } finally {
      setActionLoading(null);
    }
  };

  const executeTranscription = async (options = {}) => {
    setConfirmOverwriteOpen(false);
    try {
      setTranscriptionProgress({});
      setAlignmentJob(null);
      setAlignmentState('IDLE');
      setActionLoading('transcribe');
      setTranscriptionState('PROCESSING');
      const apiCall = artistApi.startLyricsTranscription || artistApi.triggerLyricsTranscription;
      await apiCall(song._id, { ...options, force: true });

      showToast({
        severity: 'info',
        title: t('artistPortal.lyricsDialog.transcribeStartingTitle', 'Đang nhận diện lời bài hát'),
        message: t('artistPortal.lyricsDialog.transcribeStartingMessage', 'Hệ thống đang lắng nghe, bóc tách toàn bộ ca từ và tự động tạo mốc thời gian...'),
      });
      startTranscribePolling(song._id);
    } catch (err) {
      console.error('[LyricsTranscription] Error starting transcription:', err);
      setTranscriptionState('FAILED');
      setActionLoading(null);
      const msg = err.response?.data?.message || err.message || t('artistPortal.lyricsDialog.transcribeStartFailedMessage', 'Không thể khởi tạo tác vụ nhận diện lời từ audio.');
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.transcribeErrorTitle', 'Lỗi nhận diện lời'),
        message: msg,
      });
    }
  };

  // 🎙️ Auto-Transcription: Polling status implementation
  const startTranscribePolling = useCallback(
    (songId) => {
      stopTranscribePolling();
      let pollCount = 0;
      const MAX_POLL = 504; // same window as alignment

      const poll = async () => {
        if (!isMountedRef.current) return;
        pollCount++;

        if (pollCount > MAX_POLL) {
          stopTranscribePolling();
          setTranscriptionState('FAILED');
          setActionLoading(null);
          showToast({
            severity: 'error',
            title: t('artistPortal.lyricsDialog.timeoutTitle', 'Hết thời gian chờ'),
            message: t('artistPortal.lyricsDialog.transcribeTimeoutMessage', 'Tác vụ nhận diện lời mất nhiều thời gian hơn dự kiến. Vui lòng thử lại sau.'),
          });
          return;
        }

        try {
          const timer = transcribePollingRef.current;
          const res = await artistApi.getLyricsTranscriptionStatus(songId);
          if (!isMountedRef.current || timer !== transcribePollingRef.current) return;
          const job = res.data?.data;
          if (!job || !job.hasJob) return;
          setTranscriptionProgress({ ...job, checkedAt: Date.now() });

          if (job.status === 'succeeded') {
            stopTranscribePolling();
            setActionLoading(null);
            const text = job.normalizedTranscript || job.rawTranscript || '';
            const review = reviewLrc(text, job.lrcData, job, song?.duration);
            if (!review?.lineCount || !text.trim() || review.gap?.severe) {
              setTranscriptionState('FAILED');
              const warning = reviewNotice(review?.gap?.severe ? review : null, t);
              showToast({
                ...warning,
                message: warning.message + ' ' + t('artistPortal.lyricsDialog.lrcDraftPreserved'),
              });
              return;
            }
            setTranscriptionState('SUCCEEDED');
            setPlainText(text);
            setLrcText(job.lrcData);
            setTabIndex(1);
            showToast(reviewNotice(review, t));
          } else if (job.status === 'failed') {
            stopTranscribePolling();
            setTranscriptionState('FAILED');
            setActionLoading(null);
            showToast({
              severity: 'error',
              title: t('artistPortal.lyricsDialog.transcribeFailedTitle', 'Nhận diện thất bại'),
              message: job.errorMessage || t('artistPortal.lyricsDialog.transcribeFailedMessage', 'Không thể nhận diện lời bài hát từ tệp âm thanh này.'),
            });
          }
        } catch {
          // Bỏ qua lỗi mạng chớp nhoáng khi polling
        }
      };

      transcribePollingRef.current = setInterval(poll, 2500);
      poll();
    },
    [stopTranscribePolling, showToast, t, song?.duration]
  );

  // Clear synced LRC lyrics while preserving plain text lyrics
  const handleClearAllLyrics = async () => {
    try {
      setActionLoading('clear');
      setLrcText('');
      setTabIndex(0);
      setAlignmentState('IDLE');
      setAlignmentJob(null);
      setAiResultAvailable(null);
      setDraftConflictNote(null);
      setLyricsData((prev) =>
        prev
          ? {
              ...prev,
              lrcData: '',
              syncedLines: [],
              lyricsType: 'plain',
            }
          : prev
      );

      await artistApi.saveDraftLyrics(song._id, {
        lyricsType: 'plain',
        plainLyrics: plainText,
        lrcData: '',
      });

      await fetchLyrics(true);

      showToast({
        severity: 'info',
        title: t('artistPortal.lyricsDialog.clearLrcSuccessTitle', 'Đã xóa lời đồng bộ (LRC)'),
        message: t('artistPortal.lyricsDialog.clearLrcSuccessMessage', 'Đã xóa mốc thời gian căn nhịp. Lời thường của bạn vẫn được giữ nguyên an toàn.'),
      });
      if (onUpdated) onUpdated();
    } catch {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.errorTitle', 'Lỗi'),
        message: t('artistPortal.lyricsDialog.clearLrcFailedMessage', 'Không thể xóa lời đồng bộ.'),
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Apply AI Result manually if OCC conflict occurred
  const handleApplyAiResult = () => {
    if (aiResultAvailable?.lrcData) {
      setLrcText(aiResultAvailable.lrcData);
      setTabIndex(1);
      setDraftConflictNote(null);
      showToast(reviewNotice(reviewLrc(plainText, aiResultAvailable.lrcData, alignmentJob, song.duration), t));
    }
  };

  // Lifecycle
  useEffect(() => {
    isMountedRef.current = true;
    if (open && song?._id) {
      fetchLyrics();

    }
    return () => {
      isMountedRef.current = false;
      stopPolling();
      stopTranscribePolling();
    };
  }, [open, song?._id, fetchLyrics, stopPolling, stopTranscribePolling]);


  // Realtime Parse LRC for live preview, preserving structured words if present
  const parsedLrc = useMemo(() => {
    const structuredLines = lyricsData?.syncedLines || [];
    const parsed = parseLyrics(lrcText, structuredLines);
    // Avoid showing stale words after editing a timed line in the draft.
    for (const line of parsed.lines) {
      const text = line.words?.map(word => word.text).join(' ');
      if (text && text.replace(/\s+/g, ' ').trim() !== line.text.replace(/\s+/g, ' ').trim()) line.words = [];
    }
    return parsed;
  }, [lrcText, lyricsData?.syncedLines]);


  const currentJob = [alignmentJob, transcriptionProgress].find(job =>
    job?.status === 'succeeded' && String(job.songId) === String(song?._id) &&
    (job.lrcData || job.result?.lrcData) === lrcText
  );
  const review = useMemo(() => reviewLrc(plainText, lrcText, currentJob, song?.duration),
    [plainText, lrcText, currentJob, song?.duration]);
  const notice = reviewNotice(review, t);
  const qualityGuidance = review?.status && review.status !== 'GOOD'
    ? formatAiQualityGuidance(currentJob?.qualityNotes || currentJob?.result?.qualityNotes, t) : null;


  // Handle .lrc / .ttml file upload
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.lrc') && !lowerName.endsWith('.txt') && !lowerName.endsWith('.ttml')) {
      showToast({
        severity: 'warning',
        title: t('artistPortal.lyricsDialog.invalidFileTitle', 'Định dạng file'),
        message: t('artistPortal.lyricsDialog.invalidFileMessage', 'Vui lòng chọn file có định dạng .lrc, .ttml hoặc .txt'),
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      const isTtml = lowerName.endsWith('.ttml') || content.trimStart().startsWith('<tt');

      if (isTtml) {
        const converted = parseTtmlToEnhancedLrc(content);
        if (!converted) {
          showToast({
            severity: 'error',
            title: t('artistPortal.lyricsDialog.invalidTtmlTitle', 'Lỗi đọc file TTML'),
            message: t('artistPortal.lyricsDialog.invalidTtmlMessage', 'Không thể phân tích nội dung file TTML.'),
          });
          return;
        }
        setLrcText(converted.lrcData);
        if (!plainText.trim()) setPlainText(converted.plainText);
      } else {
        setLrcText(content);
      }

      setTabIndex(1);
      showToast({
        severity: 'success',
        title: t('artistPortal.lyricsDialog.fileLoadedTitle', 'Đã tải file lời bài hát'),
        message: t('artistPortal.lyricsDialog.fileLoadedMessage', { defaultValue: 'Đã đọc thành công nội dung file "{{name}}"', name: file.name }),
      });
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  // Save Draft (Does not publish)
  const handleSaveDraft = async () => {
    try {
      setActionLoading('draft');
      const payload = {
        lyricsType: tabIndex === 1 ? 'synced' : 'plain',
        plainLyrics: plainText,
        lrcData: lrcText,
      };

      const res = await artistApi.saveDraftLyrics(song._id, payload);
      if (res.data?.data) {
        setLyricsData(res.data.data);
      }

      showToast({
        severity: 'success',
        title: t('artistPortal.lyricsDialog.draftSavedTitle', 'Đã lưu bản nháp'),
        message: res.data?.message || t('artistPortal.lyricsDialog.draftSavedMessage', 'Bản nháp lời bài hát đã được lưu an toàn.'),
      });

      if (res.data?.data?.warnings?.length > 0) {
        showToast({
          severity: 'warning',
          title: t('artistPortal.lyricsDialog.syncWarningTitle', 'Cảnh báo đồng bộ'),
          message: res.data.data.warnings[0],
        });
      }

      await fetchLyrics(true);
      if (onUpdated) onUpdated();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.saveFailedTitle', 'Lưu thất bại'),
        message: err.response?.data?.message || t('artistPortal.lyricsDialog.saveDraftFailedMessage', 'Không thể lưu bản nháp'),
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Publish (Explicit Artist action)
  const handlePublish = async () => {
    try {
      setActionLoading('publish');
      const payload = {
        lyricsType: tabIndex === 1 ? 'synced' : 'plain',
        plainLyrics: plainText,
        lrcData: lrcText,
      };

      const res = await artistApi.publishLyrics(song._id, payload);
      if (res.data?.data) {
        setLyricsData(res.data.data);
      } else {
        setLyricsData((prev) => ({
          ...prev,
          status: 'published',
          publishedLyricsType: payload.lyricsType,
          publishedPlainLyrics: payload.plainLyrics,
          publishedLrcData: payload.lrcData,
        }));
      }

      showToast({
        severity: 'success',
        title: t('artistPortal.lyricsDialog.publishSuccessTitle', 'Xuất bản thành công'),
        message: res.data?.message || t('artistPortal.lyricsDialog.publishSuccessMessage', 'Lời bài hát đã được xuất bản tới người nghe!'),
      });

      if (res.data?.data?.warnings?.length > 0) {
        showToast({
          severity: 'warning',
          title: t('artistPortal.lyricsDialog.syncNoteTitle', 'Lưu ý đồng bộ'),
          message: res.data.data.warnings[0],
        });
      }

      await fetchLyrics(true);
      if (onUpdated) onUpdated();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.publishFailedTitle', 'Xuất bản thất bại'),
        message: err.response?.data?.message || t('artistPortal.lyricsDialog.publishFailedMessage', 'Lỗi xuất bản lời bài hát'),
      });
    } finally {
      setActionLoading(null);
    }
  };

  // Unpublish
  const handleUnpublish = async () => {
    try {
      setActionLoading('unpublish');
      const res = await artistApi.unpublishLyrics(song._id);
      if (res.data?.data) {
        setLyricsData(res.data.data);
      } else {
        setLyricsData((prev) => ({ ...prev, status: 'draft' }));
      }
      showToast({
        severity: 'info',
        title: t('artistPortal.lyricsDialog.unpublishSuccessTitle', 'Đã hủy xuất bản'),
        message: res.data?.message || t('artistPortal.lyricsDialog.unpublishSuccessMessage', 'Đã ẩn lời bài hát khỏi người nghe. Bản nháp của bạn vẫn được giữ nguyên.'),
      });
      await fetchLyrics(true);
      if (onUpdated) onUpdated();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('artistPortal.lyricsDialog.unpublishFailedTitle', 'Lỗi hủy xuất bản'),
        message: err.response?.data?.message || t('artistPortal.lyricsDialog.unpublishFailedMessage', 'Không thể hủy xuất bản'),
      });
    } finally {
      setActionLoading(null);
    }
  };

  const statusLabel = useMemo(() => {
    if (!lyricsData || lyricsData.status === 'not_added') {
      return { label: t('artistPortal.lyricsDialog.statusNotAdded', 'Chưa có lời'), color: 'default', icon: <MusicNoteIcon sx={{ fontSize: 16 }} /> };
    }
    if (lyricsData.status === 'draft') {
      return { label: t('artistPortal.lyricsDialog.statusDraft', 'Bản nháp (Draft)'), color: 'warning', icon: <DraftIcon sx={{ fontSize: 16 }} /> };
    }
    return { label: t('artistPortal.lyricsDialog.statusPublished', 'Đã xuất bản (Published)'), color: 'success', icon: <PublicIcon sx={{ fontSize: 16 }} /> };
  }, [lyricsData, t]);

  // AI Alignment Button UI rendering
  const renderAiAlignmentButton = () => {
    const isProcessing =
      alignmentState === 'PROCESSING' ||
      actionLoading === true ||
      actionLoading === 'alignment' ||
      actionLoading === 'cancel_alignment';
    const completed = currentJob && ['SUCCEEDED', 'WARNING'].includes(alignmentState);
    const isSucceeded = completed && notice.severity === 'success';
    const isWarning = completed && notice.severity === 'warning';

    if (isProcessing) {
      const pVal = alignmentJob?.progressPercent ?? 0;
      const isCancelling = actionLoading === 'cancel_alignment';
      return (
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            size="small"
            variant="contained"
            disabled
            startIcon={<CircularProgress size={15} sx={{ color: '#00e5ff' }} />}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 850,
              fontSize: 12.5,
              bgcolor: 'rgba(108, 99, 255, 0.4) !important',
              color: '#00e5ff !important',
              border: '1px solid rgba(0, 229, 255, 0.3)',
            }}
          >
            {t('artistPortal.lyricsDialog.aiProcessingPercent', { defaultValue: '⚡ Đang xử lý AI ({{percent}}%)', percent: pVal })}
          </Button>
          <Tooltip title={t('artistPortal.lyricsDialog.tooltipCancelAi', 'Dừng và hủy tiến trình AI căn nhịp')}>
            <Button
              size="small"
              variant="outlined"
              color="error"
              onClick={handleCancelAlignment}
              disabled={isCancelling}
              startIcon={isCancelling ? <CircularProgress size={14} color="inherit" /> : <CloseIcon sx={{ fontSize: 16 }} />}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 750,
                fontSize: 12,
                borderColor: 'rgba(244, 67, 54, 0.5)',
                color: '#ff5252',
                '&:hover': {
                  borderColor: '#ff5252',
                  bgcolor: 'rgba(244, 67, 54, 0.1)',
                },
              }}
            >
              {isCancelling ? t('artistPortal.lyricsDialog.cancelling', 'Đang dừng...') : t('artistPortal.lyricsDialog.stopBtn', 'Dừng lại')}
            </Button>
          </Tooltip>
        </Stack>
      );
    }

    if (isSucceeded || isWarning) {
      return (
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip
            icon={isWarning ? <WarningIcon sx={{ fontSize: 16 }} /> : <CheckCircleIcon sx={{ fontSize: 16 }} />}
            label={isWarning ? t('artistPortal.lyricsDialog.chipAiWarning', 'AI đã căn nhịp (Có lưu ý)') : t('artistPortal.lyricsDialog.chipAiSuccess', '✓ AI đã căn nhịp')}
            color={isWarning ? 'warning' : 'success'}
            size="small"
            sx={{ fontWeight: 800, fontSize: 11.5 }}
          />
          <Tooltip title={t('artistPortal.lyricsDialog.tooltipRealign', 'Yêu cầu AI phân tích âm học & căn nhịp lại toàn bộ từ đầu (Bỏ qua cache)')}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<RefreshIcon sx={{ color: '#00e5ff' }} />}
              onClick={() => handleTriggerAiAlignment({ forceRealign: true })}
              disabled={actionLoading || isProcessing}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 750,
                fontSize: 12,
                borderColor: 'rgba(0, 229, 255, 0.4)',
                color: '#00e5ff',
                '&:hover': {
                  borderColor: '#00e5ff',
                  bgcolor: 'rgba(0, 229, 255, 0.08)',
                },
              }}
            >
              {t('artistPortal.lyricsDialog.realignBtn', 'Căn nhịp lại')}
            </Button>
          </Tooltip>
          {plainText && (
            <Tooltip title={t('artistPortal.lyricsDialog.tooltipClearLrc', 'Xóa mốc thời gian căn nhịp (Giữ nguyên lời thường)')}>
              <IconButton
                size="small"
                onClick={handleClearAllLyrics}
                disabled={actionLoading || isProcessing}
                sx={{ color: '#b8c5dd', '&:hover': { color: '#f44336', bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
              >
                <DeleteIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      );
    }

    return (
      <Stack direction="row" spacing={1} alignItems="center">
        {/* ✨ AI Alignment Button (Requires Plain Lyrics) */}
        <Tooltip
          title={
            !plainText || plainText.trim().length < 10
              ? t('artistPortal.lyricsDialog.tooltipNeedLyrics', 'Vui lòng nhập lời bài hát (tối thiểu 10 ký tự) để AI tiến hành tạo nhịp karaoke')
              : t('artistPortal.lyricsDialog.tooltipStartAiAlign', 'Tách vocal & tự động tạo mốc thời gian karaoke chính xác cho từng từ')
          }
        >
          <span>
            <Button
              size="small"
              variant="contained"
              startIcon={<AiIcon sx={{ color: '#00e5ff' }} />}
              onClick={handleTriggerAiAlignment}
              disabled={isProcessing || Boolean(actionLoading) || !plainText || plainText.trim().length < 10}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontWeight: 800,
                fontSize: 12,
                background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
                color: '#fff',
                boxShadow: '0 4px 14px rgba(108, 99, 255, 0.35)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #534bae 0%, #0097a7 100%)',
                  boxShadow: '0 6px 20px rgba(108, 99, 255, 0.5)',
                },
                '&:disabled': {
                  opacity: 0.5,
                },
              }}
            >
              {t('artistPortal.lyricsDialog.startAiAlignBtn', '✨ Tự động tạo nhịp bằng AI')}
            </Button>
          </span>
        </Tooltip>

        {plainText && (
          <Tooltip title={t('artistPortal.lyricsDialog.tooltipClearLrc', 'Xóa mốc thời gian căn nhịp (Giữ nguyên lời thường)')}>
            <IconButton
              size="small"
              onClick={handleClearAllLyrics}
              disabled={actionLoading}
              sx={{ color: '#b8c5dd', '&:hover': { color: '#f44336', bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
            >
              <DeleteIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        )}
      </Stack>
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 4,
          width: 'min(1240px, 96vw)', maxWidth: 'none', maxHeight: '94dvh', m: 1,
          bgcolor: '#0c1120', color: '#f5f7ff', colorScheme: 'dark',
          '& .MuiOutlinedInput-root': { bgcolor: '#0a101f', color: '#e4ebff' },
          '& .MuiTab-root': { color: '#a7b4ce' },
          '& .MuiTab-root.Mui-selected': { color: '#adaaff' },
          '& .MuiButton-outlinedPrimary, & .MuiButton-textPrimary': { color: '#b5b2ff' },
          backgroundImage: 'none',
          boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
        },
      }}
    >

      {/* ━━━━━━━━━━━━━━━━━━━━ 👑 HEADER ━━━━━━━━━━━━━━━━━━━━ */}
      <DialogTitle component="div" sx={{ background: 'linear-gradient(105deg,#1a2040,#101827 70%)', px: {xs: 2, md: 3}, py: 2, gap: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box sx={{ width: 54, height: 54, borderRadius: 2.5, overflow: 'hidden', flexShrink: 0, display: { xs: 'none', sm: 'grid' }, placeItems: 'center', bgcolor: '#39376d' }}>
          {song?.imageUrl ? <Box component="img" src={song.imageUrl} alt="" sx={{ width: 54, height: 54, objectFit: 'cover' }} /> : <MusicNoteIcon />}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
            <Typography variant="h6" fontWeight={850}>
              {t('artistPortal.lyricsDialog.dialogTitle', 'Quản Lý Lời Bài Hát (Lyrics & LRC)')}
            </Typography>
            <Chip
              icon={statusLabel.icon}
              label={statusLabel.label}
              color={statusLabel.color}
              size="small"
              sx={{ fontWeight: 800, fontSize: 11.5 }}
            />
            {lyricsData?.syncSource === 'ai_alignment' && (
              <Chip
                icon={<AiIcon sx={{ fontSize: 14, color: '#00e5ff' }} />}
                label={t('artistPortal.lyricsDialog.aligned')}
                size="small"
                sx={{
                  fontWeight: 800,
                  fontSize: 11,
                  bgcolor: 'rgba(0, 188, 212, 0.15)',
                  color: '#00e5ff',
                  border: '1px solid rgba(0, 188, 212, 0.3)',
                }}
              />
            )}
          </Stack>
          <Typography variant="body2" color="#b8c5dd" fontWeight={600}>
            {song?.title} • {t('artistPortal.lyricsDialog.durationLabel', 'Thời lượng:')} {formatTime(song?.duration)}
          </Typography>
        </Box>
        <IconButton aria-label={t('artistPortal.lyricsDialog.closeBtn')} onClick={onClose} sx={{ color: '#b8c5dd' }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <Divider />

      <DialogContent sx={{ p: { xs: 1.5, md: 2.5 } }}>
        {/* OCC Conflict Notice Banner */}
        {draftConflictNote && (
          <Alert
            severity="warning"
            action={
              aiResultAvailable ? (
                <Button color="inherit" size="small" variant="outlined" onClick={handleApplyAiResult}>
                  {t('artistPortal.lyricsDialog.applyAiBtn', 'Áp Dụng Kết Quả AI')}
                </Button>
              ) : null
            }
            sx={{ mb: 2.5, borderRadius: 2.5, fontWeight: 650 }}
          >
            {draftConflictNote}
          </Alert>
        )}

        {!loading && tabIndex === 1 && review && !draftConflictNote &&
          alignmentState !== 'PROCESSING' && actionLoading !== 'transcribe' && (
          <Alert
            severity={notice.severity}
            sx={{
              mb: 1.5,
              borderRadius: 2.5,
              fontWeight: 500,
              bgcolor: notice.severity === 'success' ? 'rgba(48, 210, 150, 0.1)' : 'rgba(237, 108, 2, 0.1)',
              border: '1px solid',
              borderColor: notice.severity === 'success' ? '#276858' : '#895529',
              color: notice.severity === 'success' ? '#91eed1' : '#ffe0b2',
            }}
          >
            <AlertTitle sx={{ fontWeight: 800, fontSize: 14, mb: 0.25 }}>
              {notice.title}
            </AlertTitle>
            {notice.message} {qualityGuidance?.issues.join(' ')} {qualityGuidance?.advice}
          </Alert>
        )}

        {loading ? (
          <Box sx={{ py: 12, display: 'grid', placeItems: 'center' }}>
            <CircularProgress sx={{ color: '#6c63ff' }} />
          </Box>
        ) : (
          <Grid container spacing={2}>
            {/* ━━━━━━━━━━━━━━━━━━━━ 📝 LEFT COLUMN: EDITORS ━━━━━━━━━━━━━━━━━━━━ */}
            <Grid size={{ xs: 12, md: 7 }}>
              <Paper
                elevation={0}
                sx={{
                  p: { xs: 1.5, md: 2.5 }, height: '100%',
                  borderRadius: 3,
                  bgcolor: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                {/* Mode Tabs & Action Buttons */}
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2, flexWrap: 'wrap', gap: 1 }}>
                  <Tabs
                    value={tabIndex}
                    onChange={(_, val) => setTabIndex(val)}
                    sx={{
                      minHeight: 40,
                      '& .MuiTab-root': {
                        minHeight: 40,
                        py: 0.5,
                        px: 2,
                        borderRadius: 2,
                        fontWeight: 800,
                        textTransform: 'none',
                        fontSize: 13,
                      },
                    }}
                  >
                    <Tab icon={<PlainTextIcon sx={{ fontSize: 18 }} />} iconPosition="start" label={t('artistPortal.lyricsDialog.tabPlain', 'Lời Thường (Plain)')} />
                    <Tab icon={<SyncedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label={t('artistPortal.lyricsDialog.tabSynced', 'Lời Đồng Bộ (LRC Synced)')} />
                  </Tabs>

                  <Stack direction="row" alignItems="center" sx={{ flexWrap: 'wrap', gap: 1, width: '100%', '& .MuiButton-root': { minHeight: 34 } }}>
                    {/* 🌐 Auto-Fetch Lyrics from lrc.red / LiriQo into Draft */}
                    <Tooltip
                      title={t(
                        'artistPortal.lyricsDialog.tooltipAutoFetch',
                        'Tìm lời từ lrc.red (ưu tiên) hoặc LiriQo và điền vào bản nháp'
                      )}
                    >
                      <span>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={
                            actionLoading === 'autofetch' ? (
                              <CircularProgress size={15} color="inherit" />
                            ) : (
                              <AutoFetchIcon sx={{ fontSize: 16 }} />
                            )
                          }
                          onClick={handleAutoFetchClick}
                          disabled={Boolean(actionLoading) || alignmentState === 'PROCESSING'}
                          sx={{
                            borderRadius: 2,
                            textTransform: 'none',
                            fontWeight: 750,
                            fontSize: 12,
                          }}
                        >
                          {actionLoading === 'autofetch'
                            ? t('artistPortal.lyricsDialog.autoFetching', 'Đang tìm lời...')
                            : t('artistPortal.lyricsDialog.autoFetchBtn', 'Tìm lời tự động')}
                        </Button>
                      </span>
                    </Tooltip>

                    {/* 🎙️ Auto-Transcription Action Button (Plain Tab only) */}
                    {tabIndex === 0 && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={
                          actionLoading === 'transcribe' ? (
                            <CircularProgress size={15} color="inherit" />
                          ) : (
                            <AiIcon sx={{ fontSize: 16, color: '#00e5ff' }} />
                          )
                        }
                        onClick={handleStartTranscriptionClick}
                        disabled={Boolean(actionLoading) || alignmentState === 'PROCESSING'}
                        sx={{
                          borderRadius: 2,
                          textTransform: 'none',
                          fontWeight: 800,
                          fontSize: 12,
                          color: '#00e5ff',
                          borderColor: 'rgba(0, 229, 255, 0.4)',
                          bgcolor: 'rgba(0, 229, 255, 0.08)',
                          '&:hover': {
                            borderColor: '#00e5ff',
                            bgcolor: 'rgba(0, 229, 255, 0.16)',
                          },
                        }}
                      >
                        {actionLoading === 'transcribe'
                          ? (transcriptionProgress.progressPercent > 0 ? t('artistPortal.lyricsDialog.transcribingPercent', { defaultValue: 'AI đang xử lý ({{percent}}%)...', percent: transcriptionProgress.progressPercent }) : t('artistPortal.lyricsDialog.aiProcessingShort', 'AI đang xử lý...'))
                          : t('artistPortal.lyricsDialog.transcribeBtn', '✨ Nhận diện lời từ audio')}
                      </Button>
                    )}

                    {/* ✨ AI Alignment Action Button */}
                    {renderAiAlignmentButton()}

                    {tabIndex === 1 && (
                      <>
                        <input
                          type="file"
                          accept=".lrc,.txt,.ttml"
                          ref={fileInputRef}
                          style={{ display: 'none' }}
                          onChange={handleFileUpload}
                        />
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<UploadFileIcon />}
                          onClick={() => fileInputRef.current?.click()}
                          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 750, fontSize: 12 }}
                        >
                          .lrc / .ttml
                        </Button>
                      </>
                    )}
                  </Stack>
                </Stack>

                {/* Tab 0: Plain Lyrics Editor */}
                {tabIndex === 0 && (
                  <Box>
                    <TextField
                      fullWidth
                      multiline
                      rows={12}
                      placeholder={t('artistPortal.lyricsDialog.plainPlaceholder', 'Nhập lời bài hát dạng văn bản thường tại đây...\n\nEm ngày em đánh rơi nụ cười vào anh\nCó nghe mùa thu tắt nắng ở trên bàn tay\nEm mang cả mùa xuân trong mắt\nVà cả mùa đông đọng lại trên mi...')}
                      value={plainText}
                      slotProps={{ htmlInput: { readOnly: alignmentState === 'PROCESSING' || actionLoading === 'transcribe' } }}
                      onChange={(e) => {
                        setPlainText(e.target.value);
                        if (alignmentState !== 'IDLE') {
                          setAlignmentState('IDLE');
                          setDraftConflictNote(null);
                        }
                      }}
                      sx={{
                        '& .MuiOutlinedInput-root': {
                          fontFamily: 'Consolas, monospace',
                          fontSize: 13.5,
                          lineHeight: 1.85,
                          borderRadius: 2.5,
                        },
                      }}
                    />
                    <Stack direction="row" justifyContent="space-between" sx={{ mt: 1 }}>
                      <Typography variant="caption" color="#b8c5dd">
                        {t('artistPortal.lyricsDialog.plainTip', '💡 Mẹo: Nhập đầy đủ lời thường rồi bấm "✨ Tự động tạo nhịp bằng AI" để tự động căn từng câu và từng từ!')}
                      </Typography>
                      <Typography variant="caption" color="#b8c5dd" fontWeight={700}>
                        {t('artistPortal.lyricsDialog.charCount', { defaultValue: '{{count}} ký tự', count: plainText.length })}
                      </Typography>
                    </Stack>
                  </Box>
                )}

                {/* Tab 1: Synced LRC Editor */}
                {tabIndex === 1 && (
                  <Box>
                    <TextField
                      fullWidth
                      multiline
                      rows={12}
                      placeholder={t('artistPortal.lyricsDialog.lrcPlaceholder', '[00:12.50] Dòng lời đầu tiên bắt đầu\n[00:16.80] Dòng lời tiếp theo theo giai điệu\n[00:22.00] Điệp khúc vang lên...')}
                      value={lrcText}
                      slotProps={{ htmlInput: { readOnly: alignmentState === 'PROCESSING' || actionLoading === 'transcribe' } }}
                      onChange={(e) => setLrcText(e.target.value)}
                      sx={{
                        '& .MuiOutlinedInput-root': {
                          fontFamily: 'Consolas, monospace',
                          fontSize: 13.5,
                          lineHeight: 1.85,
                          borderRadius: 2.5,
                        },
                      }}
                    />
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 1 }}>
                      <Typography
                        variant="caption"
                        color={notice.severity === 'success' ? '#66dfb1' : '#ffca80'}
                        fontWeight={700}
                      >
                        {parsedLrc.isSynced
                          ? t('artistPortal.lyricsDialog.syncedLinesCount', { defaultValue: '✓ Đã nhận diện {{count}} câu hát đồng bộ', count: parsedLrc.lines.length })
                          : t('artistPortal.lyricsDialog.noTimestampWarning', '⚠️ Chưa tìm thấy timestamp [mm:ss.xx]')}
                      </Typography>
                      <Typography variant="caption" color="#b8c5dd" fontWeight={700}>
                        {t('artistPortal.lyricsDialog.charCount', { defaultValue: '{{count}} ký tự', count: lrcText.length })}
                      </Typography>
                    </Stack>
                  </Box>
                )}
              </Paper>
            </Grid>

            {/* ━━━━━━━━━━━━━━━━━━━━ 🎧 RIGHT COLUMN: AUDIO PREVIEW PLAYER & WORD-LEVEL KARAOKE ━━━━━━━━━━━━━━━━━━━━ */}
            <Grid size={{ xs: 12, md: 5 }}>
              <LyricsPreview key={song?._id} song={song} lines={parsedLrc.lines} plain={plainText} synced={tabIndex === 1}>
                {alignmentState === 'PROCESSING' || actionLoading === 'transcribe' ? (
                  <SyncProgress job={actionLoading === 'transcribe' ? transcriptionProgress : alignmentJob}
                    transcribing={actionLoading === 'transcribe'} />
                ) : null}
              </LyricsPreview>
            </Grid>
          </Grid>
        )}
      </DialogContent>

      <Divider />

      {/* ━━━━━━━━━━━━━━━━━━━━ 🔘 DIALOG ACTIONS ━━━━━━━━━━━━━━━━━━━━ */}
      <DialogActions sx={{ px: {xs: 1.5, sm: 2.5}, py: 1.5, gap: 1, flexWrap: 'wrap', justifyContent: 'space-between', '& .MuiButton-root': { minHeight: 38, px: {xs: 1, sm: 2}, minWidth: 0, whiteSpace: 'nowrap' }, '& .MuiButton-startIcon': {display: {xs: 'none', sm: 'inherit'}} }}>
        <Box>
          {lyricsData?.status === 'published' && (
            <Button
              color="error"
              variant="outlined"
              startIcon={actionLoading === 'unpublish' ? <CircularProgress size={16} color="inherit" /> : <UnpublishIcon />}
              onClick={handleUnpublish}
              disabled={Boolean(actionLoading) || alignmentState === 'PROCESSING'}
              sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 750 }}
            >
              {actionLoading === 'unpublish' ? t('artistPortal.lyricsDialog.unpublishing', 'Đang hủy...') : t('artistPortal.lyricsDialog.unpublishBtn', 'Hủy Xuất Bản')}
            </Button>
          )}
        </Box>

        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button
            onClick={onClose}
            disabled={Boolean(actionLoading)}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 750 }}
          >
            {t('artistPortal.lyricsDialog.closeBtn', 'Đóng')}
          </Button>

          <Button
            variant="outlined"
            startIcon={actionLoading === 'draft' ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
            onClick={handleSaveDraft}
            disabled={Boolean(actionLoading) || alignmentState === 'PROCESSING'}
            sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 750 }}
          >
            {actionLoading === 'draft' ? t('artistPortal.lyricsDialog.saving', 'Đang lưu...') : t('artistPortal.lyricsDialog.saveDraftBtn', 'Lưu Bản Nháp')}
          </Button>

          <Button
            variant="contained"
            startIcon={actionLoading === 'publish' ? <CircularProgress size={16} color="inherit" /> : <PublishIcon />}
            onClick={handlePublish}
            disabled={Boolean(actionLoading) || alignmentState === 'PROCESSING'}
            sx={{
              borderRadius: 2.5,
              textTransform: 'none',
              fontWeight: 800,
              bgcolor: '#6c63ff',
              '&:hover': { bgcolor: '#534bae' },
            }}
          >
            {actionLoading === 'publish' ? t('artistPortal.lyricsDialog.publishing', 'Đang xuất bản...') : t('artistPortal.lyricsDialog.publishBtn', 'Xuất Bản')}
          </Button>
        </Stack>
      </DialogActions>

      {/* ⚠️ Confirm Overwrite Dialog when Plain Text already contains content */}
      <Dialog
        open={confirmOverwriteOpen}
        onClose={() => setConfirmOverwriteOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: 3,
            bgcolor: 'background.paper',
            p: 1,
            maxWidth: 440,
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, fontSize: 16 }}>
          {confirmOverwriteMode === 'autofetch'
            ? t('artistPortal.lyricsDialog.confirmAutoFetchTitle', 'Xác nhận ghi đè bản nháp')
            : t('artistPortal.lyricsDialog.confirmOverwriteTitle', 'Xác nhận nhận diện lời từ audio')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
            {confirmOverwriteMode === 'autofetch'
              ? t(
                  'artistPortal.lyricsDialog.confirmAutoFetchBody',
                  'Nội dung lời bài hát hiện tại trong bản nháp sẽ được thay thế bằng kết quả tìm được từ lrc.red / LiriQo (nếu tìm thấy). Bạn có chắc chắn muốn tiếp tục?'
                )
              : t(
                  'artistPortal.lyricsDialog.confirmOverwriteBody',
                  'Nội dung lời bài hát hiện tại trong ô nhập liệu sẽ được thay thế bằng kết quả AI nhận diện từ tệp âm thanh gốc. Bạn có chắc chắn muốn tiếp tục?'
                )}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setConfirmOverwriteOpen(false)}
            sx={{ textTransform: 'none', fontWeight: 700 }}
            color="inherit"
          >
            {t('artistPortal.lyricsDialog.cancel', 'Hủy bỏ')}
          </Button>
          <Button
            variant="contained"
            onClick={() =>
              confirmOverwriteMode === 'autofetch'
                ? executeAutoFetch()
                : executeTranscription({ force: true })
            }
            sx={{
              textTransform: 'none',
              fontWeight: 800,
              bgcolor: '#6c63ff',
              '&:hover': { bgcolor: '#534bae' },
            }}
          >
            {confirmOverwriteMode === 'autofetch'
              ? t('artistPortal.lyricsDialog.confirmAutoFetchBtn', 'Tiếp tục tìm lời')
              : t('artistPortal.lyricsDialog.confirmOverwriteBtn', 'Tiếp tục nhận diện')}
          </Button>
        </DialogActions>
      </Dialog>
    </Dialog>
  );
}
