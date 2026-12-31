import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  GalleryHorizontalEnd,
  Inbox,
  Plus,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import automationApi from '../api/automationApi';
import boardApi from '../api/boardApi';
import cardApi from '../api/cardApi';
import listApi from '../api/listApi';
import { getApiErrorMessage } from '../api/axios';
import AutomationModal from '../components/AutomationModal';
import BoardAlternateViews from '../components/BoardAlternateViews';
import BoardHeader from '../components/BoardHeader';
import BoardMenuDrawer from '../components/BoardMenuDrawer';
import { InboxPane, PlannerPane } from '../components/BoardSplitPanes';
import CardModal from '../components/CardModal';
import ListColumn from '../components/ListColumn';
import Navbar from '../components/Navbar';
import QuickCardEditor from '../components/QuickCardEditor';
import ShareModal from '../components/ShareModal';
import SkylineBackdrop from '../components/SkylineBackdrop';
import SwitchBoardsModal from '../components/SwitchBoardsModal';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import useBoardFilters from '../hooks/useBoardFilters';
import { isLightBoardBackground, isSkylineTheme } from '../utils/boardThemes';
import styles from './BoardViewPage.module.css';

const VALID_VIEWS = ['board', 'table', 'calendar', 'dashboard', 'timeline'];

export default function BoardViewPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { notifications, unreadCount, fetchNotifications, markAsRead, markAllRead } =
    useNotifications();
  const { user: currentUser } = useAuth();

  const [board, setBoard] = useState(null);
  const [lists, setLists] = useState([]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedCardId, setSelectedCardId] = useState(searchParams.get('card') || null);
  const [quickEditState, setQuickEditState] = useState(null); // { cardId, rect }
  const initialViewParam = searchParams.get('view');
  const [viewMode, setViewMode] = useState(
    VALID_VIEWS.includes(initialViewParam) ? initialViewParam : 'board'
  ); // 'board' | 'table' | 'calendar' | 'dashboard' | 'timeline'
  const [automationOpen, setAutomationOpen] = useState(false);
  const [automationPreset, setAutomationPreset] = useState(null);
  const [automationRules, setAutomationRules] = useState([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [labelsExpanded, setLabelsExpanded] = useState(false);

  const [pinnedListIds, setPinnedListIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`tb_pinned_lists_${id}`) || '[]');
    } catch {
      return [];
    }
  });
  const [watchedListIds, setWatchedListIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`tb_watched_lists_${id}`) || '[]');
    } catch {
      return [];
    }
  });

  const [showInboxPane, setShowInboxPane] = useState(false);
  const [showPlannerPane, setShowPlannerPane] = useState(false);
  const [showBoardPane, setShowBoardPane] = useState(true);
  const [switchBoardsOpen, setSwitchBoardsOpen] = useState(false);
  const [switchBoards, setSwitchBoards] = useState([]);

  const [addingList, setAddingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [creatingList, setCreatingList] = useState(false);
  const newListInputRef = useRef(null);
  const canvasElRef = useRef(null);
  const openedCardByHistoryRef = useRef(false);
  const panDragRef = useRef(null);
  const [isPanningCanvas, setIsPanningCanvas] = useState(false);
  const [canvasScroll, setCanvasScroll] = useState({ left: false, right: false });

  const {
    filters,
    hasActiveFilters,
    activeFilterCount,
    setKeyword,
    toggleBoolean,
    toggleArrayItem,
    clearFilters,
    matchesCard,
  } = useBoardFilters(currentUser?._id);

  const loadBoard = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setErrorMsg('');
      try {
        const [data, autoRes] = await Promise.all([
          boardApi.getBoardById(id),
          automationApi.getBoardAutomations(id).catch(() => ({ rules: [] })),
        ]);
        setBoard(data.board);
        setLists(data.lists || []);
        setCards(data.cards || []);
        setAutomationRules(autoRes?.rules || []);
      } catch (err) {
        if (!silent) {
          setErrorMsg(getApiErrorMessage(err, 'Unable to load board'));
        } else {
          toast.error(getApiErrorMessage(err, 'Unable to refresh board'));
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [id, toast]
  );

  useEffect(() => {
    loadBoard();
    setShowInboxPane(false);
    setShowPlannerPane(false);
    setShowBoardPane(true);
    setSwitchBoardsOpen(false);
    setQuickEditState(null);
    setAutomationPreset(null);
    try {
      setPinnedListIds(JSON.parse(localStorage.getItem(`tb_pinned_lists_${id}`) || '[]'));
      setWatchedListIds(JSON.parse(localStorage.getItem(`tb_watched_lists_${id}`) || '[]'));
    } catch {
      setPinnedListIds([]);
      setWatchedListIds([]);
    }
  }, [loadBoard, id]);

  useEffect(() => {
    if (addingList) {
      newListInputRef.current?.focus();
    }
  }, [addingList]);

  useEffect(() => {
    const cardParam = searchParams.get('card');
    setSelectedCardId(cardParam || null);

    const viewParam = searchParams.get('view');
    setViewMode(VALID_VIEWS.includes(viewParam) ? viewParam : 'board');
  }, [searchParams]);

  const updateCanvasScroll = useCallback(() => {
    const el = canvasElRef.current;
    if (!el) {
      setCanvasScroll((prev) =>
        prev.left || prev.right ? { left: false, right: false } : prev
      );
      return;
    }
    const nextLeft = el.scrollLeft > 6;
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 6;
    setCanvasScroll((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight }
    );
  }, []);

  useEffect(() => {
    if (loading || viewMode !== 'board' || !showBoardPane) {
      setCanvasScroll({ left: false, right: false });
      return undefined;
    }
    const el = canvasElRef.current;
    if (!el) return undefined;

    updateCanvasScroll();
    el.addEventListener('scroll', updateCanvasScroll, { passive: true });
    window.addEventListener('resize', updateCanvasScroll);

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateCanvasScroll);
      observer.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', updateCanvasScroll);
      window.removeEventListener('resize', updateCanvasScroll);
      observer?.disconnect();
    };
  }, [loading, viewMode, showBoardPane, lists.length, updateCanvasScroll]);

  useEffect(() => {
    if (!isPanningCanvas) return undefined;

    function handlePointerMove(e) {
      const drag = panDragRef.current;
      const el = canvasElRef.current;
      if (!drag || !el) return;
      el.scrollLeft = drag.startScrollLeft - (e.clientX - drag.startX);
    }

    function stopPan() {
      panDragRef.current = null;
      setIsPanningCanvas(false);
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopPan);
    window.addEventListener('pointercancel', stopPan);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopPan);
      window.removeEventListener('pointercancel', stopPan);
    };
  }, [isPanningCanvas]);

  function handleCanvasPointerDown(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const interactive = e.target.closest(
      'button, a, input, textarea, select, form, [role="dialog"], [role="menu"], [data-rfd-drag-handle-draggable-id], [data-rfd-draggable-id], [role="button"]'
    );
    if (interactive) return;
    const el = canvasElRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    panDragRef.current = {
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
    setIsPanningCanvas(true);
  }

  function handleScrollCanvas(delta) {
    canvasElRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  }

  function handleChangeViewMode(nextView) {
    const safeView = VALID_VIEWS.includes(nextView) ? nextView : 'board';
    setViewMode(safeView);
    const nextParams = new URLSearchParams(searchParams);
    if (safeView === 'board') {
      nextParams.delete('view');
    } else {
      nextParams.set('view', safeView);
    }
    setSearchParams(nextParams);
  }

  function handleHeaderBack() {
    if (viewMode !== 'board') {
      handleChangeViewMode('board');
      return;
    }
    if (window.history.state?.idx > 0) {
      navigate(-1);
      return;
    }
    navigate('/boards');
  }

  // Keyboard shortcuts: F -> Filter popover, Q -> Cards assigned to me
  useEffect(() => {
    function handleKeyDown(e) {
      if (currentUser?.preferences?.keyboardShortcutsEnabled === false) return;
      if (selectedCardId || quickEditState || automationOpen || shareOpen || menuOpen) return;

      const target = e.target;
      const isEditable =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFilterOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'q') {
        e.preventDefault();
        toggleBoolean('assignedToMe');
      } else if (e.key === 'Escape') {
        setFilterOpen(false);
        setSwitchBoardsOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleBoolean, selectedCardId, quickEditState, automationOpen, shareOpen, menuOpen, currentUser]);

  const cardsByList = useMemo(() => {
    const grouped = new Map();
    for (const list of lists) {
      grouped.set(list._id, []);
    }
    const sorted = [...cards].sort((a, b) => a.position - b.position);
    for (const card of sorted) {
      if (!grouped.has(card.list)) {
        grouped.set(card.list, []);
      }
      grouped.get(card.list).push(card);
    }
    return grouped;
  }, [lists, cards]);

  const filteredCount = useMemo(
    () => cards.filter((c) => matchesCard(c)).length,
    [cards, matchesCard]
  );

  async function handleTogglePane(pane) {
    setSwitchBoardsOpen(false);
    const isNarrow = typeof window !== 'undefined' && window.innerWidth < 960;

    if (isNarrow) {
      setShowInboxPane(pane === 'inbox');
      setShowPlannerPane(pane === 'planner');
      setShowBoardPane(pane === 'board');
      if (pane === 'inbox') fetchNotifications(false);
      return;
    }

    if (pane === 'inbox') {
      const next = !showInboxPane;
      if (!next && !showPlannerPane && !showBoardPane) return;
      setShowInboxPane(next);
      if (next) fetchNotifications(false);
    } else if (pane === 'planner') {
      const next = !showPlannerPane;
      if (!next && !showInboxPane && !showBoardPane) return;
      setShowPlannerPane(next);
    } else if (pane === 'board') {
      const next = !showBoardPane;
      if (!next && !showInboxPane && !showPlannerPane) return;
      setShowBoardPane(next);
    }
  }

  async function handleToggleSwitchBoards() {
    const next = !switchBoardsOpen;
    setSwitchBoardsOpen(next);
    if (next) {
      try {
        const list = await boardApi.getBoards({ archived: 'false' });
        setSwitchBoards(list);
      } catch {
        setSwitchBoards([]);
      }
    }
  }

  async function handleSwitchBoardToggleStar(targetBoardId) {
    setSwitchBoards((prev) =>
      prev.map((b) => (b._id === targetBoardId ? { ...b, isStarred: !b.isStarred } : b))
    );
    if (targetBoardId === board?._id) {
      setBoard((prev) => (prev ? { ...prev, isStarred: !prev.isStarred } : prev));
    }
    try {
      const res = await boardApi.toggleStarBoard(targetBoardId);
      setSwitchBoards((prev) =>
        prev.map((b) => (b._id === targetBoardId ? { ...b, isStarred: res.isStarred } : b))
      );
      if (targetBoardId === board?._id) {
        setBoard((prev) => (prev ? { ...prev, isStarred: res.isStarred } : prev));
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update star status'));
    }
  }

  async function handleRenameBoard(newTitle) {
    try {
      const updated = await boardApi.updateBoard(board._id, { title: newTitle });
      setBoard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to rename board'));
    }
  }

  async function handleToggleStar() {
    try {
      const res = await boardApi.toggleStarBoard(board._id);
      setBoard((prev) => ({ ...prev, isStarred: res.isStarred }));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update star status'));
    }
  }

  async function handleChangeBackground(background) {
    try {
      const updated = await boardApi.updateBoard(board._id, { background });
      setBoard(updated);
      toast.success('Board background updated');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update background'));
    }
  }

  async function handleArchiveBoard() {
    try {
      await boardApi.updateBoard(board._id, { isArchived: true });
      toast.info(`Closed board "${board.title}"`);
      navigate('/boards');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to close board'));
    }
  }

  async function handleDeleteBoard() {
    try {
      await boardApi.deleteBoard(board._id);
      toast.success(`Permanently deleted "${board.title}"`);
      navigate('/boards');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete board'));
    }
  }

  async function handleCreateList(e) {
    e.preventDefault();
    const trimmed = newListTitle.trim();
    if (!trimmed || creatingList) return;

    setCreatingList(true);
    try {
      const created = await listApi.createList({ boardId: board._id, title: trimmed });
      setLists((prev) => [...prev, created]);
      setNewListTitle('');
      newListInputRef.current?.focus();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create list'));
    } finally {
      setCreatingList(false);
    }
  }

  async function handleRenameList(listId, title) {
    try {
      const updated = await listApi.updateList(listId, { title });
      setLists((prev) => prev.map((l) => (l._id === listId ? updated : l)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not rename list'));
    }
  }

  async function handleChangeListColor(listId, color) {
    setLists((prev) => prev.map((l) => (l._id === listId ? { ...l, color } : l)));
    try {
      const updated = await listApi.updateList(listId, { color });
      setLists((prev) => prev.map((l) => (l._id === listId ? updated : l)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update list color'));
      loadBoard();
    }
  }

  async function handleToggleCollapse(listId, isCollapsed) {
    setLists((prev) =>
      prev.map((l) => (l._id === listId ? { ...l, isCollapsed } : l))
    );
    try {
      const updated = await listApi.updateList(listId, { isCollapsed });
      setLists((prev) => prev.map((l) => (l._id === listId ? updated : l)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update list state'));
      loadBoard();
    }
  }

  async function handleArchiveList(listId) {
    try {
      await listApi.updateList(listId, { isArchived: true });
      setLists((prev) => prev.filter((l) => l._id !== listId));
      toast.info('List archived');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not archive list'));
    }
  }

  async function handleReorderList(listId, targetIndex) {
    const previousLists = lists;
    const currentIndex = lists.findIndex((l) => l._id === listId);
    if (currentIndex === -1 || currentIndex === targetIndex) return;

    const reordered = [...lists];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, moved);
    setLists(reordered);

    try {
      const res = await listApi.reorderList(listId, targetIndex);
      if (res.lists) {
        setLists(res.lists);
      }
    } catch (err) {
      setLists(previousLists);
      toast.error(getApiErrorMessage(err, 'Could not reorder list'));
    }
  }

  async function handleCreateCard(listId, cardPayload) {
    const payload =
      typeof cardPayload === 'string'
        ? { listId, title: cardPayload }
        : { listId, ...cardPayload };
    try {
      const created = await cardApi.createCard(payload);
      setCards((prev) => [...prev, created]);
      fetchNotifications();
      if (watchedListIds.includes(listId)) {
        const listTitle = lists.find((l) => l._id === listId)?.title || 'watched list';
        toast.info(`New card added to "${listTitle}"`);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create card'));
      throw err;
    }
  }

  async function handleCopyList(sourceList, newTitle) {
    try {
      let newList = await listApi.createList({ boardId: board._id, title: newTitle });
      if (sourceList.color && sourceList.color !== 'default') {
        newList = await listApi.updateList(newList._id, { color: sourceList.color });
      }
      setLists((prev) => [...prev, newList]);

      const sourceCards = cardsByList.get(sourceList._id) || [];
      const createdCopies = [];
      for (const c of sourceCards) {
        const copied = await cardApi.createCard({
          listId: newList._id,
          title: c.title,
          description: c.description || '',
          labels: c.labels || [],
          coverColor: c.coverColor || null,
          checklist: c.checklist
            ? {
                title: c.checklist.title,
                items: (c.checklist.items || []).map((i) => ({
                  text: i.text,
                  completed: Boolean(i.completed),
                })),
              }
            : null,
        });
        createdCopies.push(copied);
      }
      if (createdCopies.length > 0) {
        setCards((prev) => [...prev, ...createdCopies]);
      }
      toast.success(`Copied "${sourceList.title}" with ${createdCopies.length} card(s)`);
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not copy list'));
    }
  }

  async function handleMoveAllCards(sourceListId, targetListId) {
    const sourceCards = [...(cardsByList.get(sourceListId) || [])];
    if (sourceCards.length === 0) return;

    try {
      let targetCount = (cardsByList.get(targetListId) || []).length;
      for (const c of sourceCards) {
        await cardApi.moveCard(c._id, {
          targetListId,
          targetIndex: targetCount,
        });
        targetCount += 1;
      }
      const refreshedCards = await cardApi.getBoardCards(board._id);
      setCards(refreshedCards);
      const targetName = lists.find((l) => l._id === targetListId)?.title || 'target list';
      toast.success(`Moved ${sourceCards.length} card(s) to "${targetName}"`);
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not move all cards'));
      loadBoard();
    }
  }

  async function handleSortListCards(listId, mode) {
    const listCards = [...(cardsByList.get(listId) || [])];
    if (listCards.length < 2) return;

    listCards.sort((a, b) => {
      if (mode === 'created_desc') {
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      }
      if (mode === 'created_asc') {
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      }
      if (mode === 'title_asc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      if (mode === 'due_asc') {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
        return da - db;
      }
      return 0;
    });

    const optimisticMap = new Map(
      listCards.map((c, idx) => [c._id, { ...c, position: (idx + 1) * 1000 }])
    );
    setCards((prev) => prev.map((c) => optimisticMap.get(c._id) || c));

    try {
      const sortedListCards = await listApi.sortList(listId, mode);
      const sortedMap = new Map((sortedListCards || []).map((c) => [c._id, c]));
      setCards((prev) => prev.map((c) => sortedMap.get(c._id) || c));
      toast.success('List cards sorted');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not sort cards'));
      loadBoard({ silent: true });
    }
  }

  function handleTogglePinList(listId) {
    setPinnedListIds((prev) => {
      const exists = prev.includes(listId);
      const next = exists ? prev.filter((x) => x !== listId) : [...prev, listId];
      try {
        localStorage.setItem(`tb_pinned_lists_${board._id}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      toast.info(exists ? 'List unpinned' : 'List pinned');
      return next;
    });
  }

  function handleToggleWatchList(listId) {
    setWatchedListIds((prev) => {
      const exists = prev.includes(listId);
      const next = exists ? prev.filter((x) => x !== listId) : [...prev, listId];
      try {
        localStorage.setItem(`tb_watched_lists_${board._id}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      toast.info(exists ? 'Stopped watching list' : 'Watching list for new cards');
      return next;
    });
  }

  const boardButtons = useMemo(
    () =>
      automationRules.filter(
        (r) => r.enabled && (r.category || 'rule') === 'board_button'
      ),
    [automationRules]
  );

  const cardButtons = useMemo(
    () =>
      automationRules.filter(
        (r) => r.enabled && (r.category || 'rule') === 'card_button'
      ),
    [automationRules]
  );

  async function handleRunBoardButton(rule) {
    try {
      const res = await automationApi.runRuleNow(rule._id);
      const firstLog = res.logs?.[0];
      if (firstLog?.status === 'success') {
        toast.success(`"${rule.name}": ${firstLog.details}`);
      } else {
        toast.info(firstLog?.details || `Ran "${rule.name}"`);
      }
      await loadBoard({ silent: true });
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Could not run "${rule.name}"`));
    }
  }

  async function handleRunCardButton(rule, cardId) {
    try {
      const res = await automationApi.runRuleNow(rule._id, { cardId });
      const firstLog = res.logs?.[0];
      if (firstLog?.status === 'success') {
        toast.success(`"${rule.name}": ${firstLog.details}`);
      } else {
        toast.info(firstLog?.details || `Ran "${rule.name}"`);
      }
      await loadBoard({ silent: true });
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Could not run "${rule.name}"`));
    }
  }

  function handleOpenListAutomation(listTitle, event = 'card_created_in_list') {
    setAutomationPreset({
      openBuilder: true,
      listName: listTitle,
      event,
    });
    setAutomationOpen(true);
  }

  async function handleQuickSaveTitle(cardId, title) {
    try {
      const updated = await cardApi.updateCard(cardId, { title });
      setCards((prev) => prev.map((c) => (c._id === cardId ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update card title'));
      throw err;
    }
  }

  async function handleQuickToggleLabel(card, color, name) {
    const exists = (card.labels || []).some((l) => l.color === color);
    const nextLabels = exists
      ? card.labels.filter((l) => l.color !== color)
      : [...(card.labels || []), { color, name: name || '' }];
    try {
      const updated = await cardApi.updateCard(card._id, { labels: nextLabels });
      setCards((prev) => prev.map((c) => (c._id === card._id ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update labels'));
    }
  }

  async function handleQuickRenameBoardLabel(color, name) {
    try {
      const updatedBoard = await boardApi.updateBoardLabel(board._id, { color, name });
      setBoard(updatedBoard);
      const refreshedCards = await cardApi.getBoardCards(updatedBoard._id);
      setCards(refreshedCards);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not rename label'));
    }
  }

  async function handleQuickToggleMember(card, memberId) {
    const currentIds = (card.members || []).map((m) => m._id);
    const nextIds = currentIds.includes(memberId)
      ? currentIds.filter((x) => x !== memberId)
      : [...currentIds, memberId];
    try {
      const updated = await cardApi.updateCard(card._id, { members: nextIds });
      setCards((prev) => prev.map((c) => (c._id === card._id ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update members'));
    }
  }

  async function handleQuickChangeCover(cardId, coverColor) {
    try {
      const updated = await cardApi.updateCard(cardId, { coverColor });
      setCards((prev) => prev.map((c) => (c._id === cardId ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update card cover'));
    }
  }

  async function handleQuickSaveDueDate(cardId, dueDate, dueReminder) {
    try {
      const updated = await cardApi.updateCard(cardId, { dueDate, dueReminder });
      setCards((prev) => prev.map((c) => (c._id === cardId ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update due date'));
      throw err;
    }
  }

  async function handleQuickRemoveDueDate(cardId) {
    try {
      const updated = await cardApi.updateCard(cardId, { dueDate: null });
      setCards((prev) => prev.map((c) => (c._id === cardId ? updated : c)));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove due date'));
    }
  }

  async function handleQuickMoveCard(cardId, targetListId, targetIndex) {
    try {
      const res = await cardApi.moveCard(cardId, { targetListId, targetIndex });
      if (res.listCards) {
        const serverMap = new Map(res.listCards.map((c) => [c._id, c]));
        setCards((prev) =>
          prev.map((c) => {
            if (c._id === cardId && res.card) return res.card;
            if (serverMap.has(c._id)) return serverMap.get(c._id);
            return c;
          })
        );
      } else if (res.card) {
        setCards((prev) => prev.map((c) => (c._id === cardId ? res.card : c)));
      }
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not move card'));
    }
  }

  async function handleQuickCopyCard(sourceCard, { title, listId }) {
    try {
      const created = await cardApi.createCard({
        listId,
        title,
        description: sourceCard.description || '',
        labels: sourceCard.labels || [],
        coverColor: sourceCard.coverColor || null,
        checklist: sourceCard.checklist
          ? {
              title: sourceCard.checklist.title,
              items: (sourceCard.checklist.items || []).map((i) => ({
                text: i.text,
                completed: Boolean(i.completed),
              })),
            }
          : null,
      });
      setCards((prev) => [...prev, created]);
      toast.success(`Copied card "${created.title}"`);
      fetchNotifications();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not copy card'));
    }
  }

  async function handleQuickCopyLink(card) {
    const url = `${window.location.origin}/boards/${board._id}?card=${card._id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Card link copied to clipboard');
    } catch {
      toast.info(url);
    }
  }

  async function handleQuickArchiveCard(card) {
    try {
      await cardApi.updateCard(card._id, { isArchived: true });
      setCards((prev) => prev.filter((c) => c._id !== card._id));
      toast.info(`Archived "${card.title}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not archive card'));
    }
  }

  function handleExportBoardJson() {
    if (!board) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      board,
      lists,
      cards,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = board.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'taskboard'}-export.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Board JSON exported');
  }

  async function handleToggleCardCompleted(card) {
    const nextCompleted = !card.isCompleted;
    setCards((prev) =>
      prev.map((c) => (c._id === card._id ? { ...c, isCompleted: nextCompleted } : c))
    );
    try {
      const updated = await cardApi.updateCard(card._id, { isCompleted: nextCompleted });
      setCards((prev) => prev.map((c) => (c._id === card._id ? updated : c)));
    } catch (err) {
      setCards((prev) => prev.map((c) => (c._id === card._id ? card : c)));
      toast.error(getApiErrorMessage(err, 'Could not update card'));
    }
  }

  async function handleDragEnd(result) {
    const { destination, source, type } = result;
    if (!destination) return;
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    if (type === 'COLUMN') {
      const movingList = lists[source.index];
      if (!movingList) return;
      await handleReorderList(movingList._id, destination.index);
      return;
    }

    if (type === 'CARD') {
      const sourceListId = source.droppableId.replace('list-', '');
      const targetListId = destination.droppableId.replace('list-', '');

      const sourceListCards = [...(cardsByList.get(sourceListId) || [])];
      const movingCard = sourceListCards[source.index];
      if (!movingCard) return;

      const previousCards = cards;

      const targetListCards =
        sourceListId === targetListId
          ? sourceListCards
          : [...(cardsByList.get(targetListId) || [])];

      if (sourceListId === targetListId) {
        const [removed] = targetListCards.splice(source.index, 1);
        targetListCards.splice(destination.index, 0, removed);
      } else {
        targetListCards.splice(destination.index, 0, {
          ...movingCard,
          list: targetListId,
        });
      }

      const updatedTargetMap = new Map(
        targetListCards.map((c, idx) => [
          c._id,
          { ...c, list: targetListId, position: (idx + 1) * 1000 },
        ])
      );

      setCards((prev) =>
        prev.map((c) => (updatedTargetMap.has(c._id) ? updatedTargetMap.get(c._id) : c))
      );

      try {
        const res = await cardApi.moveCard(movingCard._id, {
          targetListId,
          targetIndex: destination.index,
        });
        if (res.listCards) {
          const serverMap = new Map(res.listCards.map((c) => [c._id, c]));
          setCards((prev) =>
            prev.map((c) => {
              if (c._id === movingCard._id && res.card) return res.card;
              if (serverMap.has(c._id)) return serverMap.get(c._id);
              return c;
            })
          );
        }
        fetchNotifications();
      } catch (err) {
        setCards(previousCards);
        toast.error(getApiErrorMessage(err, 'Could not move card'));
      }
    }
  }

  function handleOpenCard(card) {
    setSelectedCardId(card._id);
    if (searchParams.get('card') !== card._id) {
      openedCardByHistoryRef.current = true;
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('card', card._id);
      setSearchParams(nextParams);
    }
  }

  const handleCloseCardModal = useCallback(() => {
    setSelectedCardId(null);
    if (
      openedCardByHistoryRef.current &&
      searchParams.has('card') &&
      window.history.state?.idx > 0
    ) {
      openedCardByHistoryRef.current = false;
      navigate(-1);
      return;
    }
    openedCardByHistoryRef.current = false;
    if (searchParams.has('card')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('card');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, navigate, setSearchParams]);

  if (loading) {
    return (
      <div className={styles.boardShell} style={{ background: 'var(--tb-bg-app)' }}>
        <Navbar />
        <div className={styles.statusState}>
          <div className={styles.statusCard}>Loading board...</div>
        </div>
      </div>
    );
  }

  if (errorMsg || !board) {
    return (
      <div className={styles.boardShell} style={{ background: 'var(--tb-bg-app)' }}>
        <Navbar />
        <div className={styles.statusState}>
          <div className={styles.statusCard}>
            <h1 className={styles.statusTitle}>Board unavailable</h1>
            <p className={styles.statusBody}>
              {errorMsg || 'You do not have access to this board.'}
            </p>
            <Link to="/boards" className={styles.backLink}>
              Back to my boards
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const boardBg = board.background || 'linear-gradient(135deg, #0079BF 0%, #0C3953 100%)';
  const lightBoardCanvas = isLightBoardBackground(boardBg);
  const hasSidePanes = showInboxPane || showPlannerPane;

  return (
    <div
      className={styles.boardShell}
      style={{ background: hasSidePanes ? 'var(--tb-bg-app)' : boardBg }}
    >
      {!hasSidePanes && isSkylineTheme(boardBg) && (
        <div className={styles.canvasBackdrop}>
          <SkylineBackdrop />
        </div>
      )}

      <Navbar />

      <div
        className={`${styles.workspaceSplit} ${
          hasSidePanes ? styles.workspaceSplitPadded : ''
        }`}
      >
        {showInboxPane && (
          <InboxPane
            lists={lists}
            cards={cards}
            notifications={notifications}
            onCreateCard={handleCreateCard}
            onOpenCard={handleOpenCard}
            onMarkRead={markAsRead}
            onMarkAllRead={markAllRead}
          />
        )}

        {showPlannerPane && (
          <PlannerPane
            cards={cards}
            onOpenCard={handleOpenCard}
            onToggleCardCompleted={handleToggleCardCompleted}
          />
        )}

        {showBoardPane && (
          <div
            className={`${styles.boardMainPane} ${
              hasSidePanes ? styles.boardMainPaneSplit : ''
            }`}
            style={hasSidePanes ? { background: boardBg } : undefined}
          >
            {hasSidePanes && isSkylineTheme(boardBg) && (
              <div className={styles.paneSkyBackdrop}>
                <SkylineBackdrop />
              </div>
            )}

            <BoardHeader
              board={board}
              lists={lists}
              viewMode={viewMode}
              onBack={handleHeaderBack}
              onChangeViewMode={handleChangeViewMode}
              filterOpen={filterOpen}
              onToggleFilterOpen={() => setFilterOpen((prev) => !prev)}
              onCloseFilter={() => setFilterOpen(false)}
              filters={filters}
              hasActiveFilters={hasActiveFilters}
              activeFilterCount={activeFilterCount}
              onKeywordChange={setKeyword}
              onToggleBooleanFilter={toggleBoolean}
              onToggleArrayFilter={toggleArrayItem}
              onClearFilters={clearFilters}
              onRenameBoard={handleRenameBoard}
              onToggleStar={handleToggleStar}
              onOpenAutomation={() => {
                setAutomationPreset(null);
                setAutomationOpen(true);
              }}
              boardButtons={boardButtons}
              onRunBoardButton={handleRunBoardButton}
              onOpenShare={() => setShareOpen(true)}
              onOpenMenu={() => setMenuOpen(true)}
              labelsExpanded={labelsExpanded}
              onToggleLabelsExpanded={() => setLabelsExpanded((prev) => !prev)}
              onExportBoardJson={handleExportBoardJson}
              onCreateTemplateCard={handleCreateCard}
            />

            {hasActiveFilters && (
              <div
                className={`${styles.filterBanner} ${
                  lightBoardCanvas ? styles.filterBannerLight : ''
                }`}
                role="status"
              >
                <span>
                  Showing {filteredCount} of {cards.length} cards matching active filters (card
                  drag-and-drop paused while filtered)
                </span>
                <button type="button" className={styles.filterBannerBtn} onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            )}

            {viewMode !== 'board' ? (
              <BoardAlternateViews
                viewMode={viewMode}
                board={board}
                lists={lists}
                cards={hasActiveFilters ? cards.filter((c) => matchesCard(c)) : cards}
                onOpenCard={handleOpenCard}
                onToggleCardCompleted={handleToggleCardCompleted}
                onMoveCardToList={(cardId, targetListId) =>
                  handleQuickMoveCard(cardId, targetListId, 0)
                }
                onCloseView={() => handleChangeViewMode('board')}
              />
            ) : (
              <DragDropContext onDragEnd={handleDragEnd}>
                <Droppable droppableId="board-lists" direction="horizontal" type="COLUMN">
                  {(boardDropProvided) => (
                    <main
                      ref={(el) => {
                        boardDropProvided.innerRef(el);
                        canvasElRef.current = el;
                      }}
                      {...boardDropProvided.droppableProps}
                      onPointerDown={handleCanvasPointerDown}
                      className={`${styles.canvas} ${
                        lightBoardCanvas ? styles.canvasLightSurface : ''
                      } ${isPanningCanvas ? styles.canvasGrabbing : ''}`}
                      aria-label={`${board.title} lists`}
                    >
                      {lists.map((list, idx) => {
                        const rawListCards = cardsByList.get(list._id) || [];
                        const visibleCards = hasActiveFilters
                          ? rawListCards.filter((card) => matchesCard(card))
                          : rawListCards;

                        return (
                          <Draggable key={list._id} draggableId={`list-${list._id}`} index={idx}>
                            {(colProvided, colSnapshot) => (
                              <ListColumn
                                list={list}
                                index={idx}
                                totalLists={lists.length}
                                allLists={lists}
                                cards={visibleCards}
                                totalUnfilteredCount={rawListCards.length}
                                labelsExpanded={labelsExpanded}
                                dragDisabled={hasActiveFilters}
                                isPinned={pinnedListIds.includes(list._id)}
                                isWatched={watchedListIds.includes(list._id)}
                                columnProvided={colProvided}
                                columnSnapshot={colSnapshot}
                                onRenameList={handleRenameList}
                                onChangeListColor={handleChangeListColor}
                                onToggleCollapse={handleToggleCollapse}
                                onArchiveList={handleArchiveList}
                                onReorderList={handleReorderList}
                                onCopyList={handleCopyList}
                                onMoveAllCards={handleMoveAllCards}
                                onSortListCards={handleSortListCards}
                                onTogglePinList={handleTogglePinList}
                                onToggleWatchList={handleToggleWatchList}
                                onOpenListAutomation={handleOpenListAutomation}
                                onCreateCard={handleCreateCard}
                                onToggleLabelsExpanded={() =>
                                  setLabelsExpanded((prev) => !prev)
                                }
                                onToggleCardCompleted={handleToggleCardCompleted}
                                onOpenCard={handleOpenCard}
                                onQuickEditCard={(card, rect) =>
                                  setQuickEditState({ cardId: card._id, rect })
                                }
                              />
                            )}
                          </Draggable>
                        );
                      })}
                      {boardDropProvided.placeholder}

                      {addingList ? (
                        <form className={styles.addListForm} onSubmit={handleCreateList}>
                          <input
                            ref={newListInputRef}
                            type="text"
                            className={styles.addListInput}
                            placeholder="Enter list name…"
                            aria-label="Enter list name"
                            value={newListTitle}
                            maxLength={120}
                            onChange={(e) => setNewListTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setAddingList(false);
                                setNewListTitle('');
                              }
                            }}
                          />
                          <div className={styles.addListActions}>
                            <button
                              type="submit"
                              className={styles.addListSubmit}
                              disabled={!newListTitle.trim() || creatingList}
                            >
                              {creatingList ? 'Adding...' : 'Add list'}
                            </button>
                            <button
                              type="button"
                              className={styles.addListCancel}
                              aria-label="Cancel adding list"
                              onClick={() => {
                                setAddingList(false);
                                setNewListTitle('');
                              }}
                            >
                              <X size={18} />
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          className={`${styles.addListTrigger} ${
                            lightBoardCanvas ? styles.addListTriggerLight : ''
                          }`}
                          onClick={() => setAddingList(true)}
                        >
                          <Plus size={16} aria-hidden="true" />
                          <span>Add another list</span>
                        </button>
                      )}
                    </main>
                  )}
                </Droppable>
              </DragDropContext>
            )}
          </div>
        )}
      </div>

      <SwitchBoardsModal
        isOpen={switchBoardsOpen}
        boards={switchBoards}
        currentBoardId={board._id}
        onClose={() => setSwitchBoardsOpen(false)}
        onToggleStar={handleSwitchBoardToggleStar}
      />

      {/* Bottom Floating Workspace Dock */}
      <nav className={styles.floatingDock} aria-label="Board workspace views">
        <button
          type="button"
          className={`${styles.dockBtn} ${showInboxPane ? styles.dockBtnActive : ''}`}
          aria-pressed={showInboxPane}
          onClick={() => handleTogglePane('inbox')}
        >
          <Inbox size={15} aria-hidden="true" />
          <span>Inbox</span>
          {unreadCount > 0 && <span className={styles.dockDot} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`${styles.dockBtn} ${showPlannerPane ? styles.dockBtnActive : ''}`}
          aria-pressed={showPlannerPane}
          onClick={() => handleTogglePane('planner')}
        >
          <CalendarDays size={15} aria-hidden="true" />
          <span>Planner</span>
        </button>

        <button
          type="button"
          className={`${styles.dockBtn} ${showBoardPane ? styles.dockBtnActive : ''}`}
          aria-pressed={showBoardPane}
          onClick={() => handleTogglePane('board')}
        >
          <Columns3 size={15} aria-hidden="true" />
          <span>Board</span>
        </button>

        <span className={styles.dockDivider} aria-hidden="true" />

        <button
          type="button"
          className={`${styles.dockBtn} ${switchBoardsOpen ? styles.dockBtnActive : ''}`}
          aria-expanded={switchBoardsOpen}
          onClick={handleToggleSwitchBoards}
        >
          <GalleryHorizontalEnd size={15} aria-hidden="true" />
          <span>Switch boards</span>
        </button>

        {viewMode === 'board' && showBoardPane && (canvasScroll.left || canvasScroll.right) && (
          <>
            <span className={styles.dockDivider} aria-hidden="true" />
            <button
              type="button"
              className={styles.dockIconBtn}
              aria-label="Scroll board left"
              title="Move left"
              disabled={!canvasScroll.left}
              onClick={() => handleScrollCanvas(-320)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.dockIconBtn}
              aria-label="Scroll board right"
              title="Move right"
              disabled={!canvasScroll.right}
              onClick={() => handleScrollCanvas(320)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </>
        )}
      </nav>

      <ShareModal
        isOpen={shareOpen}
        board={board}
        onClose={() => setShareOpen(false)}
        onBoardUpdated={(updated) => setBoard(updated)}
      />

      <AutomationModal
        isOpen={automationOpen}
        board={board}
        lists={lists}
        cards={cards}
        initialPreset={automationPreset}
        onRulesChanged={setAutomationRules}
        onBoardMutated={() => {
          loadBoard({ silent: true });
          fetchNotifications();
        }}
        onClose={() => {
          setAutomationOpen(false);
          setAutomationPreset(null);
        }}
      />

      {quickEditState && (
        <QuickCardEditor
          card={cards.find((c) => c._id === quickEditState.cardId) || null}
          anchorRect={quickEditState.rect}
          board={board}
          lists={lists}
          cardsByList={cardsByList}
          onClose={() => setQuickEditState(null)}
          onOpenFullCard={handleOpenCard}
          onSaveTitle={handleQuickSaveTitle}
          onToggleLabel={handleQuickToggleLabel}
          onRenameBoardLabel={handleQuickRenameBoardLabel}
          onToggleMember={handleQuickToggleMember}
          onChangeCoverColor={handleQuickChangeCover}
          onSaveDueDate={handleQuickSaveDueDate}
          onRemoveDueDate={handleQuickRemoveDueDate}
          onMoveCard={handleQuickMoveCard}
          onCopyCard={handleQuickCopyCard}
          onCopyLink={handleQuickCopyLink}
          onArchiveCard={handleQuickArchiveCard}
        />
      )}

      <BoardMenuDrawer
        isOpen={menuOpen}
        board={board}
        onClose={() => setMenuOpen(false)}
        onChangeBackground={handleChangeBackground}
        onOpenAutomation={() => {
          setAutomationPreset(null);
          setAutomationOpen(true);
        }}
        onArchiveBoard={handleArchiveBoard}
        onDeleteBoard={handleDeleteBoard}
        onListRestored={(restored) => {
          setLists((prev) => [...prev, restored]);
          loadBoard({ silent: true });
        }}
        onCardRestored={(restored) => setCards((prev) => [...prev, restored])}
      />

      <CardModal
        cardId={selectedCardId}
        board={board}
        lists={lists}
        cardButtons={cardButtons}
        onRunCardButton={handleRunCardButton}
        onClose={handleCloseCardModal}
        onCardUpdated={(updatedCard) =>
          setCards((prev) => {
            if (updatedCard.isArchived) {
              return prev.filter((c) => c._id !== updatedCard._id);
            }
            const exists = prev.some((c) => c._id === updatedCard._id);
            if (!exists) return [...prev, updatedCard];
            return prev.map((c) => (c._id === updatedCard._id ? updatedCard : c));
          })
        }
        onCardMoved={(movedCard, listCards) => {
          const map = new Map((listCards || []).map((c) => [c._id, c]));
          setCards((prev) =>
            prev.map((c) => {
              if (map.has(c._id)) return map.get(c._id);
              if (c._id === movedCard._id) return movedCard;
              return c;
            })
          );
        }}
        onCardRemoved={(removedCardId) =>
          setCards((prev) => prev.filter((c) => c._id !== removedCardId))
        }
        onBoardUpdated={async (updatedBoard) => {
          setBoard(updatedBoard);
          try {
            const refreshedCards = await cardApi.getBoardCards(updatedBoard._id);
            setCards(refreshedCards);
          } catch {
            // Keep existing cards on transient refresh error
          }
        }}
      />
    </div>
  );
}
