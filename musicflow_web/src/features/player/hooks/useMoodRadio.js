import { useCallback, useEffect, useRef, useState } from 'react';
import { clientAssistantApi } from '../../../services/api';

const idle = { id: null, enabled: false, status: 'idle' };

export function useMoodRadio({ queue, queueIndex, queueRef, setQueue, isPlaying, shuffle, repeatMode }) {
  const [radio, setRadio] = useState(idle);
  const session = useRef({ ...idle });

  const selectRadio = useCallback((id, enabled = false) => {
    session.current.controller?.abort();
    const next = { id: id || null, enabled: Boolean(id && enabled), status: 'idle' };
    session.current = { ...next };
    setRadio(next);
  }, []);

  useEffect(() => {
    const owner = () => localStorage.getItem('userId');
    let userId = owner();
    const onSession = () => {
      if (userId === owner()) return;
      userId = owner();
      selectRadio(null);
    };
    window.addEventListener('musicflow-client-session-changed', onSession);
    window.addEventListener('storage', onSession);
    return () => {
      session.current.controller?.abort();
      window.removeEventListener('musicflow-client-session-changed', onSession);
      window.removeEventListener('storage', onSession);
    };
  }, [selectRadio]);

  const refill = useCallback(() => {
    const live = session.current;
    if (!live.enabled || live.status === 'empty' || live.status === 'failed') return;
    if (live.pending) return live.pending;
    const original = queueRef.current;
    const ids = new Set(original.map(song => song._id));
    live.controller = new AbortController();
    const status = value => {
      live.status = value;
      setRadio({ id: live.id, enabled: true, status: value });
    };
    status('loading');
    live.pending = clientAssistantApi.continuePlaylist(live.id, [...ids].slice(-200), live.controller.signal)
      .then(({ data }) => {
        if (live !== session.current || live.controller.signal.aborted || original !== queueRef.current) return;
        const extra = data.data.songs.filter(song => {
          if (!song?._id || ids.has(song._id)) return false;
          ids.add(song._id);
          return true;
        });
        if (!extra.length) return status('empty');
        queueRef.current = original.concat(extra);
        setQueue(queueRef.current);
        status('idle');
      })
      .catch(() => {
        if (live === session.current && !live.controller.signal.aborted) status('failed');
      })
      .finally(() => { live.pending = null; });
    return live.pending;
  }, [queueRef, setQueue]);

  useEffect(() => {
    if (radio.enabled && isPlaying && !shuffle && repeatMode === 'off' &&
        queue.length && queue.length - queueIndex <= 3) refill();
  }, [radio.enabled, queue, queueIndex, isPlaying, shuffle, repeatMode, refill]);

  return { radio, session, selectRadio, refill };
}
