/**
 * Conversation search — Host half.
 *
 * Exposes one exact route that searches the current Session's complete live or
 * persisted log (including history the Client has not loaded yet) through the
 * optional `sessionQuery` service.
 */

import { registerConversationSearchRoutes } from './host/search.js';

/** The Host HTTP carrier that owns this plugin's route. */
export const inject = ['webServer'];

/**
 * Register the search route for the lifetime of the plugin.
 *
 * @param ctx - the plugin context.
 */
export function apply(ctx) {
  ctx.effect(
    () => registerConversationSearchRoutes(ctx.webServer, ctx),
    'conversation-search: routes',
  );
}
