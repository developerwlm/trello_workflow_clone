import { Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { isSkylineTheme } from '../utils/boardThemes';
import SkylineBackdrop from './SkylineBackdrop';
import styles from './BoardTile.module.css';

export default function BoardTile({ board, onToggleStar }) {
  function handleStarClick(e) {
    e.preventDefault();
    e.stopPropagation();
    onToggleStar(board._id);
  }

  const bg = board.background || '#0079BF';

  return (
    <Link to={`/boards/${board._id}`} className={styles.tile}>
      <div className={styles.cover} style={{ background: bg }}>
        {isSkylineTheme(bg) && <SkylineBackdrop compact />}
        {board.isTemplate && <span className={styles.templatePill}>TEMPLATE</span>}
        <button
          type="button"
          className={`${styles.starBtn} ${board.isStarred ? styles.starBtnActive : ''}`}
          onClick={handleStarClick}
          aria-label={board.isStarred ? `Unstar ${board.title}` : `Star ${board.title}`}
          aria-pressed={Boolean(board.isStarred)}
        >
          <Star
            size={15}
            fill={board.isStarred ? '#FFFFFF' : 'none'}
            strokeWidth={2}
          />
        </button>
      </div>
      <div className={styles.footer}>
        <h3 className={styles.title}>{board.title}</h3>
      </div>
    </Link>
  );
}
