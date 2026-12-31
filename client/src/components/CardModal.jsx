import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Archive,
  Calendar,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  Palette,
  RefreshCw,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import boardApi from '../api/boardApi';
import cardApi from '../api/cardApi';
import securityApi from '../api/securityApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import useFocusTrap from '../hooks/useFocusTrap';
import { formatRelativeTime, getInitials } from '../utils/boardThemes';
import {
  getChecklistProgress,
  getDueStatus,
  LABEL_COLOR_MAP,
} from '../utils/cardHelpers';
import {
  AttachmentPopover,
  ChecklistPopover,
  CoverPopover,
  DatesPopover,
  LabelsPopover,
  MembersPopover,
} from './CardModalPopovers';
import styles from './CardModal.module.css';

export default function CardModal({
  cardId,
  board,
  lists,
  cardButtons = [],
  onRunCardButton,
  onClose,
  onCardUpdated,
  onCardMoved,
  onCardRemoved,
  onBoardUpdated,
}) {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const modalRef = useRef(null);

  const [card, setCard] = useState(null);
  const [comments, setComments] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activePopover, setActivePopover] = useState(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');

  const [editingDesc, setEditingDesc] = useState(false);
  const [draftDesc, setDraftDesc] = useState('');

  const [hideChecked, setHideChecked] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [newItemText, setNewItemText] = useState('');
  const newItemInputRef = useRef(null);

  const [composingComment, setComposingComment] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editCommentText, setEditCommentText] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [vaultDocs, setVaultDocs] = useState([]);
  const [vaultDocType, setVaultDocType] = useState('attachment_pdf');
  const [vaultAccessPolicy, setVaultAccessPolicy] = useState('board_member');
  const [uploadingVault, setUploadingVault] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const previewUrlRef = useRef(null);
  const vaultFileInputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const onCardUpdatedRef = useRef(onCardUpdated);
  onCloseRef.current = onClose;
  onCardUpdatedRef.current = onCardUpdated;

  const closePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewDoc(null);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const handleEscape = useCallback(() => {
    if (previewDoc) {
      closePreview();
    } else if (activePopover) {
      setActivePopover(null);
    } else {
      onCloseRef.current();
    }
  }, [activePopover, previewDoc, closePreview]);

  useFocusTrap(modalRef, Boolean(cardId), handleEscape);

  const loadCardDetails = useCallback(async () => {
    if (!cardId) return;
    try {
      const [data, docs] = await Promise.all([
        cardApi.getCardById(cardId),
        securityApi.listDocuments({ cardId }).catch(() => []),
      ]);
      setCard(data.card);
      setComments(data.comments || []);
      setActivities(data.activities || []);
      setVaultDocs(docs);
      setDraftTitle(data.card.title);
      setDraftDesc(data.card.description || '');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to load card details'));
      onCloseRef.current();
    } finally {
      setLoading(false);
    }
  }, [cardId, toast]);

  useEffect(() => {
    if (!cardId) {
      setCard(null);
      closePreview();
      return;
    }
    setLoading(true);
    setCard(null);
    setVaultDocs([]);
    closePreview();
    setActivePopover(null);
    setConfirmDelete(false);
    setEditingTitle(false);
    setEditingDesc(false);
    setComposingComment(false);
    setCommentText('');
    setEditingCommentId(null);
    setEditCommentText('');
    setAddingItem(false);
    setNewItemText('');
    setHideChecked(false);
    setShowDetails(false);
    loadCardDetails();
  }, [cardId, loadCardDetails, closePreview]);

  useEffect(() => {
    if (addingItem) {
      newItemInputRef.current?.focus();
    }
  }, [addingItem]);

  const syncCard = useCallback((updatedCard, refreshHistory = true) => {
    setCard(updatedCard);
    setDraftTitle(updatedCard.title);
    setDraftDesc(updatedCard.description || '');
    onCardUpdatedRef.current(updatedCard);
    if (refreshHistory) {
      cardApi
        .getCardById(updatedCard._id)
        .then((d) => {
          setComments(d.comments || []);
          setActivities(d.activities || []);
        })
        .catch(() => {});
    }
  }, []);

  const feedItems = useMemo(() => {
    const commentEntries = comments.map((c) => ({
      kind: 'comment',
      id: `c-${c._id}`,
      createdAt: c.createdAt,
      data: c,
    }));
    if (!showDetails) {
      return commentEntries;
    }
    const activityEntries = activities.map((a) => ({
      kind: 'activity',
      id: `a-${a._id}`,
      createdAt: a.createdAt,
      data: a,
    }));
    return [...commentEntries, ...activityEntries].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
  }, [comments, activities, showDetails]);

  if (!cardId) return null;

  async function handleTitleCommit() {
    const trimmed = draftTitle.trim();
    setEditingTitle(false);
    if (!trimmed || trimmed === card.title) {
      setDraftTitle(card.title);
      return;
    }
    try {
      const updated = await cardApi.updateCard(card._id, { title: trimmed });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update card title'));
      setDraftTitle(card.title);
    }
  }

  async function handleSaveDescription() {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const updated = await cardApi.updateCard(card._id, { description: draftDesc });
      syncCard(updated, false);
      setEditingDesc(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save description'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleComplete() {
    try {
      const updated = await cardApi.updateCard(card._id, {
        isCompleted: !card.isCompleted,
      });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update completion status'));
    }
  }

  async function handleMoveList(targetListId) {
    if (!targetListId || targetListId === card.list) return;
    try {
      const res = await cardApi.moveCard(card._id, { targetListId, targetIndex: 0 });
      setCard(res.card);
      onCardMoved(res.card, res.listCards);
      const details = await cardApi.getCardById(card._id);
      setActivities(details.activities || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not move card'));
    }
  }

  async function handleToggleArchive() {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const updated = await cardApi.updateCard(card._id, { isArchived: !card.isArchived });
      if (updated.isArchived) {
        onCardRemoved(card._id);
        toast.info('Card archived');
        onClose();
      } else {
        syncCard(updated);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update archive status'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteCard() {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await cardApi.deleteCard(card._id);
      onCardRemoved(card._id);
      toast.success('Card deleted');
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete card'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleLabel(color, name) {
    const exists = (card.labels || []).some((l) => l.color === color);
    const nextLabels = exists
      ? card.labels.filter((l) => l.color !== color)
      : [...(card.labels || []), { color, name: name || '' }];

    try {
      const updated = await cardApi.updateCard(card._id, { labels: nextLabels });
      syncCard(updated, false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update labels'));
    }
  }

  async function handleRenameBoardLabel(color, name) {
    try {
      const updatedBoard = await boardApi.updateBoardLabel(board._id, { color, name });
      onBoardUpdated(updatedBoard);
      const refreshed = await cardApi.getCardById(card._id);
      syncCard(refreshed.card, false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not rename label'));
    }
  }

  async function handleSaveDueDate(dueDateIso, dueReminder) {
    try {
      const updated = await cardApi.updateCard(card._id, {
        dueDate: dueDateIso,
        dueReminder,
      });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not save due date'));
      throw err;
    }
  }

  async function handleRemoveDueDate() {
    try {
      const updated = await cardApi.updateCard(card._id, { dueDate: null });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove due date'));
    }
  }

  async function handleToggleMember(memberId) {
    const currentIds = (card.members || []).map((m) => m._id);
    const nextIds = currentIds.includes(memberId)
      ? currentIds.filter((id) => id !== memberId)
      : [...currentIds, memberId];

    try {
      const updated = await cardApi.updateCard(card._id, { members: nextIds });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update members'));
    }
  }

  async function handleCreateChecklist(title) {
    try {
      const updated = await cardApi.createChecklist(card._id, title);
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add checklist'));
    }
  }

  async function handleDeleteChecklist() {
    try {
      const updated = await cardApi.deleteChecklist(card._id);
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete checklist'));
    }
  }

  async function handleAddChecklistItem(e) {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await cardApi.addChecklistItem(card._id, trimmed);
      syncCard(updated, false);
      setNewItemText('');
      setTimeout(() => newItemInputRef.current?.focus(), 0);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add checklist item'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleChecklistItem(item) {
    try {
      const updated = await cardApi.updateChecklistItem(card._id, item._id, {
        completed: !item.completed,
      });
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update checklist item'));
    }
  }

  async function handleDeleteChecklistItem(itemId) {
    try {
      const updated = await cardApi.deleteChecklistItem(card._id, itemId);
      syncCard(updated, false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove checklist item'));
    }
  }

  async function handleAddAttachment(payload) {
    try {
      const updated = await cardApi.addAttachment(card._id, payload);
      syncCard(updated);
    } catch (err) {
      throw new Error(getApiErrorMessage(err, 'Could not add attachment'));
    }
  }

  async function handleDeleteAttachment(attachmentId) {
    try {
      const updated = await cardApi.deleteAttachment(card._id, attachmentId);
      syncCard(updated);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not remove attachment'));
    }
  }

  async function handleUploadVaultPdf(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingVault) return;
    setUploadingVault(true);
    try {
      const created = await securityApi.uploadDocument({
        cardId: card._id,
        file,
        documentType: vaultDocType,
        accessPolicy: vaultAccessPolicy,
      });
      setVaultDocs((prev) => [created, ...prev]);
      if (created.status === 'quarantined') {
        toast.info('PDF encrypted and quarantined due to suspicious active tokens.');
      } else {
        toast.success('PDF encrypted in private vault (pending owner/admin verification).');
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Secure PDF upload failed'));
    } finally {
      setUploadingVault(false);
    }
  }

  async function handlePreviewVaultDoc(doc) {
    try {
      const { blob, watermark } = await securityApi.fetchDocumentBlob(doc.documentId, 'view');
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewDoc({ doc, url, watermark });
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to preview document'));
    }
  }

  async function handleDownloadVaultDoc(doc) {
    try {
      const { blob } = await securityApi.fetchDocumentBlob(doc.documentId, 'download');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalFilename || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to download document'));
    }
  }

  async function handleVerifyVaultDoc(docId) {
    try {
      const res = await securityApi.verifyDocument(docId);
      setVaultDocs((prev) =>
        prev.map((d) => (d.documentId === docId ? res.document : d))
      );
      toast.success('Document verified for authorized access');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not verify document'));
    }
  }

  async function handleCheckVaultIntegrity(docId) {
    try {
      const res = await securityApi.verifyIntegrity(docId);
      setVaultDocs((prev) =>
        prev.map((d) => (d.documentId === docId ? res.document : d))
      );
      if (res.integrity?.valid) {
        toast.success('Cryptographic SHA-256 and AES-256-GCM integrity verified');
      } else {
        toast.error('Document integrity check FAILED!');
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Integrity check failed'));
    }
  }

  async function handleReplaceVaultDoc(docId, file) {
    if (!file) return;
    try {
      const updated = await securityApi.replaceDocument(docId, file);
      setVaultDocs((prev) =>
        prev.map((d) => (d.documentId === docId ? updated : d))
      );
      toast.success(`Uploaded version v${updated.documentVersion} (pending verification)`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not replace document'));
    }
  }

  async function handleDeleteVaultDoc(docId) {
    try {
      await securityApi.deleteDocument(docId);
      setVaultDocs((prev) => prev.filter((d) => d.documentId !== docId));
      toast.info('Encrypted document removed from vault');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete document'));
    }
  }

  async function handleSelectCover(coverColor) {
    try {
      const updated = await cardApi.updateCard(card._id, { coverColor });
      syncCard(updated, false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update cover'));
    }
  }

  async function handleCreateComment(e) {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || busyAction) return;
    setBusyAction(true);
    try {
      const created = await cardApi.createComment(card._id, trimmed);
      setComments((prev) => [created, ...prev]);
      setCommentText('');
      setComposingComment(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not post comment'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSaveCommentEdit(commentId) {
    const trimmed = editCommentText.trim();
    if (!trimmed || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await cardApi.updateComment(commentId, trimmed);
      setComments((prev) => prev.map((c) => (c._id === commentId ? updated : c)));
      setEditingCommentId(null);
      setEditCommentText('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not edit comment'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      await cardApi.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c._id !== commentId));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not delete comment'));
    }
  }

  const dueStatus = card ? getDueStatus(card.dueDate, card.isCompleted) : null;
  const checklistStats = card ? getChecklistProgress(card.checklist) : null;
  const visibleChecklistItems =
    card?.checklist?.items?.filter((item) => (hideChecked ? !item.completed : true)) || [];

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={modalRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={card ? card.title : 'Card details'}
        tabIndex={-1}
      >
        {loading || !card ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--tb-text-muted)' }}>
            Loading card details...
          </div>
        ) : (
          <>
            {card.coverColor && LABEL_COLOR_MAP[card.coverColor] && (
              <div
                style={{
                  height: 54,
                  backgroundColor: LABEL_COLOR_MAP[card.coverColor].bg,
                  borderTopLeftRadius: 'var(--tb-radius-lg)',
                  borderTopRightRadius: 'var(--tb-radius-lg)',
                }}
              />
            )}
            <header
              className={styles.modalHeader}
              style={
                card.coverColor
                  ? { borderTopLeftRadius: 0, borderTopRightRadius: 0 }
                  : undefined
              }
            >
              <div className={styles.headerLeft}>
                <span className={styles.listSelectLabel}>In list</span>
                <select
                  className={styles.listSelect}
                  aria-label="Move card to list"
                  value={card.list}
                  onChange={(e) => handleMoveList(e.target.value)}
                >
                  {lists.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.headerRight}>
                <button
                  type="button"
                  className={`${styles.headerBtn} ${
                    card.isCompleted ? styles.headerBtnCompleted : ''
                  }`}
                  onClick={handleToggleComplete}
                >
                  <Check size={14} />
                  <span>{card.isCompleted ? 'Completed' : 'Mark complete'}</span>
                </button>

                <button type="button" className={styles.headerBtn} onClick={handleToggleArchive}>
                  <Archive size={14} />
                  <span>{card.isArchived ? 'Restore' : 'Archive'}</span>
                </button>

                <button
                  type="button"
                  className={`${styles.headerBtn} ${styles.headerBtnDanger}`}
                  onClick={() => setConfirmDelete((prev) => !prev)}
                >
                  <Trash2 size={14} />
                  <span>Delete</span>
                </button>

                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={onClose}
                  aria-label="Close card dialog"
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            {confirmDelete && (
              <div className={styles.deleteConfirmBar}>
                <span>Permanently delete this card and all its comments?</span>
                <div className={styles.btnRow}>
                  <button
                    type="button"
                    className={styles.headerBtnDanger}
                    style={{ height: 30, padding: '0 12px', border: 'none', borderRadius: 4, fontWeight: 600, cursor: 'pointer' }}
                    onClick={handleDeleteCard}
                  >
                    Delete permanently
                  </button>
                  <button
                    type="button"
                    className={styles.subtleBtn}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className={styles.columns}>
              <div className={styles.mainCol} role="main">
                <div className={styles.titleRow}>
                  <button
                    type="button"
                    className={`${styles.titleCheck} ${
                      card.isCompleted ? styles.titleCheckActive : ''
                    }`}
                    aria-label={card.isCompleted ? 'Mark incomplete' : 'Mark complete'}
                    onClick={handleToggleComplete}
                  >
                    {card.isCompleted && <Check size={13} strokeWidth={3} />}
                  </button>

                  {editingTitle ? (
                    <textarea
                      className={styles.titleInput}
                      aria-label="Edit card title"
                      rows={2}
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onBlur={handleTitleCommit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleTitleCommit();
                        } else if (e.key === 'Escape') {
                          setDraftTitle(card.title);
                          setEditingTitle(false);
                        }
                      }}
                      autoFocus
                    />
                  ) : (
                    <button
                      type="button"
                      className={styles.titleBtn}
                      onClick={() => setEditingTitle(true)}
                    >
                      {card.title}
                    </button>
                  )}
                </div>

                {/* Quick Action Popovers */}
                <div className={styles.actionPills}>
                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'labels' ? null : 'labels'))
                      }
                    >
                      <Tag size={14} />
                      <span>Labels</span>
                    </button>
                    {activePopover === 'labels' && (
                      <LabelsPopover
                        card={card}
                        board={board}
                        onClose={() => setActivePopover(null)}
                        onToggleLabel={handleToggleLabel}
                        onRenameBoardLabel={handleRenameBoardLabel}
                      />
                    )}
                  </div>

                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'dates' ? null : 'dates'))
                      }
                    >
                      <Calendar size={14} />
                      <span>Dates</span>
                    </button>
                    {activePopover === 'dates' && (
                      <DatesPopover
                        card={card}
                        onClose={() => setActivePopover(null)}
                        onSaveDueDate={handleSaveDueDate}
                        onRemoveDueDate={handleRemoveDueDate}
                      />
                    )}
                  </div>

                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'checklist' ? null : 'checklist'))
                      }
                    >
                      <CheckSquare size={14} />
                      <span>Checklist</span>
                    </button>
                    {activePopover === 'checklist' && (
                      <ChecklistPopover
                        onClose={() => setActivePopover(null)}
                        onCreateChecklist={handleCreateChecklist}
                      />
                    )}
                  </div>

                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'members' ? null : 'members'))
                      }
                    >
                      <Users size={14} />
                      <span>Members</span>
                    </button>
                    {activePopover === 'members' && (
                      <MembersPopover
                        card={card}
                        board={board}
                        onClose={() => setActivePopover(null)}
                        onToggleMember={handleToggleMember}
                      />
                    )}
                  </div>

                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'attachment' ? null : 'attachment'))
                      }
                    >
                      <Paperclip size={14} />
                      <span>Attachment</span>
                    </button>
                    {activePopover === 'attachment' && (
                      <AttachmentPopover
                        onClose={() => setActivePopover(null)}
                        onAddAttachment={handleAddAttachment}
                      />
                    )}
                  </div>

                  <div className={styles.pillWrap}>
                    <button
                      type="button"
                      className={styles.pillBtn}
                      onClick={() =>
                        setActivePopover((p) => (p === 'cover' ? null : 'cover'))
                      }
                    >
                      <Palette size={14} />
                      <span>Cover</span>
                    </button>
                    {activePopover === 'cover' && (
                      <CoverPopover
                        card={card}
                        onClose={() => setActivePopover(null)}
                        onSelectCover={handleSelectCover}
                      />
                    )}
                  </div>

                  {cardButtons.map((btnRule) => (
                    <button
                      key={btnRule._id}
                      type="button"
                      className={styles.pillBtn}
                      onClick={async () => {
                        await onRunCardButton?.(btnRule, card._id);
                        await loadCardDetails();
                      }}
                      title={`Run card automation button: ${btnRule.name}`}
                    >
                      <Zap size={13} color="var(--tb-primary)" aria-hidden="true" />
                      <span>{btnRule.name}</span>
                    </button>
                  ))}
                </div>

                {/* Metadata Badges */}
                {((card.members && card.members.length > 0) ||
                  (card.labels && card.labels.length > 0) ||
                  card.dueDate) && (
                  <div className={styles.metaGrid}>
                    {card.members?.length > 0 && (
                      <div>
                        <div className={styles.metaBlockTitle}>Members</div>
                        <div className={styles.membersList}>
                          {card.members.map((m) => (
                            <span key={m._id} className={styles.avatar} title={m.name}>
                              {getInitials(m.name)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {card.labels?.length > 0 && (
                      <div>
                        <div className={styles.metaBlockTitle}>Labels</div>
                        <div className={styles.labelsList}>
                          {card.labels.map((l, idx) => {
                            const meta = LABEL_COLOR_MAP[l.color] || LABEL_COLOR_MAP.blue;
                            const cb = Boolean(currentUser?.preferences?.colorblindMode);
                            return (
                              <span
                                key={`${l.color}-${idx}`}
                                className={styles.labelChip}
                                style={{ backgroundColor: meta.bg, color: meta.text }}
                              >
                                {cb ? `${meta.symbol} ` : ''}
                                {l.name || meta.defaultName}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {card.dueDate && (
                      <div>
                        <div className={styles.metaBlockTitle}>Due date</div>
                        <button
                          type="button"
                          className={styles.dueChip}
                          onClick={() => setActivePopover('dates')}
                        >
                          <span>
                            {new Date(card.dueDate).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                          {dueStatus === 'overdue' && (
                            <span className={`${styles.statusTag} ${styles.statusOverdue}`}>
                              Overdue
                            </span>
                          )}
                          {dueStatus === 'due_soon' && (
                            <span className={`${styles.statusTag} ${styles.statusDueSoon}`}>
                              Due soon
                            </span>
                          )}
                          {dueStatus === 'completed' && (
                            <span className={`${styles.statusTag} ${styles.statusCompleted}`}>
                              Complete
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Description */}
                <section className={styles.section} aria-label="Description">
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>
                      <AlignLeft size={16} />
                      <span>Description</span>
                    </h2>
                    {card.description && !editingDesc && (
                      <button
                        type="button"
                        className={styles.subtleBtn}
                        onClick={() => setEditingDesc(true)}
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {editingDesc ? (
                    <div>
                      <textarea
                        className={styles.descTextarea}
                        placeholder="Add a more detailed description…"
                        value={draftDesc}
                        onChange={(e) => setDraftDesc(e.target.value)}
                        autoFocus
                      />
                      <div className={styles.btnRow}>
                        <button
                          type="button"
                          className={styles.primaryBtn}
                          onClick={handleSaveDescription}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={styles.subtleBtn}
                          onClick={() => {
                            setDraftDesc(card.description || '');
                            setEditingDesc(false);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : card.description ? (
                    <button
                      type="button"
                      className={styles.descContent}
                      onClick={() => setEditingDesc(true)}
                    >
                      {card.description}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.descPlaceholder}
                      onClick={() => setEditingDesc(true)}
                    >
                      Add a more detailed description…
                    </button>
                  )}
                </section>

                {/* Checklist */}
                {card.checklist && (
                  <section className={styles.section} aria-label="Checklist">
                    <div className={styles.sectionHeader}>
                      <h2 className={styles.sectionTitle}>
                        <CheckSquare size={16} />
                        <span>{card.checklist.title}</span>
                      </h2>
                      <div className={styles.btnRow}>
                        {checklistStats.completed > 0 && (
                          <button
                            type="button"
                            className={styles.subtleBtn}
                            onClick={() => setHideChecked((prev) => !prev)}
                          >
                            {hideChecked
                              ? `Show checked items (${checklistStats.completed})`
                              : 'Hide checked items'}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.subtleBtn}
                          onClick={handleDeleteChecklist}
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className={styles.progressRow}>
                      <span className={styles.progressPercent}>{checklistStats.percent}%</span>
                      <div
                        className={styles.progressTrack}
                        role="progressbar"
                        aria-valuenow={checklistStats.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className={`${styles.progressFill} ${
                            checklistStats.percent === 100 ? styles.progressFillComplete : ''
                          }`}
                          style={{ width: `${checklistStats.percent}%` }}
                        />
                      </div>
                    </div>

                    {visibleChecklistItems.map((item) => (
                      <div key={item._id} className={styles.checkItemRow}>
                        <label className={styles.checkItemLabel}>
                          <input
                            type="checkbox"
                            checked={item.completed}
                            onChange={() => handleToggleChecklistItem(item)}
                          />
                          <span className={item.completed ? styles.checkItemDone : ''}>
                            {item.text}
                          </span>
                        </label>
                        <button
                          type="button"
                          className={styles.subtleBtn}
                          aria-label={`Delete ${item.text}`}
                          onClick={() => handleDeleteChecklistItem(item._id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}

                    {addingItem ? (
                      <form onSubmit={handleAddChecklistItem}>
                        <input
                          ref={newItemInputRef}
                          type="text"
                          className={styles.itemInput}
                          placeholder="Add an item"
                          value={newItemText}
                          onChange={(e) => setNewItemText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setAddingItem(false);
                              setNewItemText('');
                            }
                          }}
                        />
                        <div className={styles.btnRow}>
                          <button
                            type="submit"
                            className={styles.primaryBtn}
                            disabled={!newItemText.trim()}
                          >
                            Add
                          </button>
                          <button
                            type="button"
                            className={styles.subtleBtn}
                            onClick={() => {
                              setAddingItem(false);
                              setNewItemText('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className={styles.subtleBtn}
                        style={{ marginTop: 8 }}
                        onClick={() => setAddingItem(true)}
                      >
                        Add an item
                      </button>
                    )}
                  </section>
                )}

                {/* Attachments */}
                {card.attachments?.length > 0 && (
                  <section className={styles.section} aria-label="Attachments">
                    <div className={styles.sectionHeader}>
                      <h2 className={styles.sectionTitle}>
                        <Paperclip size={16} />
                        <span>Attachments</span>
                      </h2>
                    </div>

                    {card.attachments.map((att) => (
                      <div key={att._id} className={styles.attachRow}>
                        <div style={{ minWidth: 0 }}>
                          <div className={styles.attachTitle}>{att.title || att.url}</div>
                          <div className={styles.attachUrl}>{att.url}</div>
                        </div>
                        <div className={styles.btnRow}>
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.subtleBtn}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                          >
                            <ExternalLink size={13} />
                            <span>Open</span>
                          </a>
                          <button
                            type="button"
                            className={styles.subtleBtn}
                            aria-label={`Remove attachment ${att.title || att.url}`}
                            onClick={() => handleDeleteAttachment(att._id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                )}

                {/* Encrypted Private PDF Vault */}
                <section className={styles.section} aria-label="Encrypted PDF Vault">
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>
                      <Lock size={16} />
                      <span>Protected PDF Vault</span>
                    </h2>
                    <div className={styles.vaultUploadBar}>
                      <select
                        className={styles.vaultSelect}
                        aria-label="Document category"
                        value={vaultDocType}
                        onChange={(e) => setVaultDocType(e.target.value)}
                      >
                        <option value="attachment_pdf">Attachment PDF</option>
                        <option value="invoice_pdf">Invoice PDF</option>
                        <option value="contract_pdf">Contract PDF</option>
                        <option value="compliance_pdf">Compliance PDF</option>
                      </select>
                      {board?.myRole === 'owner' && (
                        <select
                          className={styles.vaultSelect}
                          aria-label="Document access policy"
                          value={vaultAccessPolicy}
                          onChange={(e) => setVaultAccessPolicy(e.target.value)}
                        >
                          <option value="board_member">Board Members</option>
                          <option value="board_owner">Owners Only</option>
                        </select>
                      )}
                      <input
                        ref={vaultFileInputRef}
                        type="file"
                        accept=".pdf,application/pdf"
                        style={{ display: 'none' }}
                        onChange={handleUploadVaultPdf}
                      />
                      <button
                        type="button"
                        className={styles.subtleBtn}
                        disabled={uploadingVault}
                        onClick={() => vaultFileInputRef.current?.click()}
                      >
                        <Upload size={13} />
                        <span>{uploadingVault ? 'Encrypting...' : 'Upload PDF'}</span>
                      </button>
                    </div>
                  </div>

                  {vaultDocs.length === 0 ? (
                    <div className={styles.vaultEmpty}>
                      No encrypted PDFs attached. Uploads are AES-256-GCM encrypted in private storage.
                    </div>
                  ) : (
                    vaultDocs.map((vdoc) => {
                      const canApprove =
                        board?.myRole === 'owner' || currentUser?.securityRole === 'security_admin';
                      return (
                        <div key={vdoc.documentId} className={styles.vaultDocRow}>
                          <div className={styles.vaultDocMeta}>
                            <div className={styles.attachTitle}>
                              <FileText size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                              {vdoc.originalFilename}{' '}
                              <span className={styles.vaultVersionTag}>v{vdoc.documentVersion}</span>
                            </div>
                            <div className={styles.attachUrl}>
                              {Math.max(1, Math.round((vdoc.fileSize || 0) / 1024))} KB &bull;{' '}
                              {vdoc.status} &bull; SHA-256:{' '}
                              {String(vdoc.integrityHash || '').slice(0, 10)}...
                            </div>
                          </div>

                          <div className={styles.btnRow}>
                            {vdoc.status === 'verified' && (
                              <>
                                <button
                                  type="button"
                                  className={styles.subtleBtn}
                                  onClick={() => handlePreviewVaultDoc(vdoc)}
                                >
                                  <Eye size={13} />
                                  <span>Preview</span>
                                </button>
                                <button
                                  type="button"
                                  className={styles.subtleBtn}
                                  onClick={() => handleDownloadVaultDoc(vdoc)}
                                >
                                  <Download size={13} />
                                  <span>Download</span>
                                </button>
                              </>
                            )}
                            {vdoc.status !== 'verified' && canApprove && (
                              <button
                                type="button"
                                className={styles.subtleBtn}
                                onClick={() => handleVerifyVaultDoc(vdoc.documentId)}
                              >
                                <ShieldCheck size={13} />
                                <span>Verify</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={styles.subtleBtn}
                              title="Verify SHA-256 integrity"
                              onClick={() => handleCheckVaultIntegrity(vdoc.documentId)}
                            >
                              <RefreshCw size={12} />
                              <span>Integrity</span>
                            </button>
                            <label className={styles.subtleBtn} style={{ cursor: 'pointer' }}>
                              <span>Replace</span>
                              <input
                                type="file"
                                accept=".pdf,application/pdf"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  if (f) handleReplaceVaultDoc(vdoc.documentId, f);
                                }}
                              />
                            </label>
                            {canApprove && (
                              <button
                                type="button"
                                className={styles.subtleBtn}
                                onClick={() => handleDeleteVaultDoc(vdoc.documentId)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </section>
              </div>

              <div className={styles.dividerCol} />

              <aside className={styles.sideCol} role="complementary" aria-label="Comments and activity">
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>
                    <MessageSquare size={16} />
                    <span>Comments and activity</span>
                  </h2>
                  <button
                    type="button"
                    className={styles.subtleBtn}
                    onClick={() => setShowDetails((prev) => !prev)}
                  >
                    {showDetails ? 'Hide details' : 'Show details'}
                  </button>
                </div>

                {composingComment ? (
                  <form className={styles.commentComposerBox} onSubmit={handleCreateComment}>
                    <textarea
                      className={styles.commentTextarea}
                      placeholder="Write a comment…"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      autoFocus
                    />
                    <div className={styles.btnRow}>
                      <button
                        type="submit"
                        className={styles.primaryBtn}
                        disabled={!commentText.trim()}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className={styles.subtleBtn}
                        onClick={() => {
                          setComposingComment(false);
                          setCommentText('');
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    className={styles.commentPlaceholder}
                    onClick={() => setComposingComment(true)}
                  >
                    Write a comment…
                  </button>
                )}

                <div className={styles.feedList}>
                  {feedItems.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--tb-text-muted)' }}>
                      No comments yet.
                    </div>
                  ) : (
                    feedItems.map((entry) => {
                      if (entry.kind === 'comment') {
                        const c = entry.data;
                        const isAuthor = c.author?._id === currentUser?._id;
                        const canDelete = isAuthor || board.myRole === 'owner';
                        const isEditingThis = editingCommentId === c._id;

                        return (
                          <div key={entry.id} className={styles.feedItem}>
                            <span className={styles.avatar}>
                              {getInitials(c.author?.name)}
                            </span>
                            <div className={styles.feedContent}>
                              <div className={styles.feedMeta}>
                                <span className={styles.feedAuthor}>{c.author?.name}</span>
                                <span className={styles.feedTime}>
                                  {formatRelativeTime(c.createdAt)}
                                  {c.updatedAt !== c.createdAt ? ' (edited)' : ''}
                                </span>
                              </div>

                              {isEditingThis ? (
                                <div>
                                  <textarea
                                    className={styles.commentTextarea}
                                    value={editCommentText}
                                    onChange={(e) => setEditCommentText(e.target.value)}
                                    autoFocus
                                  />
                                  <div className={styles.btnRow}>
                                    <button
                                      type="button"
                                      className={styles.primaryBtn}
                                      disabled={!editCommentText.trim()}
                                      onClick={() => handleSaveCommentEdit(c._id)}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.subtleBtn}
                                      onClick={() => setEditingCommentId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className={styles.commentBubble}>{c.text}</div>
                                  {(isAuthor || canDelete) && (
                                    <div className={styles.commentActions}>
                                      {isAuthor && (
                                        <button
                                          type="button"
                                          className={styles.textLinkBtn}
                                          onClick={() => {
                                            setEditingCommentId(c._id);
                                            setEditCommentText(c.text);
                                          }}
                                        >
                                          Edit
                                        </button>
                                      )}
                                      {canDelete && (
                                        <button
                                          type="button"
                                          className={styles.textLinkBtn}
                                          onClick={() => handleDeleteComment(c._id)}
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const act = entry.data;
                      return (
                        <div key={entry.id} className={styles.feedItem}>
                          <span className={styles.avatar}>
                            {getInitials(act.actor?.name)}
                          </span>
                          <div className={styles.feedContent}>
                            <div className={styles.activityText}>{act.message}</div>
                            <div className={styles.feedTime}>
                              {formatRelativeTime(act.createdAt)}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            </div>
          </>
        )}
      </div>

      {previewDoc && (
        <div
          className={styles.vaultPreviewBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={`Secure PDF Preview: ${previewDoc.doc?.originalFilename}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <div className={styles.vaultPreviewModal}>
            <div className={styles.vaultPreviewHeader}>
              <div>
                <strong>{previewDoc.doc?.originalFilename}</strong>
                {previewDoc.watermark && (
                  <div className={styles.vaultWatermarkBanner}>{previewDoc.watermark}</div>
                )}
              </div>
              <button type="button" className={styles.closeBtn} onClick={closePreview} aria-label="Close PDF preview">
                <X size={18} />
              </button>
            </div>
            <iframe
              title={previewDoc.doc?.originalFilename || 'Secure PDF Preview'}
              src={previewDoc.url}
              className={styles.vaultPreviewFrame}
            />
          </div>
        </div>
      )}
    </div>
  );
}
