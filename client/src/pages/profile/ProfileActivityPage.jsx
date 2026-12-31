import { useCallback, useEffect, useState } from 'react';
import { Globe, History, Lock, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '../../api/axios';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import useAuth from '../../hooks/useAuth';
import { formatRelativeTime, getInitials } from '../../utils/boardThemes';
import styles from './ProfilePages.module.css';

export default function ProfileActivityPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [activities, setActivities] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const data = await userApi.getMyActivity({ limit: 10 });
      setActivities(data.activities || []);
      setWorkspaces(data.workspaces || []);
      setHasMore(Boolean(data.hasMore));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load activity'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  async function handleLoadMore() {
    if (!hasMore || loadingMore || activities.length === 0) return;
    setLoadingMore(true);
    try {
      const last = activities[activities.length - 1];
      const data = await userApi.getMyActivity({
        limit: 10,
        before: last.createdAt,
      });
      setActivities((prev) => [...prev, ...(data.activities || [])]);
      setHasMore(Boolean(data.hasMore));
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load more activity'));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <ProfileShell title="Activity">
      <h1 className={styles.pageTitle}>Activity</h1>

      <h2 className={styles.sectionHeading}>
        <Users size={18} aria-hidden="true" />
        <span>Workspaces</span>
      </h2>

      {(workspaces.length > 0
        ? workspaces
        : [{ _id: 'default', name: 'TaskBoard Workspace', visibility: 'private' }]
      ).map((ws) => (
        <Link
          key={ws._id}
          to={
            ws._id === 'default'
              ? '/boards'
              : `/boards?tab=workspace_boards&ws=${ws._id}`
          }
          className={styles.workspaceListItem}
        >
          <span>{ws.name}</span>
          <span className={styles.privateTag}>
            {ws.visibility === 'public' ? (
              <Globe size={13} aria-hidden="true" />
            ) : (
              <Lock size={13} aria-hidden="true" />
            )}
            <span>{ws.visibility === 'public' ? 'Public' : 'Private'}</span>
          </span>
        </Link>
      ))}

      <h2 className={styles.sectionHeading}>
        <History size={18} aria-hidden="true" />
        <span>Activity</span>
      </h2>

      {loading ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyBoxTitle}>Loading activity...</p>
        </div>
      ) : activities.length === 0 ? (
        <div className={styles.emptyBox}>
          <h3 className={styles.emptyBoxTitle}>No recent activity recorded yet.</h3>
        </div>
      ) : (
        <>
          <div>
            {activities.map((item) => {
              const boardId = item.board?._id || item.board;
              const cardId = item.card?._id || item.card;
              const cardTitle = item.card?.title;

              return (
                <div key={item._id} className={styles.activityRow}>
                  <span className={styles.avatar}>
                    {getInitials(item.actor?.name || user?.name)}
                  </span>
                  <div className={styles.activityBody}>
                    <div>
                      <span>{item.message}</span>
                      {cardId && cardTitle && boardId && (
                        <>
                          {' '}
                          <Link
                            to={`/boards/${boardId}?card=${cardId}`}
                            className={styles.cardLink}
                          >
                            ({cardTitle})
                          </Link>
                        </>
                      )}
                    </div>
                    <div className={styles.activityMeta}>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                      {boardId && item.board?.title && (
                        <>
                          <span>&bull; on board</span>
                          <Link to={`/boards/${boardId}`}>{item.board.title}</Link>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className={styles.loadMoreWrap}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={loadingMore}
                onClick={handleLoadMore}
              >
                {loadingMore ? 'Loading...' : 'Load more activity'}
              </button>
            </div>
          )}
        </>
      )}
    </ProfileShell>
  );
}
