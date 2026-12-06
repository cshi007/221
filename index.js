/**
 * Host half of the workspace switcher bundle.
 *
 * DSH accounts a session to the Workspace of the folder it was started in and
 * never moves it afterwards: the registry refuses to attach a session to a
 * Workspace whose folder differs from the session's recorded working
 * directory. A folder registered as a Workspace after its sessions already
 * existed therefore leaves them under "Ungrouped", and so does re-adding a
 * Workspace that was deleted. This half closes that gap: whenever a Workspace
 * appears, every unaccounted session whose recorded folder is that
 * Workspace's folder is attached to it through the registry's own validation.
 * A session is never attached to a Workspace of another folder.
 */
export const inject = ['workspaceRegistry', 'sessionQuery'];

export function apply(ctx) {
  const registry = ctx.workspaceRegistry;
  const known = new Set(registry.list().map(workspace => String(workspace.id)));
  let running = false;
  let again = false;

  const reconcile = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const accounted = new Set();
        for (const workspace of registry.list()) {
          for (const id of workspace.sessionIds) accounted.add(String(id));
        }
        let records = [];
        try {
          records = await ctx.sessionQuery.listSessions();
        } catch (error) {
          ctx.logger.warn(`workspace-switcher: listing sessions failed: ${String(error)}`);
          return;
        }
        for (const record of records) {
          const header = record?.header;
          // Subagent sessions never show in a Workspace list, and a session the
          // persistence backend does not hold cannot be validated for attachment.
          if (header?.cwd === undefined || header.origin === 'subagent' || record.persisted === false) continue;
          const id = String(header.id);
          if (accounted.has(id)) continue;
          let workspace;
          try {
            workspace = await registry.resolveByPath(header.cwd);
          } catch (_error) {
            // The recorded folder no longer resolves; nothing owns it.
            continue;
          }
          if (workspace === undefined) continue;
          try {
            await workspace.attachSession(header.id);
            accounted.add(id);
          } catch (error) {
            ctx.logger.warn(`workspace-switcher: attaching session '${id}' to '${workspace.path}' failed: ${String(error)}`);
          }
        }
      } while (again);
    } finally {
      running = false;
    }
  };

  ctx.effect(() => {
    void reconcile();
    const off = ctx.on('domain/changed', change => {
      if (change.domain !== 'workspace') return;
      let added = false;
      for (const workspace of registry.list()) {
        const id = String(workspace.id);
        if (known.has(id)) continue;
        known.add(id);
        added = true;
      }
      if (added) void reconcile();
    });
    return () => { off(); };
  }, 'workspace-switcher: attach sessions to the workspace of their folder');
}
