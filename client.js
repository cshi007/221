/**
 * Client half of the workspace switcher bundle.
 *
 * Two registrations:
 *
 * 1. `sidebar.workspaces` (a `single` slot) — while the custom panel is on, a
 *    lower priority than the shipped browser makes this entry the one the
 *    sidebar renders: a dropdown that returns to the conversation last open
 *    in the chosen workspace (or starts a new session when it has none), the
 *    running state of the workspace the open session belongs to, and every
 *    session of that workspace. Disposing the entry hands the region back to
 *    the system panel. The dropdown itself is the host's own
 *    `workspace.picker` Factory, so it keeps the host's menu, the
 *    "Add workspace…" action, and its keyboard handling.
 * 2. `sidebar.footer.action` — a toggle beside Settings that switches between
 *    the system panel and the custom panel. The choice is remembered in
 *    localStorage.
 * 3. `shell.overlay` — the confirmation dialog for removing the current
 *    Workspace from the list. It lives in the frame-wide layer so it survives
 *    the sidebar region being switched or unmounted.
 *
 * Data comes from the framework's root hooks (`useWorkspaces`, `useSessions`,
 * `useSessionStatus`). The switcher changes no session and removes a Workspace
 * registration only through the host's own service, after confirmation.
 */
window.__ModuleLoader__.load({
  id: '@local/workspace-switcher',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useEffect, useMemo, useRef, useState } = React;

    const NS = 'workspaceSwitcher';
    const DEFAULT_WORKSPACE_TITLE = 'default-workspace';
    const STORAGE_KEY = 'dsh-workspace-switcher:panel';
    const LAST_SESSION_KEY = 'dsh-workspace-switcher:last-session';

    const zh = {
      label: '工作区',
      choose: '选择工作区',
      placeholder: '选择工作区…',
      idle: '空闲',
      runningCount: '运行中 · {n} 个会话',
      waitingCount: '等待你处理 · {n} 个会话',
      none: '当前没有打开的会话',
      ungrouped: '未分组会话',
      others: '其他有活动：{names}',
      othersMore: '等 {n} 个',
      separator: '、',
      'sessions.label': '会话（{n}）',
      'sessions.empty': '这个工作区还没有会话',
      defaultName: '默认工作区',
      loading: '正在加载工作区…',
      reconnecting: '连接中断，正在重连…',
      error: '读取工作区失败：{message}',
      'toggle.toSystem': '切换为系统面板',
      'toggle.toCustom': '切换为自定义面板',
      'delete.action': '删除工作区',
      'delete.title': '删除工作区',
      'delete.desc': '将把“{name}”从工作区列表中移除。文件夹与会话记录会保留，其会话将显示在“未分组”下。',
      'delete.cancel': '取消',
      'delete.confirm': '删除工作区',
      'delete.close': '关闭',
      'delete.pending': '正在删除工作区…',
    };

    const en = {
      label: 'Workspaces',
      choose: 'Choose a workspace',
      placeholder: 'Choose a workspace…',
      idle: 'Idle',
      runningCount: 'Running · {n} sessions',
      waitingCount: 'Waiting for you · {n} sessions',
      none: 'No session is open',
      ungrouped: 'Ungrouped session',
      others: 'Also active: {names}',
      othersMore: 'and {n} more',
      separator: ', ',
      'sessions.label': 'Sessions ({n})',
      'sessions.empty': 'No sessions in this workspace yet',
      defaultName: 'Default workspace',
      loading: 'Loading workspaces…',
      reconnecting: 'Connection lost, reconnecting…',
      error: 'Could not read workspaces: {message}',
      'toggle.toSystem': 'Switch to the system panel',
      'toggle.toCustom': 'Switch to the custom panel',
      'delete.action': 'Delete workspace',
      'delete.title': 'Delete workspace',
      'delete.desc': 'This removes “{name}” from the workspace list. The folder and session logs will be kept. Its sessions will appear under Ungrouped.',
      'delete.cancel': 'Cancel',
      'delete.confirm': 'Delete workspace',
      'delete.close': 'Close',
      'delete.pending': 'Deleting workspace…',
    };

    const css = `
.wsw-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  box-sizing: border-box;
  max-height: 100cqh;
  padding: 8px var(--dsh-sidebar-inline-padding, 8px);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.wsw-label,
.wsw-status,
.wsw-others,
.wsw-hint,
.wsw-error,
.wsw-sessions-empty {
  flex: none;
  margin: 0;
  padding-inline: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.wsw-error {
  color: var(--dsw-alias-state-error-primary);
}
.wsw-trigger {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--dsh-sidebar-label-gap, 6px);
  width: 100%;
  height: 36px;
  padding-inline: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.wsw-trigger:focus-visible,
.wsw-rail:focus-visible,
.wsw-link:focus-visible,
.wsw-foot:focus-visible,
.wsw-session-row:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.wsw-trigger[aria-expanded='true'] {
  border-color: var(--dsw-alias-state-business-primary);
}
.wsw-folder,
.wsw-chevron,
.wsw-foot-icon {
  flex: none;
  color: var(--dsw-alias-label-secondary);
}
.wsw-trigger-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wsw-trigger-placeholder {
  color: var(--dsw-alias-label-tertiary);
}
.wsw-status {
  display: flex;
  align-items: center;
  gap: 6px;
}
.wsw-status-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wsw-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
}
.wsw-dot[data-tone='running'] {
  background: var(--dsw-alias-state-success-primary);
  animation: wsw-pulse 1.6s ease-in-out infinite;
}
.wsw-dot[data-tone='waiting'] {
  background: var(--dsw-alias-state-warn-primary);
}
.wsw-others {
  overflow-wrap: anywhere;
}
.wsw-sessions {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.wsw-session-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.wsw-session-row {
  display: flex;
  align-items: center;
  gap: var(--dsh-sidebar-label-gap, 6px);
  width: 100%;
  height: 32px;
  padding-inline: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.wsw-session-row[aria-current='true'] {
  background: var(--dsw-alias-interactive-bg-active);
}
.wsw-session-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wsw-link {
  flex: none;
  align-self: flex-start;
  margin-inline-start: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.wsw-rail {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin: 8px auto;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.wsw-rail-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
}
.wsw-rail-dot[data-tone='running'] {
  background: var(--dsw-alias-state-success-primary);
}
.wsw-rail-dot[data-tone='waiting'] {
  background: var(--dsw-alias-state-warn-primary);
}
.wsw-foot {
  display: flex;
  align-items: center;
  gap: var(--dsh-sidebar-label-gap, 6px);
  width: 100%;
  height: 32px;
  padding-inline: calc(var(--dsh-sidebar-row-padding, 12px) - var(--dsh-sidebar-paint-inset, 3px));
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.wsw-foot[data-wide='false'] {
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-inline: auto;
  padding: 0;
}
.wsw-foot-icon {
  display: flex;
  width: 16px;
  height: 16px;
}
.wsw-foot-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (hover: hover) {
  .wsw-trigger:hover,
  .wsw-rail:hover,
  .wsw-foot:hover,
  .wsw-session-row:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
@keyframes wsw-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
  .wsw-dot[data-tone='running'] {
    animation: none;
  }
}
.wsw-picker-row {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
}
.wsw-picker-row .wsw-trigger {
  flex: 1;
  min-width: 0;
}
.wsw-icon-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-md, 8px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.wsw-icon-button:focus-visible,
.wsw-modal-button:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.wsw-modal-root {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
}
.wsw-modal-mask {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  backdrop-filter: var(--dsw-mask-blur);
}
.wsw-modal-mask::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
}
.wsw-modal-dialog {
  box-sizing: border-box;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: min(380px, 100%);
  padding: 0 0 24px;
  overflow: hidden;
  border: 0;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
}
.wsw-modal-dialog:focus {
  outline: none;
}
.wsw-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 22px 14px 12px 24px;
}
.wsw-modal-title {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.wsw-modal-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.wsw-modal-close:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.wsw-modal-description {
  margin: 0;
  padding: 0 24px;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.wsw-modal-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin-top: 20px;
  padding: 0 24px;
}
.wsw-modal-body:empty {
  display: none;
}
.wsw-modal-status {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.wsw-modal-error {
  margin-top: 8px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
  overflow-wrap: anywhere;
}
.wsw-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 0 24px;
}
.wsw-modal-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3));
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 22px;
  cursor: pointer;
}
.wsw-modal-button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
.wsw-modal-button-danger {
  --dsh-button-outline-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
@media (hover: hover) {
  .wsw-icon-button:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-state-error-primary);
  }
  .wsw-modal-button:hover:not(:disabled),
  .wsw-modal-close:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
`;

    /**
     * Read the host's localized name for the first-use Workspace, falling back
     * to this plugin's own label when the host namespace is unavailable.
     * @param ctx - client plugin context.
     * @param fallback - this plugin's own default name.
     * @returns the label to show for a Workspace still titled `default-workspace`.
     */
    function hostDefaultWorkspaceName(ctx, fallback) {
      try {
        const value = ctx.locale.bind('workspace')('workspace.defaultName');
        return typeof value === 'string' && value !== '' && value !== 'workspace.defaultName' ? value : fallback;
      } catch (_error) {
        return fallback;
      }
    }

    /** Which panel the sidebar's workspace region shows: `custom` or `system`. */
    function createModeStore() {
      let mode = 'custom';
      try {
        if (localStorage.getItem(STORAGE_KEY) === 'system') mode = 'system';
      } catch (_error) {
        // Storage is unavailable: the custom panel stays the default for this page.
      }
      const listeners = new Set();
      const notify = () => { for (const listener of [...listeners]) listener(); };
      return {
        source: {
          getSnapshot: () => mode,
          subscribe: listener => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
          },
        },
        toggle: () => {
          mode = mode === 'custom' ? 'system' : 'custom';
          try {
            localStorage.setItem(STORAGE_KEY, mode);
          } catch (_error) {
            // The choice lasts for this page only.
          }
          notify();
        },
      };
    }

    /** The Workspace removal the user asked to confirm, or none. */
    function createDeleteStore() {
      let request = null;
      const listeners = new Set();
      const notify = () => { for (const listener of [...listeners]) listener(); };
      return {
        source: {
          getSnapshot: () => request,
          subscribe: listener => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
          },
        },
        ask: value => {
          request = value;
          notify();
        },
        settle: () => {
          if (request === null) return;
          request = null;
          notify();
        },
      };
    }

    /** The session last open in each Workspace, remembered across reloads. */
    function readLastSessions() {
      try {
        const parsed = JSON.parse(localStorage.getItem(LAST_SESSION_KEY) ?? '{}');
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch (_error) {
        return {};
      }
    }

    /** Shared stroke attributes for the small glyphs. */
    function glyph(size, children) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, children);
    }

    /** Folder glyph. */
    function FolderIcon({ size }) {
      return glyph(size, h('path', { d: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h3.4a1.5 1.5 0 0 1 1.06.44l.94.94a.5.5 0 0 0 .35.15h5.25A1.5 1.5 0 0 1 17 7.03V14.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5z' }));
    }

    /** List glyph: the system panel's workspace and session list. */
    function ListIcon({ size }) {
      return glyph(size, [
        h('path', { key: 'a', d: 'M7 5.5h10M7 10h10M7 14.5h10' }),
        h('path', { key: 'b', d: 'M3.5 5.5h.01M3.5 10h.01M3.5 14.5h.01' }),
      ]);
    }

    /** Dropdown glyph: the custom panel's workspace dropdown. */
    function DropdownIcon({ size }) {
      return glyph(size, [
        h('path', { key: 'a', d: 'M3 5.5A1.5 1.5 0 0 1 4.5 4h11A1.5 1.5 0 0 1 17 5.5v2A1.5 1.5 0 0 1 15.5 9h-11A1.5 1.5 0 0 1 3 7.5z' }),
        h('path', { key: 'b', d: 'M7.5 12.5l2.5 2.5 2.5-2.5' }),
      ]);
    }

    /** Trash glyph: removes the current Workspace from the list. */
    function TrashIcon({ size }) {
      return glyph(size, [
        h('path', { key: 'a', d: 'M4 6h12' }),
        h('path', { key: 'b', d: 'M8 6V4.5h4V6' }),
        h('path', { key: 'c', d: 'M6 6l.6 9.5a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9L14 6' }),
      ]);
    }

    /** Close glyph: the dialog's corner button. */
    function CloseIcon({ size }) {
      return glyph(size, [
        h('path', { key: 'a', d: 'M5.5 5.5l9 9' }),
        h('path', { key: 'b', d: 'M14.5 5.5l-9 9' }),
      ]);
    }

    /**
     * Project the three host snapshots into the facts the switcher shows.
     * @param useWorkspaces - root selector hook over the Workspace snapshot.
     * @param useSessions - root selector hook over the Session list.
     * @param useSessionStatus - root selector hook over live Session status.
     * @param defaultName - label for the first-use Workspace.
     * @returns the open session's workspace, its activity, its sessions, and other active workspaces.
     */
    function useModel(useWorkspaces, useSessions, useSessionStatus, defaultName) {
      const workspaces = useWorkspaces(snapshot => snapshot);
      const list = useSessions(snapshot => snapshot);
      const statuses = useSessionStatus(snapshot => snapshot);
      return useMemo(() => {
        const byId = list.byId;
        const archived = new Set(workspaces.archivedSessionIds);
        const isRunning = id => statuses.get(id)?.running ?? byId[id]?.running ?? false;
        const isWaiting = id => statuses.get(id)?.pendingInteraction !== undefined;
        const toneOf = id => (isRunning(id) ? 'running' : isWaiting(id) ? 'waiting' : 'idle');
        // A running subagent keeps its parent's workspace busy even when the parent's own turn is idle.
        const busyParents = new Set();
        for (const row of Object.values(byId)) {
          if (row.origin === 'subagent' && row.parentId !== undefined && isRunning(row.id)) busyParents.add(row.parentId);
        }
        const owner = new Map();
        const rows = workspaces.items.map(workspace => {
          const visible = workspace.sessionIds.filter(id =>
            byId[id] !== undefined && !archived.has(id) && byId[id].origin !== 'subagent');
          let running = 0;
          let waiting = 0;
          for (const id of visible) {
            if (isRunning(id) || busyParents.has(id)) running += 1;
            else if (isWaiting(id)) waiting += 1;
          }
          for (const id of workspace.sessionIds) owner.set(id, workspace.workspaceId);
          return {
            id: workspace.workspaceId,
            title: workspace.title === DEFAULT_WORKSPACE_TITLE ? defaultName : workspace.title,
            path: workspace.path,
            sessionIds: workspace.sessionIds,
            running,
            waiting,
          };
        });
        const current = Object.values(byId).find(row => (row.retainedBy?.mainView ?? 0) > 0);
        const currentWorkspaceId = current === undefined
          ? undefined
          : owner.get(current.id) ?? rows.find(row => row.path === current.cwd)?.id;
        const currentWorkspace = rows.find(row => row.id === currentWorkspaceId);
        const selfRunning = current !== undefined && (isRunning(current.id) || busyParents.has(current.id));
        const selfWaiting = current !== undefined && !selfRunning && isWaiting(current.id);
        // Every session of the open session's workspace, newest first; the open
        // blank session stays listed, other blank rows stay hidden as the host hides them.
        const sessions = currentWorkspace === undefined ? [] : currentWorkspace.sessionIds
          .filter(id => byId[id] !== undefined && !archived.has(id) && byId[id].origin !== 'subagent'
            && (!byId[id].blank || id === current?.id))
          .sort((left, right) => (byId[right].updatedAt ?? 0) - (byId[left].updatedAt ?? 0))
          .map(id => ({
            id,
            title: byId[id].displayTitle,
            tone: busyParents.has(id) ? 'running' : toneOf(id),
            current: id === current?.id,
          }));
        return {
          phase: workspaces.phase,
          state: workspaces.state,
          error: workspaces.error,
          sessionPhase: list.phase,
          current,
          currentWorkspace,
          running: currentWorkspace === undefined ? (selfRunning ? 1 : 0) : currentWorkspace.running,
          waiting: currentWorkspace === undefined ? (selfWaiting ? 1 : 0) : currentWorkspace.waiting,
          sessions,
          others: rows.filter(row => row !== currentWorkspace && (row.running > 0 || row.waiting > 0)),
        };
      }, [workspaces, list, statuses, defaultName]);
    }

    /** The trash button beside the dropdown; it renders only while the Peer may delete this Workspace. */
    function DeleteWorkspaceButton({ t, workspaceId, title, requestDelete, useWorkspaceAccess }) {
      const canDelete = useWorkspaceAccess(workspaceId, 'workspace/delete') === true;
      if (!canDelete) return null;
      return h('button', {
        type: 'button',
        className: 'wsw-icon-button',
        'aria-label': t('delete.action'),
        title: t('delete.action'),
        onClick: () => { requestDelete(workspaceId, title); },
      }, h(TrashIcon, { size: 16 }));
    }

    /** One confirmation, remounted for every request so its state starts clean. */
    function DeleteDialogBody({ t, request, useWorkspaces, confirmDelete, cancelDelete }) {
      const workspaces = useWorkspaces(snapshot => snapshot.items);
      const [deleting, setDeleting] = useState(false);
      const [committedId, setCommittedId] = useState(null);
      const [error, setError] = useState(null);
      const dialogRef = useRef(null);
      const cancelRef = useRef(null);

      // Focus the safe action on open and give focus back on close.
      useEffect(() => {
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        cancelRef.current?.focus();
        return () => { if (previous !== null && previous.isConnected) previous.focus(); };
      }, []);

      // Keep the confirmation up until the list projection has dropped the id,
      // so no frame shows the removed Workspace behind the dialog.
      useEffect(() => {
        if (committedId === null || workspaces.some(workspace => workspace.workspaceId === committedId)) return;
        cancelDelete();
      }, [committedId, workspaces, cancelDelete]);

      // Escape closes; Tab stays inside the dialog even when focus slipped out.
      useEffect(() => {
        const onKeyDown = event => {
          // A host modal or shortcut that already consumed the key keeps it.
          if (event.defaultPrevented || event.isComposing) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!deleting) cancelDelete();
            return;
          }
          if (event.key !== 'Tab') return;
          const root = dialogRef.current;
          if (root === null) return;
          const focusable = [...root.querySelectorAll('button:not(:disabled)')];
          if (focusable.length === 0) {
            event.preventDefault();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          const active = root.ownerDocument.activeElement;
          const inside = active !== null && root.contains(active);
          if (event.shiftKey ? (!inside || active === first) : (!inside || active === last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => { window.removeEventListener('keydown', onKeyDown, true); };
      }, [deleting, cancelDelete]);

      const close = () => { if (!deleting) cancelDelete(); };
      const confirm = () => {
        if (deleting) return;
        setDeleting(true);
        setCommittedId(null);
        setError(null);
        confirmDelete(request.workspaceId).then(() => {
          setCommittedId(request.workspaceId);
        }).catch(reason => {
          setDeleting(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        });
      };

      return h('div', { className: 'wsw-modal-root', role: 'presentation' },
        h('style', null, css),
        h('div', { className: 'wsw-modal-mask', 'aria-hidden': 'true', onClick: close }),
        h('div', {
          ref: dialogRef,
          className: 'wsw-modal-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'wsw-delete-title',
          'aria-describedby': 'wsw-delete-desc',
          tabIndex: -1,
        },
          h('div', { className: 'wsw-modal-header' },
            h('h2', { id: 'wsw-delete-title', className: 'wsw-modal-title' }, t('delete.title')),
            h('button', {
              type: 'button',
              className: 'wsw-modal-close',
              'aria-label': t('delete.close'),
              disabled: deleting,
              onClick: close,
            }, h(CloseIcon, { size: 14 })),
          ),
          h('p', { id: 'wsw-delete-desc', className: 'wsw-modal-description' }, t('delete.desc', { name: request.title })),
          h('div', { className: 'wsw-modal-body' },
            deleting ? h('div', { className: 'wsw-modal-status', role: 'status' }, t('delete.pending')) : null,
            error === null ? null : h('div', { className: 'wsw-modal-error', role: 'alert' }, error),
          ),
          h('div', { className: 'wsw-modal-footer' },
            h('button', {
              type: 'button',
              className: 'wsw-modal-button',
              ref: cancelRef,
              disabled: deleting,
              onClick: close,
            }, t('delete.cancel')),
            h('button', {
              type: 'button',
              className: 'wsw-modal-button wsw-modal-button-danger',
              disabled: deleting,
              onClick: confirm,
            }, t('delete.confirm')),
          ),
        ),
      );
    }

    /** The frame-wide confirmation entry: it renders the dialog only while a removal is pending. */
    function DeleteWorkspaceDialog({ t, useDeleteRequest, useWorkspaces, confirmDelete, cancelDelete }) {
      const request = useDeleteRequest(value => value);
      if (request === null) return null;
      return h(DeleteDialogBody, { key: request.workspaceId, t, request, useWorkspaces, confirmDelete, cancelDelete });
    }

    /** The custom panel: a workspace dropdown, the active workspace's state, and its sessions. */
    function WorkspaceSwitcher({ t, wide, expandSidebar, renderFactorySlot, useWorkspaces, useSessions, useSessionStatus, useSectionScroller, useWorkspaceAccess, openWorkspace, openSession, requestDelete, defaultName, toggle }) {
      const model = useModel(useWorkspaces, useSessions, useSessionStatus, defaultName);
      const [open, setOpen] = useState(false);
      const anchorRef = useRef(null);
      const { bindScrollerRef } = useSectionScroller();
      const tone = model.running > 0 ? 'running' : model.waiting > 0 ? 'waiting' : 'idle';

      if (!wide) {
        return h('button', {
          type: 'button',
          className: 'wsw-rail',
          'aria-label': t('label'),
          title: t('label'),
          onClick: expandSidebar,
        },
          h(FolderIcon, { size: 18 }),
          h('span', { className: 'wsw-rail-dot', 'data-tone': tone, 'aria-hidden': true }),
        );
      }

      const failed = model.state === 'error';
      const loading = !failed && (model.phase === 'pending' || model.sessionPhase === 'pending');
      const reconnecting = !failed && !loading && model.state === 'loading';
      const statusText = loading
        ? t('loading')
        : model.current === undefined
          ? t('none')
          : tone === 'running'
            ? t('runningCount', { n: model.running })
            : tone === 'waiting'
              ? t('waitingCount', { n: model.waiting })
              : model.currentWorkspace === undefined ? `${t('idle')} · ${t('ungrouped')}` : t('idle');
      const names = model.others.slice(0, 3).map(row => row.title).join(t('separator'));
      const othersText = model.others.length === 0
        ? null
        : t('others', {
          names: model.others.length > 3
            ? `${names} ${t('othersMore', { n: model.others.length - 3 })}`
            : names,
        });

      return h('div', { className: 'wsw-section' },
        h('style', null, css),
        h('p', { className: 'wsw-label' }, t('label')),
        failed
          ? h('p', { className: 'wsw-error', role: 'alert' }, t('error', { message: model.error?.message ?? '' }))
          : h('div', { className: 'wsw-picker-row' },
            h('button', {
              type: 'button',
              className: 'wsw-trigger',
              ref: anchorRef,
              'aria-haspopup': 'menu',
              'aria-expanded': open ? 'true' : 'false',
              'aria-label': t('choose'),
              title: model.currentWorkspace?.path,
              disabled: loading,
              onClick: () => { setOpen(value => !value); },
            },
              h('span', { className: 'wsw-folder' }, h(FolderIcon, { size: 16 })),
              h('span', { className: model.currentWorkspace === undefined ? 'wsw-trigger-text wsw-trigger-placeholder' : 'wsw-trigger-text' },
                model.currentWorkspace === undefined ? t('placeholder') : model.currentWorkspace.title),
              h('span', { className: 'wsw-chevron' }, glyph(16, h('path', { d: 'M5 7.5l5 5 5-5' }))),
            ),
            model.currentWorkspace === undefined
              ? null
              : h(DeleteWorkspaceButton, {
                t,
                workspaceId: model.currentWorkspace.id,
                title: model.currentWorkspace.title,
                requestDelete,
                useWorkspaceAccess,
              }),
          ),
        renderFactorySlot('workspace.picker', {
          open,
          anchorRef,
          selectedId: model.currentWorkspace?.id,
          onPick: workspaceId => {
            setOpen(false);
            openWorkspace(workspaceId);
          },
          onClose: () => { setOpen(false); },
        }),
        failed
          ? null
          : h('p', { className: 'wsw-status', role: 'status' },
            h('span', { className: 'wsw-dot', 'data-tone': loading ? 'idle' : tone, 'aria-hidden': true }),
            h('span', { className: 'wsw-status-text' }, statusText),
          ),
        reconnecting ? h('p', { className: 'wsw-hint', role: 'status' }, t('reconnecting')) : null,
        othersText === null ? null : h('p', { className: 'wsw-others' }, othersText),
        failed || loading || model.currentWorkspace === undefined
          ? null
          : h('p', { className: 'wsw-label' }, t('sessions.label', { n: model.sessions.length })),
        failed || loading || model.currentWorkspace === undefined
          ? null
          : h('div', { className: 'wsw-sessions', ref: bindScrollerRef },
            model.sessions.length === 0
              ? h('p', { className: 'wsw-sessions-empty' }, t('sessions.empty'))
              : h('ul', { className: 'wsw-session-list' },
                model.sessions.map(session => h('li', { key: session.id },
                  h('button', {
                    type: 'button',
                    className: 'wsw-session-row',
                    'aria-current': session.current ? 'true' : undefined,
                    title: session.title,
                    onClick: () => { openSession(session.id); },
                  },
                    h('span', { className: 'wsw-dot', 'data-tone': session.tone, 'aria-hidden': true }),
                    h('span', { className: 'wsw-session-title' }, session.title),
                  ),
                ))),
          ),
        h('button', { type: 'button', className: 'wsw-link', onClick: toggle }, t('toggle.toSystem')),
      );
    }

    /** The footer toggle beside Settings; it names the panel it switches to. */
    function PanelToggle({ t, wide, usePanelMode, toggle }) {
      const mode = usePanelMode(value => value);
      const label = mode === 'custom' ? t('toggle.toSystem') : t('toggle.toCustom');
      // The toggle outlives the custom region, so it carries the styles too.
      return h(React.Fragment, null,
        h('style', null, css),
        h('button', {
          type: 'button',
          className: 'wsw-foot',
          'data-wide': wide ? 'true' : 'false',
          'aria-label': label,
          title: label,
          onClick: toggle,
        },
          h('span', { className: 'wsw-foot-icon' }, mode === 'custom' ? h(ListIcon, { size: 16 }) : h(DropdownIcon, { size: 16 })),
          wide ? h('span', { className: 'wsw-foot-label' }, label) : null,
        ),
      );
    }

    return {
      inject: ['slots', 'locale', 'uiWorkspace', 'sessions', 'workspaces', 'remoteAccess'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'workspace-switcher: dictionaries');
        const t = ctx.locale.bind(NS);
        const store = createModeStore();
        const deleteStore = createDeleteStore();
        const lastSessions = readLastSessions();
        const remember = (workspaceId, sessionId) => {
          if (lastSessions[workspaceId] === sessionId) return;
          lastSessions[workspaceId] = sessionId;
          try {
            localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(lastSessions));
          } catch (_error) {
            // The memory lasts for this page only.
          }
        };
        // Keep "where I was" per Workspace current while the user works.
        const recordCurrent = () => {
          const current = Object.values(ctx.sessions.list.getSnapshot().byId)
            .find(row => (row.retainedBy?.mainView ?? 0) > 0);
          if (current === undefined) return;
          const workspace = ctx.workspaces.list.getSnapshot().items
            .find(item => item.sessionIds.includes(current.id));
          if (workspace !== undefined) remember(workspace.workspaceId, current.id);
        };
        // Choosing a Workspace returns to the conversation last open there, so
        // switching back restores it; a Workspace without a conversation gets
        // a new session (the host reuses its blank one when it has one).
        const openWorkspace = workspaceId => {
          recordCurrent();
          const list = ctx.sessions.list.getSnapshot();
          const snapshot = ctx.workspaces.list.getSnapshot();
          const workspace = snapshot.items.find(item => item.workspaceId === workspaceId);
          if (workspace !== undefined) {
            const archived = new Set(snapshot.archivedSessionIds);
            const usable = id => list.byId[id] !== undefined && !archived.has(id) && list.byId[id].origin !== 'subagent';
            const remembered = lastSessions[workspaceId];
            const target = remembered !== undefined && workspace.sessionIds.includes(remembered) && usable(remembered)
              ? remembered
              : workspace.sessionIds
                .filter(id => usable(id) && !list.byId[id].blank)
                .sort((left, right) => (list.byId[right].updatedAt ?? 0) - (list.byId[left].updatedAt ?? 0))[0];
            if (target !== undefined) {
              ctx.uiWorkspace.openSession(target);
              return;
            }
          }
          ctx.uiWorkspace.startSession(workspaceId);
        };
        ctx.effect(() => {
          recordCurrent();
          const offSessions = ctx.sessions.list.subscribe(recordCurrent);
          const offWorkspaces = ctx.workspaces.list.subscribe(recordCurrent);
          return () => {
            offSessions();
            offWorkspaces();
          };
        }, 'workspace-switcher: remember the open session per workspace');
        // Removing a Workspace drops only its registration: the folder and the
        // session logs stay, and the host moves its sessions to Ungrouped. The
        // request rechecks existence and access, as the host's own menu does.
        const requestDelete = (workspaceId, title) => {
          const workspace = ctx.workspaces.list.getSnapshot().items
            .find(item => item.workspaceId === workspaceId);
          if (workspace === undefined || !ctx.remoteAccess.source('workspace', workspaceId, 'workspace/delete').getSnapshot()) return;
          deleteStore.ask({ workspaceId, title });
        };
        const confirmDelete = workspaceId => ctx.workspaces.delete(workspaceId).then(() => {
          if (lastSessions[workspaceId] === undefined) return;
          delete lastSessions[workspaceId];
          try {
            localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(lastSessions));
          } catch (_error) {
            // The memory lasts for this page only.
          }
        });
        const cancelDelete = () => { deleteStore.settle(); };
        const face = {
          openWorkspace,
          openSession: sessionId => { ctx.uiWorkspace.openSession(sessionId); },
          requestDelete,
          defaultName: hostDefaultWorkspaceName(ctx, t('defaultName')),
          toggle: store.toggle,
        };
        // The region is `single`: while the custom panel is on, a lower priority
        // than the shipped browser (which declares none) makes this entry the
        // one the sidebar renders. Disposing it hands the region back.
        let disposeRegion = () => {};
        const syncRegion = () => {
          disposeRegion();
          disposeRegion = store.source.getSnapshot() === 'custom'
            ? ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register({
              name: 'sidebar.workspaces',
              priority: -1,
              locale: NS,
              inject: () => face,
            }, WorkspaceSwitcher))
            : () => {};
        };
        ctx.effect(() => {
          syncRegion();
          const off = store.source.subscribe(syncRegion);
          return () => {
            off();
            disposeRegion();
          };
        }, 'workspace-switcher: region follows the panel mode');
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'workspace-switcher-toggle',
          order: 100,
          locale: NS,
          inject: () => ({ hooks: { panelMode: store.source }, toggle: store.toggle }),
        }, PanelToggle));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'workspace-switcher-delete',
          locale: NS,
          inject: () => ({
            hooks: { deleteRequest: deleteStore.source },
            confirmDelete,
            cancelDelete,
          }),
        }, DeleteWorkspaceDialog));
      },
    };
  },
});
