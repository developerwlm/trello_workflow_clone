import { useCallback, useMemo, useState } from 'react';
import { getDueStatus } from '../utils/cardHelpers';

export const INITIAL_FILTERS = {
  keyword: '',
  noMembers: false,
  assignedToMe: false,
  memberIds: [],
  statusComplete: false,
  statusIncomplete: false,
  dueNoDates: false,
  dueOverdue: false,
  dueDay: false,
  dueWeek: false,
  dueMonth: false,
  noLabels: false,
  labelColors: [],
};

export default function useBoardFilters(currentUserId) {
  const [filters, setFilters] = useState(INITIAL_FILTERS);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.keyword.trim()) count += 1;
    if (filters.noMembers) count += 1;
    if (filters.assignedToMe) count += 1;
    count += filters.memberIds.length;
    if (filters.statusComplete) count += 1;
    if (filters.statusIncomplete) count += 1;
    if (filters.dueNoDates) count += 1;
    if (filters.dueOverdue) count += 1;
    if (filters.dueDay) count += 1;
    if (filters.dueWeek) count += 1;
    if (filters.dueMonth) count += 1;
    if (filters.noLabels) count += 1;
    count += filters.labelColors.length;
    return count;
  }, [filters]);

  const hasActiveFilters = activeFilterCount > 0;

  const toggleBoolean = useCallback((key) => {
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const toggleArrayItem = useCallback((key, value) => {
    setFilters((prev) => {
      const exists = prev[key].includes(value);
      return {
        ...prev,
        [key]: exists
          ? prev[key].filter((item) => item !== value)
          : [...prev[key], value],
      };
    });
  }, []);

  const setKeyword = useCallback((keyword) => {
    setFilters((prev) => ({ ...prev, keyword }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const matchesCard = useCallback(
    (card) => {
      if (!hasActiveFilters) return true;

      // 1. Keyword filter
      const q = filters.keyword.trim().toLowerCase();
      if (q) {
        const titleMatch = card.title?.toLowerCase().includes(q);
        const descMatch = card.description?.toLowerCase().includes(q);
        const labelMatch = (card.labels || []).some(
          (l) => l.name?.toLowerCase().includes(q) || l.color?.toLowerCase().includes(q)
        );
        const memberMatch = (card.members || []).some((m) =>
          m.name?.toLowerCase().includes(q)
        );
        if (!titleMatch && !descMatch && !labelMatch && !memberMatch) {
          return false;
        }
      }

      // 2. Members filter (OR across member selections)
      const hasMemberFilter =
        filters.noMembers || filters.assignedToMe || filters.memberIds.length > 0;
      if (hasMemberFilter) {
        const cardMemberIds = (card.members || []).map((m) =>
          typeof m === 'string' ? m : m._id
        );
        let matchedMember = false;
        if (filters.noMembers && cardMemberIds.length === 0) matchedMember = true;
        if (filters.assignedToMe && currentUserId && cardMemberIds.includes(currentUserId)) {
          matchedMember = true;
        }
        if (filters.memberIds.some((id) => cardMemberIds.includes(id))) {
          matchedMember = true;
        }
        if (!matchedMember) return false;
      }

      // 3. Card completion status filter
      if (filters.statusComplete || filters.statusIncomplete) {
        let matchedStatus = false;
        if (filters.statusComplete && card.isCompleted) matchedStatus = true;
        if (filters.statusIncomplete && !card.isCompleted) matchedStatus = true;
        if (!matchedStatus) return false;
      }

      // 4. Due date filter (OR across due selections)
      const hasDueFilter =
        filters.dueNoDates ||
        filters.dueOverdue ||
        filters.dueDay ||
        filters.dueWeek ||
        filters.dueMonth;
      if (hasDueFilter) {
        let matchedDue = false;
        const dueStatus = getDueStatus(card.dueDate, card.isCompleted);
        const dueMs = card.dueDate ? new Date(card.dueDate).getTime() : null;
        const nowMs = Date.now();

        if (filters.dueNoDates && !card.dueDate) matchedDue = true;
        if (filters.dueOverdue && dueStatus === 'overdue') matchedDue = true;
        if (filters.dueDay && dueMs && dueMs >= nowMs && dueMs - nowMs <= 24 * 60 * 60 * 1000) {
          matchedDue = true;
        }
        if (
          filters.dueWeek &&
          dueMs &&
          dueMs >= nowMs &&
          dueMs - nowMs <= 7 * 24 * 60 * 60 * 1000
        ) {
          matchedDue = true;
        }
        if (
          filters.dueMonth &&
          dueMs &&
          dueMs >= nowMs &&
          dueMs - nowMs <= 30 * 24 * 60 * 60 * 1000
        ) {
          matchedDue = true;
        }
        if (!matchedDue) return false;
      }

      // 5. Labels filter (OR across label selections)
      const hasLabelFilter = filters.noLabels || filters.labelColors.length > 0;
      if (hasLabelFilter) {
        const cardColors = (card.labels || []).map((l) => l.color);
        let matchedLabel = false;
        if (filters.noLabels && cardColors.length === 0) matchedLabel = true;
        if (filters.labelColors.some((c) => cardColors.includes(c))) matchedLabel = true;
        if (!matchedLabel) return false;
      }

      return true;
    },
    [filters, hasActiveFilters, currentUserId]
  );

  return {
    filters,
    hasActiveFilters,
    activeFilterCount,
    setKeyword,
    toggleBoolean,
    toggleArrayItem,
    clearFilters,
    matchesCard,
  };
}
