import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { getInitials } from '../utils/boardThemes';
import {
  formatShortDueDate,
  getChecklistProgress,
  getDueStatus,
  LABEL_COLORS,
  LABEL_COLOR_MAP,
} from '../utils/cardHelpers';
import styles from './BoardAlternateViews.module.css';

function startOfDayMs(dateInput) {
  const d = new Date(dateInput);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function VerticalColumnChart({ title, items }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const rawMax = Math.max(0, ...items.map((item) => item.count));
  const step = Math.max(1, Math.ceil(rawMax / 4));
  const maxTick = step * 4;
  const ticks = [maxTick, step * 3, step * 2, step, 0];

  return (
    <div className={styles.chartCard}>
      <div className={styles.chartCardHeader}>
        <h3 className={styles.chartTitle}>{title}</h3>
        <span className={styles.chartMenuIcon} aria-hidden="true">
          <MoreHorizontal size={15} />
        </span>
      </div>

      <div className={styles.vChartShell}>
        <div className={styles.vChartYAxis} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className={styles.vChartYTick}>
              {t}
            </span>
          ))}
        </div>

        <div className={styles.vChartPlotArea}>
          <div className={styles.vChartGridLines} aria-hidden="true">
            {ticks.map((t) => (
              <div key={t} className={styles.vChartGridLine} />
            ))}
          </div>

          <div className={styles.vChartCols}>
            {items.map((item, idx) => {
              const heightPct = maxTick > 0 ? (item.count / maxTick) * 100 : 0;
              const isHovered = hoveredIdx === idx;
              return (
                <div
                  key={item.key || item.label}
                  className={styles.vChartColSlot}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  title={`${item.label}: ${item.count} card${item.count === 1 ? '' : 's'}`}
                >
                  {isHovered && (
                    <div className={styles.vChartTooltip} role="status">
                      <div className={styles.vChartTooltipTitle}>{item.label}</div>
                      <div className={styles.vChartTooltipCount}>
                        {item.count} card{item.count === 1 ? '' : 's'}
                      </div>
                    </div>
                  )}
                  <div className={styles.vChartBarRegion}>
                    <div
                      className={styles.vChartBar}
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: item.color || 'var(--tb-text-strong)',
                      }}
                    />
                  </div>
                  <span className={styles.vChartXLabel}>{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function BoardAlternateViews({
  viewMode, // 'table' | 'calendar' | 'dashboard' | 'timeline'
  board,
  lists,
  cards,
  onOpenCard,
  onToggleCardCompleted,
  onMoveCardToList,
  onCloseView,
}) {
  const listMap = useMemo(() => new Map(lists.map((l) => [l._id, l])), [lists]);

  // --- TABLE STATE ---
  const [sortBy, setSortBy] = useState('position'); // 'title' | 'list' | 'dueDate' | 'status' | 'position'
  const [sortAsc, setSortAsc] = useState(true);

  const sortedTableCards = useMemo(() => {
    const arr = [...cards];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'title') {
        cmp = (a.title || '').localeCompare(b.title || '');
      } else if (sortBy === 'list') {
        const la = listMap.get(a.list)?.title || '';
        const lb = listMap.get(b.list)?.title || '';
        cmp = la.localeCompare(lb);
      } else if (sortBy === 'dueDate') {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        cmp = da - db;
      } else if (sortBy === 'status') {
        cmp = Number(Boolean(a.isCompleted)) - Number(Boolean(b.isCompleted));
      } else {
        const la = listMap.get(a.list)?.position || 0;
        const lb = listMap.get(b.list)?.position || 0;
        cmp = la !== lb ? la - lb : (a.position || 0) - (b.position || 0);
      }
      return sortAsc ? cmp : -cmp;
    });
    return arr;
  }, [cards, sortBy, sortAsc, listMap]);

  function toggleSort(col) {
    if (sortBy === col) {
      setSortAsc((p) => !p);
    } else {
      setSortBy(col);
      setSortAsc(true);
    }
  }

  // --- CALENDAR STATE ---
  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const calendarCells = useMemo(() => {
    const year = calCursor.getFullYear();
    const month = calCursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay(); // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cardsByDay = new Map();
    for (const c of cards) {
      if (!c.dueDate) continue;
      const key = startOfDayMs(c.dueDate);
      if (!cardsByDay.has(key)) cardsByDay.set(key, []);
      cardsByDay.get(key).push(c);
    }

    const cells = [];
    for (let i = 0; i < totalCells; i += 1) {
      const cellDate = new Date(year, month, 1 - startOffset + i);
      const dayKey = cellDate.getTime();
      cells.push({
        date: cellDate,
        inMonth: cellDate.getMonth() === month,
        isToday: dayKey === startOfDayMs(Date.now()),
        dayCards: cardsByDay.get(dayKey) || [],
      });
    }
    return cells;
  }, [calCursor, cards]);

  const unscheduledCards = useMemo(() => cards.filter((c) => !c.dueDate), [cards]);

  // --- DASHBOARD STATS ---
  const dashboardStats = useMemo(() => {
    const totalCards = cards.length;
    const completedCards = cards.filter((c) => c.isCompleted).length;
    let overdueCount = 0;
    let dueSoonCount = 0;
    let upcomingCount = 0;
    let noDueCount = 0;
    let totalCheckItems = 0;
    let doneCheckItems = 0;

    for (const c of cards) {
      const status = getDueStatus(c.dueDate, c.isCompleted);
      if (status === 'overdue') overdueCount += 1;
      else if (status === 'due_soon') dueSoonCount += 1;
      else if (status === 'upcoming') upcomingCount += 1;
      else if (!c.dueDate) noDueCount += 1;

      const prog = getChecklistProgress(c.checklist);
      totalCheckItems += prog.total;
      doneCheckItems += prog.completed;
    }

    const byList = lists.map((l) => ({
      id: l._id,
      title: l.title,
      count: cards.filter((c) => c.list === l._id).length,
    }));

    const byLabel = LABEL_COLORS.map((color) => {
      const custom = (board.labels || []).find((l) => l.color === color)?.name;
      const meta = LABEL_COLOR_MAP[color];
      return {
        color,
        name: custom || meta.defaultName,
        bg: meta.bg,
        count: cards.filter((c) => (c.labels || []).some((cl) => cl.color === color)).length,
      };
    });

    const byMember = (board.members || []).map((m) => {
      const u = m.user || {};
      return {
        id: u._id,
        name: u.name || 'Member',
        count: cards.filter((c) => (c.members || []).some((cm) => cm._id === u._id)).length,
      };
    });

    const maxListCount = Math.max(1, ...byList.map((x) => x.count));
    const maxLabelCount = Math.max(1, ...byLabel.map((x) => x.count));
    const maxMemberCount = Math.max(1, ...byMember.map((x) => x.count));

    return {
      totalCards,
      completedCards,
      overdueCount,
      dueSoonCount,
      upcomingCount,
      noDueCount,
      totalCheckItems,
      doneCheckItems,
      byList,
      byLabel,
      byMember,
      maxListCount,
      maxLabelCount,
      maxMemberCount,
    };
  }, [cards, lists, board]);

  // --- TIMELINE STATE ---
  const [timelineStart, setTimelineStart] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3);
  });

  const timelineDays = useMemo(() => {
    const days = [];
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(
        timelineStart.getFullYear(),
        timelineStart.getMonth(),
        timelineStart.getDate() + i
      );
      days.push({
        date: d,
        ms: d.getTime(),
        isToday: d.getTime() === startOfDayMs(Date.now()),
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
      });
    }
    return days;
  }, [timelineStart]);

  if (viewMode === 'table') {
    return (
      <div className={styles.viewShell}>
        <div className={styles.viewPanel}>
          <div className={styles.viewTopBar}>
            <h2 className={styles.viewTitle}>Table view ({sortedTableCards.length} cards)</h2>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>
                    <button
                      type="button"
                      className={styles.sortHeaderBtn}
                      onClick={() => toggleSort('title')}
                    >
                      <span>Card</span>
                      <ArrowUpDown size={13} />
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className={styles.sortHeaderBtn}
                      onClick={() => toggleSort('list')}
                    >
                      <span>List</span>
                      <ArrowUpDown size={13} />
                    </button>
                  </th>
                  <th>Labels</th>
                  <th>Members</th>
                  <th>
                    <button
                      type="button"
                      className={styles.sortHeaderBtn}
                      onClick={() => toggleSort('dueDate')}
                    >
                      <span>Due date</span>
                      <ArrowUpDown size={13} />
                    </button>
                  </th>
                  <th>
                    <button
                      type="button"
                      className={styles.sortHeaderBtn}
                      onClick={() => toggleSort('status')}
                    >
                      <span>Status</span>
                      <ArrowUpDown size={13} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedTableCards.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.emptyCell}>
                      No cards match the active filters.
                    </td>
                  </tr>
                ) : (
                  sortedTableCards.map((card) => {
                    const dueStatus = getDueStatus(card.dueDate, card.isCompleted);
                    return (
                      <tr key={card._id}>
                        <td>
                          <button
                            type="button"
                            className={styles.cardTitleLink}
                            onClick={() => onOpenCard(card)}
                          >
                            {card.title}
                          </button>
                        </td>
                        <td>
                          <select
                            className={styles.inlineSelect}
                            aria-label={`List for ${card.title}`}
                            value={card.list}
                            onChange={(e) => onMoveCardToList(card._id, e.target.value)}
                          >
                            {lists.map((l) => (
                              <option key={l._id} value={l._id}>
                                {l.title}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <div className={styles.labelBadges}>
                            {(card.labels || []).map((l, i) => {
                              const meta = LABEL_COLOR_MAP[l.color] || LABEL_COLOR_MAP.blue;
                              return (
                                <span
                                  key={`${l.color}-${i}`}
                                  className={styles.tableLabelChip}
                                  style={{ backgroundColor: meta.bg, color: meta.text }}
                                >
                                  {l.name || meta.defaultName}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td>
                          <div className={styles.tableMembers}>
                            {(card.members || []).map((m) => (
                              <span key={m._id} className={styles.memberCircle} title={m.name}>
                                {getInitials(m.name)}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td>
                          {card.dueDate ? (
                            <span
                              className={`${styles.dueTag} ${
                                dueStatus === 'overdue'
                                  ? styles.dueOverdue
                                  : dueStatus === 'due_soon'
                                    ? styles.dueSoon
                                    : dueStatus === 'completed'
                                      ? styles.dueDone
                                      : ''
                              }`}
                            >
                              <Clock size={12} />
                              <span>{formatShortDueDate(card.dueDate)}</span>
                            </span>
                          ) : (
                            <span className={styles.mutedDash}>&mdash;</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`${styles.statusBtn} ${
                              card.isCompleted ? styles.statusBtnDone : ''
                            }`}
                            onClick={() => onToggleCardCompleted(card)}
                          >
                            {card.isCompleted ? (
                              <>
                                <Check size={12} />
                                <span>Complete</span>
                              </>
                            ) : (
                              <span>Open</span>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === 'calendar') {
    const monthLabel = calCursor.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });

    return (
      <div className={styles.viewShell}>
        <div className={styles.viewPanel}>
          <div className={styles.viewTopBar}>
            <div className={styles.calNav}>
              <h2 className={styles.viewTitle}>
                <CalendarIcon size={17} style={{ verticalAlign: 'middle', marginRight: 8 }} />
                {monthLabel}
              </h2>
              <div className={styles.calButtons}>
                <button
                  type="button"
                  className={styles.navPillBtn}
                  aria-label="Previous month"
                  onClick={() =>
                    setCalCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                  }
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className={styles.navPillBtn}
                  onClick={() => {
                    const now = new Date();
                    setCalCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={styles.navPillBtn}
                  aria-label="Next month"
                  onClick={() =>
                    setCalCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                  }
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
            <span className={styles.metaText}>
              {cards.length - unscheduledCards.length} scheduled · {unscheduledCards.length} unscheduled
            </span>
          </div>

          <div className={styles.calScrollWrap}>
            <div className={styles.calWeekdays}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className={styles.calWeekday}>
                  {d}
                </div>
              ))}
            </div>

            <div className={styles.calGrid}>
              {calendarCells.map((cell) => (
                <div
                  key={cell.date.toISOString()}
                  className={`${styles.calCell} ${!cell.inMonth ? styles.calCellMuted : ''} ${
                    cell.isToday ? styles.calCellToday : ''
                  }`}
                >
                  <div className={styles.calDayNum}>{cell.date.getDate()}</div>
                  <div className={styles.calCardStack}>
                    {cell.dayCards.map((c) => {
                      const status = getDueStatus(c.dueDate, c.isCompleted);
                      const firstLabel = c.labels?.[0];
                      const accentColor = firstLabel
                        ? LABEL_COLOR_MAP[firstLabel.color]?.bg
                        : status === 'overdue'
                          ? '#F87168'
                          : status === 'completed'
                            ? '#4BCE97'
                            : '#579DFF';
                      return (
                        <button
                          key={c._id}
                          type="button"
                          className={styles.calCardPill}
                          onClick={() => onOpenCard(c)}
                          title={c.title}
                        >
                          <span
                            className={styles.calCardDot}
                            style={{ backgroundColor: accentColor }}
                            aria-hidden="true"
                          />
                          <span
                            className={`${styles.calCardText} ${
                              c.isCompleted ? styles.completedStrike : ''
                            }`}
                          >
                            {c.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {unscheduledCards.length > 0 && (
            <div className={styles.unscheduledTray}>
              <div className={styles.trayHeading}>
                Unscheduled cards ({unscheduledCards.length}) — click to set a due date
              </div>
              <div className={styles.trayChips}>
                {unscheduledCards.slice(0, 14).map((c) => (
                  <button
                    key={c._id}
                    type="button"
                    className={styles.trayChip}
                    onClick={() => onOpenCard(c)}
                  >
                    {c.title}
                  </button>
                ))}
                {unscheduledCards.length > 14 && (
                  <span className={styles.metaText} style={{ alignSelf: 'center', paddingLeft: 4 }}>
                    +{unscheduledCards.length - 14} more
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (viewMode === 'dashboard') {
    const checkPct =
      dashboardStats.totalCheckItems === 0
        ? 0
        : Math.round((dashboardStats.doneCheckItems / dashboardStats.totalCheckItems) * 100);

    const listChartItems = dashboardStats.byList.map((row) => ({
      key: row.id,
      label: row.title,
      count: row.count,
      color: '#D8DCE3',
    }));

    const dueDateChartItems = [
      { key: 'completed', label: 'Complete', count: dashboardStats.completedCards, color: '#4BCE97' },
      { key: 'due_soon', label: 'Due soon', count: dashboardStats.dueSoonCount, color: '#E2B203' },
      { key: 'due_later', label: 'Due later', count: dashboardStats.upcomingCount, color: '#579DFF' },
      { key: 'overdue', label: 'Overdue', count: dashboardStats.overdueCount, color: '#F87168' },
      { key: 'no_due', label: 'No due date', count: dashboardStats.noDueCount, color: '#8C9BAB' },
    ];

    const labelChartItems = dashboardStats.byLabel.map((row) => ({
      key: row.color,
      label: row.name,
      count: row.count,
      color: row.bg,
    }));

    const memberChartItems = dashboardStats.byMember.map((row) => ({
      key: row.id,
      label: row.name,
      count: row.count,
      color: '#579DFF',
    }));

    return (
      <div className={styles.viewShell}>
        <div className={styles.viewPanel}>
          <div className={styles.viewTopBar}>
            <h2 className={styles.viewTitle}>Dashboard — {board.title}</h2>
            {onCloseView && (
              <button
                type="button"
                className={styles.closeViewBtn}
                onClick={onCloseView}
                aria-label="Close dashboard view"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className={styles.chartsGrid}>
            <VerticalColumnChart title="Cards per list" items={listChartItems} />
            <VerticalColumnChart title="Cards per due date" items={dueDateChartItems} />
            <VerticalColumnChart title="Cards per label" items={labelChartItems} />
            <VerticalColumnChart title="Cards per member" items={memberChartItems} />
          </div>

          <div className={styles.kpiRow} style={{ marginTop: 16, marginBottom: 0 }}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>Total cards</div>
              <div className={styles.kpiValue}>{dashboardStats.totalCards}</div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>Completed</div>
              <div className={styles.kpiValue} style={{ color: 'var(--tb-success)' }}>
                {dashboardStats.completedCards}
              </div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>Overdue / Due soon</div>
              <div className={styles.kpiValue} style={{ color: 'var(--tb-warning)' }}>
                {dashboardStats.overdueCount + dashboardStats.dueSoonCount}
              </div>
            </div>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>Checklist items done</div>
              <div className={styles.kpiValue}>{checkPct}%</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // TIMELINE VIEW
  const winStartMs = timelineDays[0].ms;
  const winEndMs = timelineDays[timelineDays.length - 1].ms + 24 * 60 * 60 * 1000;
  const totalSpanMs = winEndMs - winStartMs;

  return (
    <div className={styles.viewShell}>
      <div className={styles.viewPanel}>
        <div className={styles.viewTopBar}>
          <div className={styles.calNav}>
            <h2 className={styles.viewTitle}>Timeline (14-day schedule)</h2>
            <div className={styles.calButtons}>
              <button
                type="button"
                className={styles.navPillBtn}
                onClick={() =>
                  setTimelineStart(
                    (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)
                  )
                }
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className={styles.navPillBtn}
                onClick={() => {
                  const now = new Date();
                  setTimelineStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3));
                }}
              >
                Today
              </button>
              <button
                type="button"
                className={styles.navPillBtn}
                onClick={() =>
                  setTimelineStart(
                    (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)
                  )
                }
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className={styles.timelineWrap}>
          <div className={styles.timelineHeader}>
            <div className={styles.timelineLaneCol}>List</div>
            <div className={styles.timelineDaysGrid}>
              {timelineDays.map((d) => (
                <div
                  key={d.ms}
                  className={`${styles.timelineDayHead} ${
                    d.isToday ? styles.timelineDayToday : ''
                  }`}
                >
                  <span>{d.weekday}</span>
                  <strong>{d.label}</strong>
                </div>
              ))}
            </div>
          </div>

          {lists.map((list) => {
            const listCards = cards.filter((c) => c.list === list._id);
            const scheduled = listCards.filter((c) => Boolean(c.dueDate));
            const unscheduled = listCards.filter((c) => !c.dueDate);

            return (
              <div key={list._id} className={styles.timelineRow}>
                <div className={styles.timelineLaneCol}>
                  <div className={styles.timelineLaneTitle}>{list.title}</div>
                  <div className={styles.timelineLaneMeta}>
                    {listCards.length} card(s)
                  </div>
                </div>

                <div className={styles.timelineTrackArea}>
                  {scheduled.map((c) => {
                    const dueMs = startOfDayMs(c.dueDate) + 24 * 60 * 60 * 1000;
                    const createdMs = c.createdAt
                      ? startOfDayMs(c.createdAt)
                      : dueMs - 2 * 24 * 60 * 60 * 1000;
                    const barStart = Math.max(winStartMs, Math.min(createdMs, dueMs - 24 * 60 * 60 * 1000));
                    const barEnd = Math.min(winEndMs, dueMs);

                    if (barEnd <= winStartMs || barStart >= winEndMs) {
                      return null;
                    }

                    const leftPct = ((barStart - winStartMs) / totalSpanMs) * 100;
                    const widthPct = Math.max(7.14, ((barEnd - barStart) / totalSpanMs) * 100);
                    const status = getDueStatus(c.dueDate, c.isCompleted);

                    return (
                      <div key={c._id} className={styles.timelineBarRow}>
                        <button
                          type="button"
                          className={`${styles.timelineBar} ${
                            status === 'overdue'
                              ? styles.dueOverdue
                              : status === 'completed'
                                ? styles.dueDone
                                : ''
                          }`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          onClick={() => onOpenCard(c)}
                          title={`${c.title} (Due ${formatShortDueDate(c.dueDate)})`}
                        >
                          {c.title}
                        </button>
                      </div>
                    );
                  })}

                  {unscheduled.length > 0 && (
                    <div className={styles.timelineUnscheduled}>
                      {unscheduled.map((c) => (
                        <button
                          key={c._id}
                          type="button"
                          className={styles.trayChip}
                          onClick={() => onOpenCard(c)}
                        >
                          {c.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {listCards.length === 0 && (
                    <div className={styles.timelineEmpty}>No cards</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
