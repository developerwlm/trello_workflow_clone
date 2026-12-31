import { useEffect, useRef, useState } from 'react';
import { Building2, Globe, Lock, X } from 'lucide-react';
import workspaceApi from '../api/workspaceApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import styles from './CreateBoardPopover.module.css';

export default function CreateWorkspaceModal({ isOpen, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState('private');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(false);
  onCloseRef.current = onClose;
  const toast = useToast();

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return undefined;
    }

    let timer;
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setName('');
      setVisibility('private');
      setWebsite('');
      setDescription('');
      setTouched(false);
      timer = setTimeout(() => inputRef.current?.focus(), 20);
    }

    function onEsc(e) {
      if (e.key === 'Escape') onCloseRef.current();
    }
    window.addEventListener('keydown', onEsc);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('keydown', onEsc);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmedName = name.trim();
  const showError = touched && !trimmedName;

  async function handleSubmit(e) {
    e.preventDefault();
    setTouched(true);
    if (!trimmedName || submitting) return;

    setSubmitting(true);
    try {
      const created = await workspaceApi.createWorkspace({
        name: trimmedName,
        visibility,
        website: website.trim(),
        description: description.trim(),
      });
      toast.success(`Workspace "${created.name}" created`);
      if (onCreated) onCreated(created);
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create Workspace'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={styles.overlay}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${styles.popover} ${styles.workspaceDialog}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-workspace-heading"
      >
        <div className={styles.header}>
          <span className={styles.headerLeadIcon}>
            <Building2 size={16} aria-hidden="true" />
          </span>
          <h2 id="create-workspace-heading" className={styles.title}>
            Let&apos;s build a Workspace
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            aria-label="Close create workspace dialog"
          >
            <X size={16} />
          </button>
        </div>

        <p className={styles.wsIntro}>
          Boost productivity by organizing related boards, members, and automations in one place.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="new-ws-name" className={styles.sectionLabel}>
            Workspace name<span className={styles.requiredMark}>*</span>
          </label>
          <input
            ref={inputRef}
            id="new-ws-name"
            type="text"
            className={`${styles.input} ${showError ? styles.inputInvalid : ''}`}
            placeholder="e.g., Product Engineering"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            required
          />
          <p
            className={`${styles.validationHint} ${showError ? styles.validationError : ''}`}
          >
            {showError ? 'Workspace name is required' : 'Give your Workspace a short, clear name'}
          </p>

          <label htmlFor="new-ws-visibility" className={styles.sectionLabel}>
            Visibility
          </label>
          <div className={styles.wsVisRow} id="new-ws-visibility" role="radiogroup" aria-label="Workspace visibility">
            <button
              type="button"
              role="radio"
              aria-checked={visibility === 'private'}
              className={`${styles.wsVisChoice} ${visibility === 'private' ? styles.wsVisChoiceActive : ''}`}
              onClick={() => setVisibility('private')}
            >
              <Lock size={14} aria-hidden="true" />
              <span>Private</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={visibility === 'public'}
              className={`${styles.wsVisChoice} ${visibility === 'public' ? styles.wsVisChoiceActive : ''}`}
              onClick={() => setVisibility('public')}
            >
              <Globe size={14} aria-hidden="true" />
              <span>Public</span>
            </button>
          </div>

          <label htmlFor="new-ws-website" className={styles.sectionLabel}>
            Website <span className={styles.optionalTag}>(optional)</span>
          </label>
          <input
            id="new-ws-website"
            type="url"
            className={styles.input}
            placeholder="https://example.com"
            value={website}
            maxLength={300}
            onChange={(e) => setWebsite(e.target.value)}
          />

          <label htmlFor="new-ws-desc" className={styles.sectionLabel}>
            Workspace description <span className={styles.optionalTag}>(optional)</span>
          </label>
          <textarea
            id="new-ws-desc"
            className={styles.textarea}
            placeholder="Our team organizes sprints, bugs, and customer roadmaps here."
            value={description}
            maxLength={500}
            rows={3}
            onChange={(e) => setDescription(e.target.value)}
          />

          <button
            type="submit"
            className={styles.createBtn}
            disabled={!trimmedName || submitting}
          >
            {submitting ? 'Creating...' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
