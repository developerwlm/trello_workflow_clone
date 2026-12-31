import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Pin,
  Search,
  Star,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { isSkylineTheme } from '../utils/boardThemes';
import SkylineBackdrop from './SkylineBackdrop';
import styles from './SwitchBoardsModal.module.css';

function SwitchBoardCard({ board, isCurrent, viewStyle, onToggleStar, onSelect }) {
  const bg = board.background || '#0079BF';

  if (viewStyle === 'list') {
    return (
      <div className={`${styles.listRow} ${isCurrent ? styles.listRowCurrent : ''}`}>
        <Link to={`/boards/${board._id}`} className={styles.listLink} onClick={onSelect}>
          <span className={styles.listSwatch} style={{ background: bg }}>
            {isSkylineTheme(bg) && <SkylineBackdrop compact />}
          </span>
          <span className={styles.listTitle}>{board.title}</span>
        </Link>
        <button
          type="button"
          className={`${styles.starBtnList} ${board.isStarred ? styles.starBtnActive : ''}`}
          aria-label={board.isStarred ? `Unstar ${board.title}` : `Star ${board.title}`}
          onClick={() => onToggleStar(board._id)}
        >
          <Star size={14} fill={board.isStarred ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  }

  return (
    <Link
      to={`/boards/${board._id}`}
      className={`${styles.card} ${isCurrent ? styles.cardCurrent : ''}`}
      onClick={onSelect}
    >
      <div className={styles.cardCover} style={{ background: bg }}>
        {isSkylineTheme(bg) && <SkylineBackdrop compact />}
        <button
          type="button"
          className={`${styles.starBtn} ${board.isStarred ? styles.starBtnActive : ''}`}
          aria-label={board.isStarred ? `Unstar ${board.title}` : `Star ${board.title}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleStar(board._id);
          }}
        >
          <Star size={13} fill={board.isStarred ? '#FFFFFF' : 'none'} />
        </button>
      </div>
      <div className={styles.cardFooter}>
        <span className={styles.cardTitle}>{board.title}</span>
      </div>
    </Link>
  );
}

export default function SwitchBoardsModal({
  isOpen,
  boards = [],
  currentBoardId,
  onClose,
  onToggleStar,
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all'); // 'all' | 'workspace'
  const [viewStyle, setViewStyle] = useState('grid'); // 'grid' | 'list'
  const [pinned, setPinned] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(true);

  const currentBoard = useMemo(
    () => boards.find((b) => b._id === currentBoardId) || null,
    [boards, currentBoardId]
  );

  const currentWsId = useMemo(() => {
    const ws = currentBoard?.workspace;
    return typeof ws === 'string' ? ws : ws?._id || '';
  }, [currentBoard]);

  const currentWsName = useMemo(() => {
    const ws = currentBoard?.workspace;
    return (typeof ws === 'object' && ws?.name) || 'Current Workspace';
  }, [currentBoard]);

  const filteredBoards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return boards.filter((b) => {
      if (scope === 'workspace' && currentWsId) {
        const bWsId = typeof b.workspace === 'string' ? b.workspace : b.workspace?._id || '';
        if (bWsId !== currentWsId) return false;
      }
      if (q && !b.title?.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [boards, query, scope, currentWsId]);

  const starredBoards = useMemo(
    () => filteredBoards.filter((b) => b.isStarred),
    [filteredBoards]
  );

  const recentBoards = useMemo(
    () =>
      [...filteredBoards]
        .filter((b) => b.lastViewedAt)
        .sort((a, b) => new Date(b.lastViewedAt) - new Date(a.lastViewedAt))
        .slice(0, 4),
    [filteredBoards]
  );

  if (!isOpen) return null;

  function handleSelectBoard() {
    if (!pinned) {
      onClose();
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className={styles.panel} role="dialog" aria-modal="true" aria-label="Switch boards">
        <div className={styles.topSearchRow}>
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search your boards"
              aria-label="Search your boards"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </div>

          <button
            type="button"
            className={`${styles.toolBtn} ${viewStyle === 'list' ? styles.toolBtnActive : ''}`}
            aria-label={viewStyle === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            title={viewStyle === 'grid' ? 'List view' : 'Grid view'}
            onClick={() => setViewStyle((p) => (p === 'grid' ? 'list' : 'grid'))}
          >
            {viewStyle === 'grid' ? <List size={15} /> : <LayoutGrid size={15} />}
          </button>

          <button
            type="button"
            className={`${styles.toolBtn} ${pinned ? styles.toolBtnActive : ''}`}
            aria-label={pinned ? 'Unpin switch boards panel' : 'Pin switch boards panel'}
            aria-pressed={pinned}
            title={pinned ? 'Pinned open' : 'Keep open when switching'}
            onClick={() => setPinned((p) => !p)}
          >
            <Pin size={15} />
          </button>
        </div>

        <div className={styles.chipRow}>
          <button
            type="button"
            className={`${styles.filterChip} ${scope === 'all' ? styles.filterChipActive : ''}`}
            onClick={() => setScope('all')}
          >
            All
          </button>
          <button
            type="button"
            className={`${styles.filterChip} ${
              scope === 'workspace' ? styles.filterChipActive : ''
            }`}
            onClick={() => setScope('workspace')}
          >
            {currentWsName}
          </button>
        </div>

        <div className={styles.scrollBody}>
          {filteredBoards.length === 0 ? (
            <div className={styles.emptyState}>
              No boards match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {scope === 'all' && starredBoards.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionHeading}>
                    <Star size={14} aria-hidden="true" />
                    <span>Starred</span>
                  </div>
                  <div className={viewStyle === 'grid' ? styles.cardsGrid : styles.cardsList}>
                    {starredBoards.map((b) => (
                      <SwitchBoardCard
                        key={b._id}
                        board={b}
                        isCurrent={b._id === currentBoardId}
                        viewStyle={viewStyle}
                        onToggleStar={onToggleStar}
                        onSelect={handleSelectBoard}
                      />
                    ))}
                  </div>
                </div>
              )}

              {scope === 'all' && recentBoards.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionHeading}>
                    <Clock size={14} aria-hidden="true" />
                    <span>Recent</span>
                  </div>
                  <div className={viewStyle === 'grid' ? styles.cardsGrid : styles.cardsList}>
                    {recentBoards.map((b) => (
                      <SwitchBoardCard
                        key={b._id}
                        board={b}
                        isCurrent={b._id === currentBoardId}
                        viewStyle={viewStyle}
                        onToggleStar={onToggleStar}
                        onSelect={handleSelectBoard}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className={styles.section}>
                <button
                  type="button"
                  className={styles.workspaceCollapseBtn}
                  aria-expanded={workspaceOpen}
                  onClick={() => setWorkspaceOpen((p) => !p)}
                >
                  {workspaceOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span>{scope === 'workspace' ? currentWsName : 'All Boards'}</span>
                </button>

                {workspaceOpen && (
                  <div className={viewStyle === 'grid' ? styles.cardsGrid : styles.cardsList}>
                    {filteredBoards.map((b) => (
                      <SwitchBoardCard
                        key={b._id}
                        board={b}
                        isCurrent={b._id === currentBoardId}
                        viewStyle={viewStyle}
                        onToggleStar={onToggleStar}
                        onSelect={handleSelectBoard}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
