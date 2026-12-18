/**
 * Host route for in-conversation search.
 *
 * `GET /conversation-search/search?sessionId=...&query=...&offset=0&limit=100`
 * reads the complete Session log through `sessionQuery.readSession` and
 * searches the append-origin human and assistant messages that the Chat
 * transcript renders (including older messages later shadowed by compaction).
 * Injected context, compaction checkpoints, reasoning, and tool-call arguments
 * are excluded. Matching is literal, case-insensitive, and whitespace
 * flexible, so CJK prose works; a light Markdown-to-plain-text projection lets
 * phrases match across common emphasis/link/code formatting.
 */

const MAX_SESSION_CHARS = 256;
const MAX_QUERY_CHARS = 512;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;
const SNIPPET_CHARS = 180;
const SNIPPET_CONTEXT = 48;

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function queryPattern(query) {
  const trimmed = String(query).trim();
  if (trimmed === '') return '';
  return trimmed.split(/\s+/u).map(escapeRegExp).join('\\s+');
}

function compileMatcher(query) {
  const pattern = queryPattern(query);
  if (pattern === '') return null;
  try {
    return new RegExp(pattern, 'iu');
  } catch {
    return null;
  }
}

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code) {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Build a short single-line snippet centered on the first match. */
function makeSnippet(text, query) {
  const collapsed = String(text).replace(/\s+/gu, ' ').trim();
  if (collapsed.length <= SNIPPET_CHARS) return collapsed;

  let index = 0;
  const pattern = queryPattern(query);
  if (pattern !== '') {
    try {
      const match = new RegExp(pattern, 'iu').exec(collapsed);
      if (match !== null) index = match.index;
    } catch {
      /* fall back to the opening text */
    }
  }

  let start = Math.max(0, Math.min(index - SNIPPET_CONTEXT, collapsed.length - SNIPPET_CHARS));
  let end = Math.min(collapsed.length, start + SNIPPET_CHARS);
  if (start > 0 && isLowSurrogate(collapsed.charCodeAt(start))) start += 1;
  if (end < collapsed.length && isHighSurrogate(collapsed.charCodeAt(end - 1))) end -= 1;
  if (end <= start) return collapsed.slice(0, SNIPPET_CHARS);

  return `${start > 0 ? '…' : ''}${collapsed.slice(start, end).trim()}${end < collapsed.length ? '…' : ''}`;
}

function parseLimit(value) {
  if (value === null || value === '') return DEFAULT_LIMIT;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, parsed);
}

function parseOffset(value) {
  if (value === null || value === '') return 0;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) return 0;
  return parsed;
}

function joinTexts(parts) {
  return parts
    .map(part => String(part).trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Light Markdown-to-plain-text projection for matching and previews. It covers
 * the common formatting that would otherwise split a phrase in raw source
 * (emphasis, inline code, fenced code delimiters, links, headings, quotes,
 * and list markers) without trying to be a full Markdown renderer.
 */
function plainText(markdown) {
  let text = String(markdown);
  text = text.replace(/^[ \t]*(?:```|~~~)[^\n]*$/gmu, '');
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/gu, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1');
  text = text.replace(/^[ \t]{0,3}(?:#{1,6}|>)[ \t]+/gmu, '');
  text = text.replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gmu, '');
  text = text.replace(/`+/gu, '');
  text = text.replace(/\*\*(?!\s)([^*\n]*?\S)\*\*/gu, '$1');
  text = text.replace(/__(?!\s)([^_\n]*?\S)__/gu, '$1');
  text = text.replace(/~~(?!\s)([^~\n]*?\S)~~/gu, '$1');
  text = text.replace(/\*(?!\s)([^*\n]*?\S)\*/gu, '$1');
  text = text.replace(/(^|[^\w])_(?!\s)([^_\n]*?\S)_(?!\w)/gu, '$1$2');
  return text;
}

/**
 * Extract only the message text that Chat actually shows for a human message
 * or an assistant reply. Chat renders append-origin message events even when a
 * later compaction shadowed them from the model surface; replacement
 * checkpoints and injected context are not human messages, and reasoning or
 * tool-call arguments are not visible assistant text.
 */
function visibleEventText(event) {
  if (event === null || typeof event !== 'object') return null;
  if (event.surfaceOp !== 'append') return null;
  if (event.type === 'user/message') {
    const source = event.data && event.data.source;
    if (source === null || source === undefined || source.kind !== 'user') return null;
    const content = event.data && event.data.content;
    if (!Array.isArray(content)) return null;
    const text = joinTexts(
      content
        .filter(block => block !== null && block !== undefined && block.type === 'text')
        .map(block => block.text),
    );
    return text.length === 0 ? null : text;
  }
  if (event.type === 'assistant/message') {
    const message = event.data && event.data.message;
    const content = message && message.content;
    if (!Array.isArray(content)) return null;
    const text = joinTexts(
      content
        .filter(block => block !== null && block !== undefined && block.type === 'text')
        .map(block => block.text),
    );
    return text.length === 0 ? null : text;
  }
  return null;
}

function failureOf(error) {
  const message = error instanceof Error ? error.message : String(error);
  const code = error && typeof error.code === 'string' ? error.code : '';
  const notFound = code.includes('NOT_FOUND')
    || /not found|no such session|unknown session/iu.test(message);
  return {
    status: notFound ? 404 : 500,
    code: notFound ? 'NOT_FOUND' : 'FAILED',
    message,
  };
}

async function handleSearch(req, res, ctx) {
  if (req.method !== 'GET') {
    res.writeHead(405, { allow: 'GET', 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed\n');
    return;
  }

  let url;
  try {
    url = new URL(req.url ?? '/', 'http://conversation-search.invalid');
  } catch {
    sendJson(res, 400, { ok: false, code: 'INVALID', message: 'Malformed request URL' });
    return;
  }

  const sessionId = (url.searchParams.get('sessionId') ?? '').trim();
  const query = (url.searchParams.get('query') ?? '').trim();
  const offset = parseOffset(url.searchParams.get('offset'));
  const limit = parseLimit(url.searchParams.get('limit'));

  if (sessionId === '' || sessionId.length > MAX_SESSION_CHARS) {
    sendJson(res, 400, { ok: false, code: 'INVALID', message: 'A valid sessionId is required' });
    return;
  }
  if (query === '' || query.length > MAX_QUERY_CHARS) {
    sendJson(res, 400, { ok: false, code: 'INVALID', message: 'A non-empty query is required' });
    return;
  }

  const provider = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined;
  if (provider === undefined || provider === null
    || typeof provider.readSession !== 'function') {
    sendJson(res, 503, {
      ok: false,
      code: 'UNAVAILABLE',
      message: 'sessionQuery is not mounted in this deployment',
    });
    return;
  }

  let snapshot;
  try {
    snapshot = await provider.readSession(sessionId);
  } catch (error) {
    const failure = failureOf(error);
    sendJson(res, failure.status, { ok: false, code: failure.code, message: failure.message });
    return;
  }

  const events = Array.isArray(snapshot && snapshot.events) ? snapshot.events : [];
  const matcher = compileMatcher(query);
  const all = [];
  for (const event of events) {
    const raw = visibleEventText(event);
    if (raw === null) continue;
    const readable = plainText(raw);
    if (matcher !== null && !matcher.test(raw) && !matcher.test(readable)) continue;
    all.push({
      seq: event.seq,
      type: event.type,
      time: event.time,
      text: readable,
    });
  }

  const page = all.slice(offset, offset + limit);
  const hits = page.map((item) => ({
    seq: item.seq,
    type: item.type,
    role: item.type === 'user/message' ? 'user' : 'assistant',
    time: item.time,
    snippet: makeSnippet(item.text, query),
  }));

  sendJson(res, 200, {
    ok: true,
    hits,
    total: all.length,
    offset,
    hasMore: offset + hits.length < all.length,
    truncated: all.length > hits.length,
  });
}

/**
 * Register the search route.
 *
 * @param webServer - the Host `webServer` service.
 * @param ctx - the plugin context used to resolve optional services at request time.
 * @returns a disposer removing the route.
 */
export function registerConversationSearchRoutes(webServer, ctx) {
  return webServer.register({
    kind: 'exact',
    path: '/conversation-search/search',
    handler: (req, res) => handleSearch(req, res, ctx),
  });
}
