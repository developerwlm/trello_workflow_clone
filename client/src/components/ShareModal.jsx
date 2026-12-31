import { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import boardApi from '../api/boardApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import { getInitials } from '../utils/boardThemes';
import styles from './ShareModal.module.css';

export default function ShareModal({ isOpen, board, onClose, onBoardUpdated }) {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(false);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return undefined;
    }
    let t;
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setEmail('');
      setRole('member');
      setError('');
      t = setTimeout(() => inputRef.current?.focus(), 20);
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen || !board) return null;

  const isOwner = board.myRole === 'owner';
  const members = board.members || [];
  const ownerCount = members.filter((m) => m.role === 'owner').length;

  async function handleInvite(e) {
    e.preventDefault();
    setError('');
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter the email address of a registered TaskBoard user.');
      return;
    }

    setSubmitting(true);
    try {
      const updatedBoard = await boardApi.inviteMember(board._id, {
        email: trimmed,
        role: isOwner ? role : 'member',
      });
      onBoardUpdated(updatedBoard);
      setEmail('');
      toast.success(`Invited ${trimmed} to the board`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not invite member'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId, nextRole) {
    setError('');
    try {
      const updatedBoard = await boardApi.updateMemberRole(board._id, userId, nextRole);
      onBoardUpdated(updatedBoard);
      toast.success('Member role updated');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not update member role'));
    }
  }

  async function handleRemove(userId, name) {
    setError('');
    try {
      const updatedBoard = await boardApi.removeMember(board._id, userId);
      onBoardUpdated(updatedBoard);
      toast.info(`Removed ${name || 'member'} from board`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not remove member'));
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
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="share-board-title">
        <div className={styles.header}>
          <h2 id="share-board-title" className={styles.title}>
            Share board
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close share modal"
          >
            <X size={18} />
          </button>
        </div>

        <form className={styles.inviteForm} onSubmit={handleInvite} noValidate>
          <input
            ref={inputRef}
            type="email"
            className={styles.emailInput}
            placeholder="Email address of TaskBoard user"
            aria-label="Invite user by email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <select
            className={styles.roleSelect}
            aria-label="Invited user role"
            value={isOwner ? role : 'member'}
            onChange={(e) => setRole(e.target.value)}
            disabled={!isOwner}
          >
            <option value="member">Member</option>
            {isOwner && <option value="owner">Owner</option>}
          </select>

          <button type="submit" className={styles.shareBtn} disabled={submitting}>
            {submitting ? 'Sharing...' : 'Share'}
          </button>
        </form>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        <h3 className={styles.sectionTitle}>Board members ({members.length})</h3>
        <div className={styles.memberList}>
          {members.map((entry) => {
            const memberUser = entry.user || {};
            const memberId = memberUser._id;
            const isSelf = memberId === currentUser?._id;
            const isLastOwner = entry.role === 'owner' && ownerCount <= 1;

            return (
              <div key={memberId} className={styles.memberRow}>
                <div className={styles.memberInfo}>
                  <span className={styles.avatar}>
                    {memberUser.avatarUrl ? (
                      <img
                        src={memberUser.avatarUrl}
                        alt={memberUser.name}
                        className={styles.avatarImg}
                      />
                    ) : (
                      getInitials(memberUser.name)
                    )}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className={styles.name}>
                      {memberUser.name} {isSelf && '(you)'}
                    </div>
                    <div className={styles.email}>{memberUser.email}</div>
                  </div>
                </div>

                <div className={styles.controls}>
                  {isOwner ? (
                    <>
                      <select
                        className={styles.smallSelect}
                        aria-label={`Role for ${memberUser.name}`}
                        value={entry.role}
                        disabled={isLastOwner}
                        onChange={(e) => handleRoleChange(memberId, e.target.value)}
                      >
                        <option value="member">Member</option>
                        <option value="owner">Owner</option>
                      </select>

                      <button
                        type="button"
                        className={styles.removeBtn}
                        disabled={isLastOwner}
                        title={
                          isLastOwner
                            ? 'Board must retain at least one owner'
                            : `Remove ${memberUser.name}`
                        }
                        aria-label={`Remove ${memberUser.name}`}
                        onClick={() => handleRemove(memberId, memberUser.name)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  ) : (
                    <span className={styles.roleTag}>{entry.role}</span>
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
