import { useState, useEffect, useRef, useCallback, type CSSProperties, type MouseEventHandler, type ReactNode, type RefObject, type UIEvent } from 'react';
import { s } from '../uiScaling';
import { useEscapeToClose } from '../../hooks/useModalDismiss';

// `fetchPage` must stay the same function between renders
// x and y are relative to the window when 'fixed', and to the offset parent when 'absolute'
interface UserListUser {
  uid: string;
  username?: string | null;
}

// One page of users, plus the cursor for the next one (no cursor means it's the last page)
interface UserListPage<U, C> {
  users?: U[];
  nextCursor?: C | null;
}

interface UserListContextMenuProps<U extends UserListUser, C> {
  x: number;
  y: number;
  title?: string;
  emptyText?: string;
  // This is a method so a fetcher typed for its own cursor still fits where the cursor type is unknown
  fetchPage(cursor: C | null): Promise<UserListPage<U, C>>;
  onSelectUser: (user: U) => void;
  onClose: () => void;
  renderUser?: (user: U) => ReactNode;
  minWidth?: number;
  closeIgnoreRef?: RefObject<HTMLElement | null>;
  positionMode?: 'fixed' | 'absolute';
  scaled?: boolean;
}

function UserListContextMenu<U extends UserListUser, C>({ x, y, title, emptyText, fetchPage, onSelectUser, onClose, renderUser, minWidth = 160, closeIgnoreRef, positionMode = 'fixed', scaled = true }: UserListContextMenuProps<U, C>) {
  const [users, setUsers] = useState<U[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<C | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fetchingMoreRef = useRef(false);
  const sc = useCallback((value: number) => (scaled ? s(value) : value), [scaled]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setUsers([]);
    setNextCursor(null);
    fetchPage(null)
      .then(result => {
        if (cancelled) return;
        setUsers(result.users || []);
        setNextCursor(result.nextCursor || null);
        setLoading(false);
      })
      .catch(error => {
        console.error(error);
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [fetchPage]);

  useEffect(() => {
    const handleClose = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)
          && !(closeIgnoreRef?.current && closeIgnoreRef.current.contains(e.target as Node))) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClose);
    return () => document.removeEventListener('mousedown', handleClose);
  }, [onClose, closeIgnoreRef]);

  // Through the modal stack, so Escape closes the menu without also going back a screen
  useEscapeToClose(true, onClose);

  const handleScroll = useCallback((e: UIEvent<HTMLDivElement>) => {
    if (!nextCursor || loading || fetchingMoreRef.current) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight > sc(40)) return;

    fetchingMoreRef.current = true;
    setLoadingMore(true);
    fetchPage(nextCursor)
      .then(result => {
        setUsers(prev => {
          // Pages can shift between fetches, so drop any uids we've already shown
          const seen = new Set(prev.map(u => u.uid));
          return [...prev, ...(result.users || []).filter(u => !seen.has(u.uid))];
        });
        setNextCursor(result.nextCursor || null);
      })
      .catch(error => console.error(error))
      .finally(() => {
        fetchingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [nextCursor, loading, fetchPage, sc]);

  // Custom rows (renderUser) handle their own hover style
  const rowStyle: CSSProperties = renderUser
    ? { cursor: 'pointer', borderRadius: sc(3) }
    : { padding: `${sc(4)}px ${sc(8)}px`, fontSize: sc(14), color: 'white', cursor: 'pointer', borderRadius: sc(3) };
  const hoverProps: { onMouseEnter?: MouseEventHandler<HTMLDivElement>; onMouseLeave?: MouseEventHandler<HTMLDivElement> } = renderUser ? {} : {
    onMouseEnter: e => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)',
    onMouseLeave: e => e.currentTarget.style.backgroundColor = 'transparent',
  };

  return (
    <div
      ref={menuRef}
      onScroll={handleScroll}
      onClick={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
      style={{
        position: positionMode,
        left: x,
        top: y,
        backgroundColor: 'var(--bg-secondary)',
        border: '1px solid var(--border-primary)',
        borderRadius: sc(4),
        padding: sc(8),
        boxShadow: '0 4px 8px rgba(0, 0, 0, 0.3)',
        zIndex: 9999,
        minWidth: sc(minWidth),
        maxHeight: sc(300),
        overflowY: 'auto'
      }}
    >
      {title && (
        <div style={{ fontSize: sc(12), color: '#9ca3af', marginBottom: sc(6), fontWeight: 600 }}>
          {title}
        </div>
      )}
      {loading ? (
        <div style={{ color: '#9ca3af', fontSize: sc(14), padding: `${sc(4)}px 0` }}>Loading...</div>
      ) : users.length === 0 ? (
        <div style={{ color: '#9ca3af', fontSize: sc(14), padding: `${sc(4)}px 0` }}>{emptyText}</div>
      ) : (
        <>
          {users.map(u => (
            <div
              key={u.uid}
              onClick={() => { onClose(); onSelectUser(u); }}
              style={rowStyle}
              {...hoverProps}
            >
              {renderUser ? renderUser(u) : u.username}
            </div>
          ))}
          {loadingMore && (
            <div style={{ color: '#9ca3af', fontSize: sc(14), padding: `${sc(4)}px ${sc(8)}px` }}>Loading more...</div>
          )}
        </>
      )}
    </div>
  );
}

export default UserListContextMenu;
