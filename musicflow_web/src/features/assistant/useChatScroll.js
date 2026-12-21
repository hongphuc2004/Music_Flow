import { useLayoutEffect, useRef } from 'react';

export default function useChatScroll(conversationId, messages, visible) {
  const containerRef = useRef(null);
  const contentRef = useRef(null);
  const following = useRef(true);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!visible || !container || !content || !messages.length) {
      previous.current = null;
      return;
    }

    const last = messages.at(-1);
    const prior = previous.current;
    // Reopening a thread or sending a prompt resumes following the latest message.
    // An incoming reply should not pull someone away from older messages.
    if (!prior || prior.conversationId !== conversationId || last.role === 'user'
        || prior.lastId === last._id) {
      following.current = true;
    }
    previous.current = { conversationId, lastId: last._id };

    const align = () => {
      if (following.current) container.scrollTop = container.scrollHeight;
    };
    const onScroll = () => {
      following.current = container.scrollHeight - container.clientHeight - container.scrollTop <= 32;
    };
    align();
    container.addEventListener('scroll', onScroll, { passive: true });
    // Images, playlist cards and panel resizing can change the layout after render.
    const observer = new ResizeObserver(align);
    observer.observe(content, { box: 'border-box' });
    observer.observe(container);
    return () => {
      observer.disconnect();
      container.removeEventListener('scroll', onScroll);
    };
  }, [conversationId, messages, visible]);

  return { containerRef, contentRef };
}
