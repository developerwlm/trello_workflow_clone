import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  Columns3,
  Globe,
  LayoutTemplate,
  Lock,
  MoreHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import boardApi from '../api/boardApi';
import listApi from '../api/listApi';
import { getApiErrorMessage } from '../api/axios';
import { useToast } from '../context/ToastContext';
import {
  BOARD_BACKGROUNDS,
  BOARD_TEMPLATES,
  isLightBoardBackground,
  isSkylineTheme,
} from '../utils/boardThemes';
import SkylineBackdrop from './SkylineBackdrop';
import styles from './CreateBoardPopover.module.css';

const VISIBILITY_OPTIONS = [
  {
    id: 'private',
    label: 'Private',
    icon: Lock,
    description: 'Board members and Workspace admins can see and edit this board.',
  },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: Users,
    description: 'All members of this Workspace can see and edit this board.',
  },
  {
    id: 'public',
    label: 'Public',
    icon: Globe,
    description: 'Anyone with the link can view this board. Only members can edit.',
  },
];

export default function CreateBoardPopover({
  isOpen,
  initialMode = 'create',
  workspaces = [],
  defaultWorkspaceId = '',
  onClose,
  onCreated,
  onOpenCreateWorkspace,
}) {
  const [mode, setMode] = useState(initialMode); // 'menu' | 'create' | 'template'
  const [title, setTitle] = useState('');
  const [touched, setTouched] = useState(false);
  const [background, setBackground] = useState(BOARD_BACKGROUNDS[0].value);
  const [showMoreBg, setShowMoreBg] = useState(false);
  const [visibility, setVisibility] = useState('workspace');
  const [visMenuOpen, setVisMenuOpen] = useState(false);
  const [workspaceId, setWorkspaceId] = useState(defaultWorkspaceId);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const inputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const visMenuOpenRef = useRef(visMenuOpen);
  const wasOpenRef = useRef(false);
  onCloseRef.current = onClose;
  visMenuOpenRef.current = visMenuOpen;
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return undefined;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setMode(initialMode);
      setTitle('');
      setTouched(false);
      setBackground(BOARD_BACKGROUNDS[0].value);
      setShowMoreBg(false);
      setVisibility('workspace');
      setVisMenuOpen(false);
      setSelectedTemplate(null);
      setWorkspaceId(defaultWorkspaceId || workspaces[0]?._id || '');

      if (initialMode === 'create') {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 20);
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (visMenuOpenRef.current) {
          setVisMenuOpen(false);
        } else {
          onCloseRef.current();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, initialMode, defaultWorkspaceId, workspaces]);

  useEffect(() => {
    if (isOpen && mode === 'create') {
      const t = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const trimmedTitle = title.trim();
  const showRequiredError = touched && !trimmedTitle;
  const activeVis = VISIBILITY_OPTIONS.find((v) => v.id === visibility) || VISIBILITY_OPTIONS[1];
  const VisIcon = activeVis.icon;
  const primarySwatches = BOARD_BACKGROUNDS.slice(0, 9);

  async function handleSubmit(e) {
    e.preventDefault();
    setTouched(true);
    if (!trimmedTitle || submitting) return;

    setSubmitting(true);
    try {
      const board = await boardApi.createBoard({
        title: trimmedTitle,
        background,
        visibility,
        ...(workspaceId ? { workspaceId } : {}),
      });
      if (selectedTemplate?.lists?.length) {
        for (const listTitle of selectedTemplate.lists) {
          await listApi.createList({ boardId: board._id, title: listTitle });
        }
      }
      toast.success(`Created board "${board.title}"`);
      if (onCreated) {
        onCreated(board);
      }
      onClose();
      navigate(`/boards/${board._id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not create board'));
    } finally {
      setSubmitting(false);
    }
  }

  function handlePickTemplate(tpl) {
    setSelectedTemplate(tpl);
    setTitle(tpl.title);
    setBackground(tpl.background);
    setTouched(false);
    setMode('create');
  }

  return (
    <div
      className={styles.overlay}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={styles.popover}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-board-title"
      >
        <div className={styles.header}>
          {mode !== 'menu' && (
            <button
              type="button"
              className={styles.backBtn}
              aria-label="Back to create options"
              onClick={() => {
                setVisMenuOpen(false);
                setShowMoreBg(false);
                setMode(mode === 'template' && selectedTemplate ? 'create' : 'menu');
              }}
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <h2 id="create-board-title" className={styles.title}>
            {mode === 'menu'
              ? 'Create'
              : mode === 'template'
                ? 'Create from template'
                : 'Create board'}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            aria-label="Close create board dialog"
          >
            <X size={16} />
          </button>
        </div>

        {mode === 'menu' && (
          <div className={styles.createMenuList}>
            <button
              type="button"
              className={styles.createMenuOption}
              onClick={() => {
                setSelectedTemplate(null);
                setTitle('');
                setTouched(false);
                setMode('create');
              }}
            >
              <div className={styles.createMenuHead}>
                <Columns3 size={15} aria-hidden="true" />
                <span>Create board</span>
              </div>
              <p className={styles.createMenuDesc}>
                A board is made up of cards ordered on lists. Use it to manage projects, track
                information, or organize anything.
              </p>
            </button>

            <button
              type="button"
              className={styles.createMenuOption}
              onClick={() => setMode('template')}
            >
              <div className={styles.createMenuHead}>
                <LayoutTemplate size={15} aria-hidden="true" />
                <span>Start with a template</span>
              </div>
              <p className={styles.createMenuDesc}>
                Get started faster with a board template curated for CRM, sprints, study, or
                product design.
              </p>
            </button>

            <button
              type="button"
              className={styles.createMenuOption}
              onClick={() => {
                onClose();
                if (onOpenCreateWorkspace) onOpenCreateWorkspace();
              }}
            >
              <div className={styles.createMenuHead}>
                <Building2 size={15} aria-hidden="true" />
                <span>Create Workspace</span>
              </div>
              <p className={styles.createMenuDesc}>
                A Workspace is a group of boards and people. Organize your company, team, or side
                project.
              </p>
            </button>
          </div>
        )}

        {mode === 'template' && (
          <div className={styles.templatePickerWrap}>
            <div className={styles.sectionLabel}>Top templates</div>
            <div className={styles.templatePickerList}>
              {BOARD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={styles.templatePickerItem}
                  onClick={() => handlePickTemplate(tpl)}
                >
                  <span
                    className={styles.templateThumb}
                    style={{ background: tpl.background }}
                    aria-hidden="true"
                  >
                    {isSkylineTheme(tpl.background) && <SkylineBackdrop compact />}
                  </span>
                  <span className={styles.templatePickerMeta}>
                    <span className={styles.templatePickerTitle}>{tpl.title}</span>
                    <span className={styles.templatePickerCat}>{tpl.category}</span>
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                onClose();
                navigate('/templates');
              }}
            >
              Explore all templates
            </button>
          </div>
        )}

        {mode === 'create' && (
          <>
            <div className={styles.previewWrap} aria-hidden="true">
              <div
                className={`${styles.previewBoard} ${
                  isLightBoardBackground(background) ? styles.previewBoardLight : ''
                }`}
                style={{ background }}
              >
                {isSkylineTheme(background) && <SkylineBackdrop compact />}
                <div className={styles.previewCol}>
                  <div className={styles.previewBar} />
                  <div className={`${styles.previewBar} ${styles.previewBarShort}`} />
                </div>
                <div className={styles.previewCol}>
                  <div className={styles.previewBar} />
                  <div className={styles.previewBar} />
                  <div className={`${styles.previewBar} ${styles.previewBarShort}`} />
                </div>
                <div className={styles.previewCol}>
                  <div className={styles.previewBar} />
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} noValidate>
              <span className={styles.sectionLabel}>Background</span>
              <div className={styles.swatchGrid} role="radiogroup" aria-label="Board background">
                {primarySwatches.map((swatch) => {
                  const selected = swatch.value === background;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={swatch.label}
                      className={`${styles.swatch} ${selected ? styles.swatchSelected : ''}`}
                      style={{ background: swatch.value }}
                      onClick={() => setBackground(swatch.value)}
                    >
                      {isSkylineTheme(swatch.value) && <SkylineBackdrop compact />}
                      {selected && (
                        <Check
                          size={14}
                          strokeWidth={3}
                          color={isLightBoardBackground(swatch.value) ? '#172B4D' : '#FFFFFF'}
                          style={{ position: 'relative', zIndex: 2 }}
                        />
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={styles.moreSwatchesBtn}
                  aria-expanded={showMoreBg}
                  aria-label="More backgrounds"
                  title="More backgrounds"
                  onClick={() => setShowMoreBg((prev) => !prev)}
                >
                  <MoreHorizontal size={15} />
                </button>
              </div>

              {showMoreBg && (
                <div className={styles.moreBgDrawer} aria-label="All board backgrounds">
                  <div className={styles.moreBgTitle}>All Photos &amp; Gradients</div>
                  <div className={styles.moreBgGrid}>
                    {BOARD_BACKGROUNDS.map((swatch) => {
                      const selected = swatch.value === background;
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          aria-label={swatch.label}
                          className={`${styles.swatch} ${selected ? styles.swatchSelected : ''}`}
                          style={{ background: swatch.value }}
                          onClick={() => {
                            setBackground(swatch.value);
                            setShowMoreBg(false);
                          }}
                        >
                          {isSkylineTheme(swatch.value) && <SkylineBackdrop compact />}
                          {selected && (
                            <Check
                              size={13}
                              strokeWidth={3}
                              color={isLightBoardBackground(swatch.value) ? '#172B4D' : '#FFFFFF'}
                              style={{ position: 'relative', zIndex: 2 }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label htmlFor="new-board-title" className={styles.sectionLabel}>
                Board title<span className={styles.requiredMark}>*</span>
              </label>
              <input
                ref={inputRef}
                id="new-board-title"
                type="text"
                className={`${styles.input} ${showRequiredError ? styles.inputInvalid : ''}`}
                placeholder="e.g., Product Roadmap"
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => setTouched(true)}
                required
              />
              <p
                className={`${styles.validationHint} ${showRequiredError ? styles.validationError : ''}`}
              >
                {showRequiredError
                  ? 'Board title is required'
                  : selectedTemplate
                    ? `Includes lists: ${selectedTemplate.lists.join(', ')}`
                    : 'Enter a clear name for your board'}
              </p>

              {workspaces.length > 0 && (
                <div className={styles.fieldGroup}>
                  <label htmlFor="new-board-workspace" className={styles.sectionLabel}>
                    Workspace
                  </label>
                  <select
                    id="new-board-workspace"
                    className={styles.selectField}
                    value={workspaceId}
                    onChange={(e) => setWorkspaceId(e.target.value)}
                  >
                    {workspaces.map((ws) => (
                      <option key={ws._id} value={ws._id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.fieldGroup}>
                <span className={styles.sectionLabel}>Visibility</span>
                <div className={styles.visDropdownWrap}>
                  <button
                    type="button"
                    className={styles.visTrigger}
                    aria-haspopup="listbox"
                    aria-expanded={visMenuOpen}
                    onClick={() => setVisMenuOpen((p) => !p)}
                  >
                    <span className={styles.visTriggerLeft}>
                      <VisIcon size={14} aria-hidden="true" />
                      <span>{activeVis.label}</span>
                    </span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>

                  {visMenuOpen && (
                    <div className={styles.visMenu} role="listbox" aria-label="Board visibility">
                      {VISIBILITY_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = opt.id === visibility;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            className={`${styles.visOption} ${active ? styles.visOptionActive : ''}`}
                            onClick={() => {
                              setVisibility(opt.id);
                              setVisMenuOpen(false);
                            }}
                          >
                            <Icon size={15} className={styles.visOptionIcon} aria-hidden="true" />
                            <div>
                              <div className={styles.visOptionTitle}>{opt.label}</div>
                              <div className={styles.visOptionDesc}>{opt.description}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="submit"
                className={styles.createBtn}
                disabled={!trimmedTitle || submitting}
              >
                {submitting ? 'Creating...' : 'Create'}
              </button>

              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => {
                  setVisMenuOpen(false);
                  setMode('template');
                }}
              >
                Start with a template
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
