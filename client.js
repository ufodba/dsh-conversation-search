/**
 * Conversation search — Client half.
 *
 * Adds a magnifier action to the Session header. The floating panel searches
 * the current Session through the Host route, loads earlier history to the
 * selected hit, expands folded Chat content, scrolls the match into view, and
 * highlights every occurrence with the CSS Custom Highlight API.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-conversation-search',
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const { useCallback, useEffect, useLayoutEffect, useRef, useState } = React;
    const h = React.createElement;
    const createPortal = ReactDOM.createPortal
      || (ReactDOM.default && ReactDOM.default.createPortal);

    const NS = 'conversationSearch';
    const SEARCH_PATH = '/conversation-search/search';
    const HIGHLIGHT_NAME = 'dsh-conversation-search';
    const DEBOUNCE_MS = 180;

    const zh = {
      'button.label': '搜索对话内容',
      'button.aria': '搜索对话内容',
      'panel.label': '在对话中搜索',
      'input.placeholder': '搜索对话内容…',
      'input.aria': '搜索关键词',
      'action.prev': '上一个结果',
      'action.next': '下一个结果',
      'action.close': '关闭搜索',
      'action.refresh': '刷新结果',
      'action.retry': '重试',
      'action.loadMore': '加载更多结果',
      'role.user': '你',
      'role.assistant': '助手',
      'state.loading': '搜索中…',
      'state.loadingMore': '正在加载…',
      'state.empty': '没有找到匹配内容',
      'state.locating': '正在定位…',
      'state.loaded': '已显示 {shown} 条，共 {total} 条',
      'state.locatedNoHighlight': '已定位到消息，但未找到可精确高亮的文本',
      'error.unavailable': '搜索服务不可用',
      'error.invalid': '搜索词无效',
      'error.notFound': '找不到当前对话，可能已关闭',
      'error.locate': '无法定位该消息，请切换到对话视图后重试',
      'error.loadMore': '加载更多失败，点击重试',
      'error.failed': '搜索失败，请重试',
      'announce.results': '找到 {count} 个结果',
      'announce.loadedMore': '已加载 {count} 个结果',
      'announce.located': '已定位到第 {index} 个结果，共 {total} 个，{role}：{snippet}',
    };

    const en = {
      'button.label': 'Search conversation',
      'button.aria': 'Search conversation',
      'panel.label': 'Search in conversation',
      'input.placeholder': 'Search conversation…',
      'input.aria': 'Search terms',
      'action.prev': 'Previous match',
      'action.next': 'Next match',
      'action.close': 'Close search',
      'action.refresh': 'Refresh results',
      'action.retry': 'Retry',
      'action.loadMore': 'Load more results',
      'role.user': 'You',
      'role.assistant': 'Assistant',
      'state.loading': 'Searching…',
      'state.loadingMore': 'Loading…',
      'state.empty': 'No matches',
      'state.locating': 'Locating…',
      'state.loaded': 'Showing {shown} of {total} matches',
      'state.locatedNoHighlight': 'Located the message, but could not highlight the exact match',
      'error.unavailable': 'Search is unavailable',
      'error.invalid': 'Invalid search query',
      'error.notFound': 'Conversation not found. It may have been closed.',
      'error.locate': 'Could not locate that message. Switch to the Chat view and try again.',
      'error.loadMore': 'Could not load more. Click to retry.',
      'error.failed': 'Search failed. Try again.',
      'announce.results': 'Found {count} matches',
      'announce.loadedMore': 'Loaded {count} matches',
      'announce.located': 'Located match {index} of {total}, {role}: {snippet}',
    };

    const dictionaries = { zh, en, ja: en, es: en, fr: en, de: en, ru: en, pt: en };

    const CSS = `
.dcs-trigger{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:28px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dcs-trigger[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent));color:var(--dsw-alias-label-primary)}
@media (hover:hover){.dcs-trigger:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent));color:var(--dsw-alias-label-primary)}}
.dcs-trigger:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}
.dcs-panel{position:fixed;z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;width:384px;max-width:calc(100vw - 24px);max-height:calc(100vh - 16px);overflow:hidden;border:.5px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-overlay));color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-prominent,0 12px 32px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent));backdrop-filter:var(--dsw-menu-backdrop-filter,none);font-family:inherit;font-size:13px}
.dcs-bar{display:flex;align-items:center;gap:4px;flex:none;padding:8px;border-bottom:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.dcs-bar-solo{border-bottom:0}
.dcs-input{flex:1;min-width:0;height:30px;padding:0 4px;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.dcs-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.dcs-count{flex:none;min-width:28px;text-align:right;white-space:nowrap;font-size:11px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary)}
.dcs-icon-button{display:inline-flex;flex:none;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
@media (hover:hover){.dcs-icon-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent));color:var(--dsw-alias-label-primary)}}
.dcs-icon-button:disabled{opacity:.35;cursor:default}
.dcs-icon-button:focus-visible,.dcs-result:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-2px}
.dcs-body{flex:1 1 auto;min-height:0;overflow:auto;padding:6px}
.dcs-state{padding:14px 12px;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.dcs-state.dcs-error{color:var(--dsw-alias-state-error-primary)}
.dcs-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px}
.dcs-result{display:flex;flex-direction:column;align-items:flex-start;gap:4px;width:100%;box-sizing:border-box;padding:8px 10px;border:0;border-radius:10px;background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}
@media (hover:hover){.dcs-result:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}}
.dcs-result[data-active="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dcs-role{display:inline-block;padding:0 5px;border-radius:5px;font-size:10px;line-height:16px;color:var(--dsw-alias-label-secondary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.dcs-role[data-role="user"]{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}
.dcs-snippet{font-size:12px;line-height:1.55;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere}
.dcs-mark{padding:0 1px;border-radius:2px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent);color:inherit}
.dcs-footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 10px;flex:none;padding:6px 12px 8px;border-top:.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:1.5}
.dcs-footer-status{min-width:0;overflow-wrap:anywhere}
.dcs-footer-error{color:var(--dsw-alias-state-error-primary)}
.dcs-footer-notice{color:var(--dsw-alias-label-secondary)}
.dcs-retry{flex:none;padding:0;border:0;background:transparent;color:var(--dsw-alias-brand-primary);font:inherit;font-size:11px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.dcs-retry-inline{margin-left:8px}
.dcs-retry:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.dcs-more-wrap{display:flex;justify-content:center;padding:6px 4px 4px}
.dcs-more{width:100%;height:30px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
@media (hover:hover){.dcs-more:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent));color:var(--dsw-alias-label-primary)}}
.dcs-more:disabled{opacity:.6;cursor:default}
.dcs-more[data-error="true"]{color:var(--dsw-alias-state-error-primary)}
.dcs-more:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-2px}
.dcs-live{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
::highlight(dsh-conversation-search){background-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 38%,transparent);}
`;

    function SearchIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 7, cy: 7, r: 4.5, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M10.4 10.4 13.5 13.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }));
    }

    function ChevronIcon({ direction = 'down', size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: direction === 'up' ? 'M4 10 8 6l4 4' : 'M4 6l4 4 4-4',
          stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
        }));
    }

    function CloseIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }));
    }

    function RefreshIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M13 8a5 5 0 1 1-1.46-3.54M13 2.8v3.4H9.6',
          stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
        }));
    }

    function isComposingEvent(event) {
      if (!event) return false;
      if (event.isComposing === true || event.keyCode === 229) return true;
      const native = event.nativeEvent;
      if (!native) return false;
      return native.isComposing === true || native.keyCode === 229;
    }

    function escapeRegExp(text) {
      return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    }

    function queryPattern(query) {
      const trimmed = String(query).trim();
      if (trimmed === '') return '';
      return trimmed.split(/\s+/u).map(escapeRegExp).join('\\s+');
    }

    function highlightParts(text, query) {
      const pattern = queryPattern(query);
      if (pattern === '') return [text];
      const matcher = new RegExp(pattern, 'giu');
      const parts = [];
      let last = 0;
      let index = 0;
      let match;
      while ((match = matcher.exec(text)) !== null) {
        if (match[0].length === 0) {
          matcher.lastIndex += 1;
          continue;
        }
        if (match.index > last) parts.push(text.slice(last, match.index));
        parts.push(h('span', { key: `m${index}`, className: 'dcs-mark' }, match[0]));
        index += 1;
        last = match.index + match[0].length;
      }
      if (last < text.length) parts.push(text.slice(last));
      return parts;
    }

    function errorKey(code) {
      if (code === 'UNAVAILABLE') return 'error.unavailable';
      if (code === 'INVALID') return 'error.invalid';
      if (code === 'NOT_FOUND') return 'error.notFound';
      return 'error.failed';
    }

    async function requestHits(sessionId, query, offset, signal) {
      const params = new URLSearchParams({ sessionId, query });
      if (offset > 0) params.set('offset', String(offset));
      let response;
      try {
        response = await fetch(`${SEARCH_PATH}?${params.toString()}`, {
          signal,
          headers: { accept: 'application/json' },
        });
      } catch (error) {
        if (signal.aborted) throw error;
        const failure = new Error('search request failed');
        failure.code = 'FAILED';
        throw failure;
      }
      let body = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (!response.ok || body === null || body.ok !== true) {
        const failure = new Error(body && typeof body.message === 'string' ? body.message : 'search failed');
        failure.code = body && typeof body.code === 'string'
          ? body.code
          : (response.status === 503 ? 'UNAVAILABLE' : 'FAILED');
        throw failure;
      }
      return {
        hits: Array.isArray(body.hits)
          ? body.hits.filter(hit => hit && typeof hit.seq === 'number' && typeof hit.snippet === 'string')
          : [],
        total: typeof body.total === 'number' ? body.total : 0,
        hasMore: body.hasMore === true,
        truncated: body.truncated === true,
      };
    }

    function computePanelPosition(triggerRef) {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(384, viewportWidth - 24);
      const rect = triggerRef.current && typeof triggerRef.current.getBoundingClientRect === 'function'
        ? triggerRef.current.getBoundingClientRect()
        : null;
      let right = rect === null ? 24 : Math.max(12, viewportWidth - rect.right);
      right = Math.min(right, Math.max(12, viewportWidth - width - 12));
      const top = rect === null
        ? 72
        : Math.max(12, Math.min(rect.bottom + 8, viewportHeight - 180));
      return {
        top,
        right,
        maxHeight: Math.max(200, viewportHeight - top - 12),
      };
    }

    function nextFrames(count) {
      return new Promise((resolve) => {
        if (typeof requestAnimationFrame !== 'function') {
          setTimeout(resolve, 50 * count);
          return;
        }
        let remaining = count;
        const frame = () => {
          remaining -= 1;
          if (remaining <= 0) resolve();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    }

    function waitForValue(get, tokenRef, token, timeoutMs) {
      return new Promise((resolve) => {
        const deadline = Date.now() + timeoutMs;
        const poll = () => {
          if (tokenRef.current !== token) {
            resolve(null);
            return;
          }
          let value = null;
          try {
            value = get();
          } catch {
            value = null;
          }
          if (value !== null && value !== undefined) {
            resolve(value);
            return;
          }
          if (Date.now() >= deadline) {
            resolve(null);
            return;
          }
          setTimeout(poll, 32);
        };
        poll();
      });
    }

    function findNodeKey(snapshot, hit) {
      if (snapshot === null || snapshot === undefined || snapshot.nodes === undefined
        || !Array.isArray(snapshot.order)) return null;
      let fallback = null;
      for (const key of snapshot.order) {
        const node = snapshot.nodes.get(key);
        if (node === undefined || node === null) continue;
        const data = node.data;
        if (hit.type === 'user/message') {
          if ((node.kind === 'user' || node.kind === 'steering')
            && data !== null && data !== undefined && data.seq === hit.seq) {
            return node.key || key;
          }
        } else if (hit.type === 'assistant/message') {
          if (node.kind === 'assistant-step' && data !== null && data !== undefined
            && data.finalNode !== undefined && data.finalNode !== null
            && data.finalNode.seq === hit.seq) {
            return node.key || key;
          }
        }
        if (fallback === null && node.anchorSeq === hit.seq) fallback = node.key || key;
      }
      return fallback;
    }

    function findTargetCandidates(sessionId, key) {
      const candidates = [];
      if (typeof document === 'undefined') return candidates;
      const containers = document.querySelectorAll('[data-conversation-content][data-conversation-session]');
      for (const container of containers) {
        if (container.getAttribute('data-conversation-session') !== sessionId) continue;
        const scroller = container.querySelector('[data-conversation-scroll]');
        if (scroller === null) continue;
        for (const row of scroller.querySelectorAll('[data-chat-node-key]')) {
          if (row.getAttribute('data-chat-node-key') !== key) continue;
          if (row.closest('[data-conversation-content][data-conversation-session]') !== container) continue;
          candidates.push({ row, scroller, container });
        }
      }
      const sized = candidates.filter(candidate => candidate.scroller.getClientRects().length > 0);
      return sized.length > 0 ? sized : candidates;
    }

    function collectRanges(root, query, includeHidden = false) {
      const pattern = queryPattern(query);
      if (pattern === '' || root === null || root === undefined) return [];
      const ranges = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node !== null) {
        const text = node.nodeValue || '';
        if (text.length > 0) {
          const parent = node.parentElement;
          const skip = parent !== null && (
            parent.tagName === 'SCRIPT'
            || parent.tagName === 'STYLE'
            || parent.tagName === 'TEXTAREA'
            || (!includeHidden && parent.closest('[hidden]') !== null)
          );
          if (!skip) {
            const matcher = new RegExp(pattern, 'giu');
            let match;
            while ((match = matcher.exec(text)) !== null) {
              if (match[0].length === 0) {
                matcher.lastIndex += 1;
                continue;
              }
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              ranges.push(range);
            }
          }
        }
        node = walker.nextNode();
      }
      return ranges;
    }

    function pickCandidate(candidates, needle) {
      if (candidates.length === 0) return null;
      // One assistant-step can render both a reasoning row and a response row.
      // Search never indexes reasoning, so never land on the reasoning part
      // unless it is the only row left.
      const nonReasoning = candidates.filter(
        candidate => candidate.row.getAttribute('data-chat-group-part') !== 'reasoning',
      );
      const pool = nonReasoning.length > 0 ? nonReasoning : candidates;
      if (needle !== '' && pool.length > 1) {
        const matched = pool.find(candidate => collectRanges(candidate.row, needle, true).length > 0);
        if (matched !== undefined) return matched;
      }
      return pool.find(candidate => hasBox(candidate.row)) || pool[0];
    }

    function revealHiddenAncestors(row, scroller) {
      const hiddenAncestors = [];
      let node = row;
      while (node !== null && node !== scroller) {
        if (typeof node.hasAttribute === 'function' && node.hasAttribute('hidden')) {
          hiddenAncestors.push(node);
        }
        node = node.parentElement;
      }
      for (const element of hiddenAncestors) {
        element.dispatchEvent(new Event('beforematch', { cancelable: true }));
      }
      return hiddenAncestors.length > 0;
    }

    function hasBox(element) {
      if (element === null || element === undefined) return false;
      const rects = element.getClientRects();
      return rects.length > 0 && element.getBoundingClientRect().height > 0;
    }

    function anchorRectOf(row, ranges) {
      for (const range of ranges) {
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) return rect;
      }
      return row.getBoundingClientRect();
    }

    function rectVisibleIn(scroller, rect) {
      const box = scroller.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > box.top + 4 && rect.top < box.bottom - 4;
    }

    function targetTopFor(scroller, rect) {
      const box = scroller.getBoundingClientRect();
      const offset = rect.top - box.top + scroller.scrollTop;
      return offset - Math.max(0, scroller.clientHeight / 2 - rect.height / 2);
    }

    /**
     * Notify the host's Chat scroll policy that this is an explicit reader
     * movement. Without the synthetic events, the host's follow-tail sampler
     * can classify our programmatic scroll as layout compensation and snap the
     * viewport back to the floor.
     */
    function markReaderScroll(scroller) {
      try {
        scroller.dispatchEvent(new Event('beforematch', { cancelable: true }));
      } catch {
        /* ignore synthetic intent failures */
      }
      try {
        scroller.dispatchEvent(new Event('scroll'));
      } catch {
        /* ignore synthetic scroll failures */
      }
    }

    function setScrollTop(scroller, desiredTop) {
      if (scroller === null || scroller === undefined) return false;
      const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const top = Math.max(0, Math.min(max, desiredTop));
      const before = scroller.scrollTop;
      if (Math.abs(before - top) <= 0.5) return false;
      scroller.scrollTop = top;
      if (Math.abs(scroller.scrollTop - before) > 0.5) {
        markReaderScroll(scroller);
        return true;
      }
      return false;
    }

    function scrollToRect(scroller, rect) {
      if (scroller === null || scroller === undefined || rect === null || rect === undefined) return;
      setScrollTop(scroller, targetTopFor(scroller, rect));
    }

    function chatRootOf(row) {
      const following = row.closest('[data-chat-following-tail]');
      if (following !== null) return following;
      const column = row.closest('[data-chat-flow]');
      if (column === null) return null;
      const scroll = column.parentElement;
      return scroll === null ? null : scroll.parentElement;
    }

    function holdTargetPosition(scroller, row, ranges, tokenRef, token) {
      if (typeof window === 'undefined') return;
      const root = chatRootOf(row);
      if (root === null || !root.hasAttribute('data-chat-following-tail')) return;
      let stopped = false;
      let timer = null;
      let flip = false;
      const started = Date.now();
      const deadline = started + 2200;
      const onUserIntent = () => { stop(); };
      const stop = () => {
        if (stopped) return;
        stopped = true;
        if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
        scroller.removeEventListener('wheel', onUserIntent, true);
        scroller.removeEventListener('touchstart', onUserIntent, true);
        scroller.removeEventListener('pointerdown', onUserIntent, true);
        scroller.removeEventListener('keydown', onUserIntent, true);
      };
      const settle = () => {
        if (tokenRef.current !== token || !row.isConnected) return;
        const rect = anchorRectOf(row, ranges);
        setScrollTop(scroller, targetTopFor(scroller, rect));
      };
      const tick = () => {
        if (stopped) return;
        if (tokenRef.current !== token || !row.isConnected) {
          stop();
          return;
        }
        const now = Date.now();
        if (!root.hasAttribute('data-chat-following-tail')) {
          // Chat left bottom-follow mode; the position now stays put.
          settle();
          stop();
          return;
        }
        const rect = anchorRectOf(row, ranges);
        if (now - started >= 220) {
          // Stay a couple of pixels off the host's last acknowledged position
          // around its 500ms reader-sample boundary so the movement is
          // classified as reader input and follow-tail releases.
          flip = !flip;
          setScrollTop(scroller, targetTopFor(scroller, rect) + (flip ? 2 : 0));
        } else if (!rectVisibleIn(scroller, rect)) {
          setScrollTop(scroller, targetTopFor(scroller, rect));
        }
        if (now >= deadline) {
          settle();
          stop();
          return;
        }
        timer = window.setTimeout(tick, 80);
      };
      scroller.addEventListener('wheel', onUserIntent, { passive: true, capture: true });
      scroller.addEventListener('touchstart', onUserIntent, { passive: true, capture: true });
      scroller.addEventListener('pointerdown', onUserIntent, { passive: true, capture: true });
      scroller.addEventListener('keydown', onUserIntent, { capture: true });
      timer = window.setTimeout(tick, 0);
    }

    function apply(ctx) {
      const boundT = ctx.locale.bind(NS);

      function ConversationSearchPanel({
        t, sessionId, useChat, triggerRef, onClose, focusRequest,
      }) {
        const [query, setQuery] = useState('');
        const [search, setSearch] = useState({
          status: 'idle', hits: [], total: 0, hasMore: false, error: null,
        });
        const [activeIndex, setActiveIndex] = useState(-1);
        const [locating, setLocating] = useState(false);
        const [locateError, setLocateError] = useState(null);
        const [locateNotice, setLocateNotice] = useState(null);
        const [loadingMore, setLoadingMore] = useState(false);
        const [moreError, setMoreError] = useState(false);
        const [searchNonce, setSearchNonce] = useState(0);
        const [announcement, setAnnouncement] = useState('');
        const [position, setPosition] = useState(() => computePanelPosition(triggerRef));
        const baseId = React.useId();
        const listboxId = `${baseId}-results`;
        const optionId = (index) => `${baseId}-option-${index}`;
        const inputRef = useRef(null);
        const panelRef = useRef(null);
        const listRef = useRef(null);
        const snapshot = useChat(snapshotValue => snapshotValue);
        const snapshotRef = useRef(snapshot);
        snapshotRef.current = snapshot;
        const tokenRef = useRef(0);
        const requestSeq = useRef(0);
        const highlightRef = useRef(null);
        const composingRef = useRef(false);
        const loadMoreAbortRef = useRef(null);
        const tRef = useRef(t);
        tRef.current = t;

        const clearHighlight = useCallback(() => {
          if (typeof CSS !== 'undefined' && CSS.highlights) {
            try {
              CSS.highlights.delete(HIGHLIGHT_NAME);
            } catch {
              /* ignore unsupported highlight cleanup */
            }
          }
          if (highlightRef.current !== null && highlightRef.current.usedSelection) {
            const selection = window.getSelection();
            if (selection !== null) selection.removeAllRanges();
          }
          highlightRef.current = null;
        }, []);

        const applyHighlight = useCallback((ranges) => {
          clearHighlight();
          if (ranges.length === 0) return;
          if (typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function') {
            const highlight = new Highlight(...ranges);
            CSS.highlights.set(HIGHLIGHT_NAME, highlight);
            highlightRef.current = { usedSelection: false, highlight };
          } else {
            const selection = window.getSelection();
            if (selection !== null) {
              selection.removeAllRanges();
              selection.addRange(ranges[0]);
              highlightRef.current = { usedSelection: true };
            }
          }
        }, [clearHighlight]);

        const close = useCallback((restoreFocus = true) => {
          tokenRef.current += 1;
          clearHighlight();
          onClose(restoreFocus);
        }, [clearHighlight, onClose]);

        useLayoutEffect(() => {
          const update = () => { setPosition(computePanelPosition(triggerRef)); };
          update();
          window.addEventListener('resize', update);
          const target = triggerRef.current;
          const parent = target !== null && target !== undefined ? target.parentElement : null;
          let observer = null;
          if (typeof ResizeObserver === 'function') {
            observer = new ResizeObserver(update);
            if (target !== null && target !== undefined) observer.observe(target);
            if (parent !== null) observer.observe(parent);
          }
          return () => {
            window.removeEventListener('resize', update);
            if (observer !== null) observer.disconnect();
          };
        }, [triggerRef]);

        useEffect(() => {
          const input = inputRef.current;
          if (input !== null && typeof input.focus === 'function') {
            input.focus({ preventScroll: true });
            if (typeof input.select === 'function') input.select();
          }
        }, [focusRequest]);

        useEffect(() => {
          const onPointerDown = (event) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (panelRef.current !== null && panelRef.current.contains(target)) return;
            if (triggerRef.current !== null && triggerRef.current.contains(target)) return;
            close(false);
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          return () => { document.removeEventListener('pointerdown', onPointerDown, true); };
        }, [close, triggerRef]);

        useEffect(() => {
          const onKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            if (composingRef.current || isComposingEvent(event)) return;
            event.preventDefault();
            event.stopPropagation();
            close(true);
          };
          window.addEventListener('keydown', onKeyDown, true);
          return () => { window.removeEventListener('keydown', onKeyDown, true); };
        }, [close]);

        useEffect(() => () => {
          tokenRef.current += 1;
          if (loadMoreAbortRef.current !== null) {
            loadMoreAbortRef.current.abort();
            loadMoreAbortRef.current = null;
          }
          clearHighlight();
        }, [clearHighlight]);

        useEffect(() => {
          const trimmedQuery = query.trim();
          const requestId = ++requestSeq.current;
          tokenRef.current += 1;
          if (loadMoreAbortRef.current !== null) {
            loadMoreAbortRef.current.abort();
            loadMoreAbortRef.current = null;
          }
          setLocating(false);
          setLocateError(null);
          setLocateNotice(null);
          setLoadingMore(false);
          setMoreError(false);
          setAnnouncement('');
          setActiveIndex(-1);
          clearHighlight();
          if (trimmedQuery === '') {
            setSearch({ status: 'idle', hits: [], total: 0, hasMore: false, error: null });
            return undefined;
          }
          const controller = new AbortController();
          setSearch({ status: 'loading', hits: [], total: 0, hasMore: false, error: null });
          const timer = setTimeout(() => {
            requestHits(sessionId, trimmedQuery, 0, controller.signal).then((result) => {
              if (requestSeq.current !== requestId) return;
              setSearch({
                status: 'ready',
                hits: result.hits,
                total: result.total,
                hasMore: result.hasMore,
                error: null,
              });
              if (result.hits.length > 0) {
                setAnnouncement(tRef.current('announce.results', { count: result.hits.length, total: result.total }));
              }
            }, (error) => {
              if (controller.signal.aborted || requestSeq.current !== requestId) return;
              setSearch({
                status: 'error',
                hits: [],
                total: 0,
                hasMore: false,
                error: error && error.code ? error.code : 'FAILED',
              });
            });
          }, DEBOUNCE_MS);
          return () => {
            clearTimeout(timer);
            controller.abort();
          };
        }, [query, sessionId, searchNonce, clearHighlight]);

        useEffect(() => {
          if (activeIndex < 0 || listRef.current === null) return;
          const active = listRef.current.querySelector('[data-active="true"]');
          if (active !== null && typeof active.scrollIntoView === 'function') {
            active.scrollIntoView({ block: 'nearest' });
          }
        }, [activeIndex, search.hits]);

        const locate = useCallback(async (hit, index) => {
          if (hit === null || hit === undefined) return;
          const token = ++tokenRef.current;
          const needle = query.trim();
          setActiveIndex(index);
          setLocating(true);
          setLocateError(null);
          setLocateNotice(null);
          try {
            const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined;
            const binding = sessions && typeof sessions.binding === 'function'
              ? sessions.binding(sessionId)
              : undefined;
            if (binding === undefined || binding === null) {
              if (token === tokenRef.current) setLocateError('error.locate');
              return;
            }
            await binding.session.loadThrough(hit.seq);
            if (token !== tokenRef.current) return;
            const key = await waitForValue(
              () => findNodeKey(snapshotRef.current, hit),
              tokenRef, token, 2500,
            );
            if (token !== tokenRef.current) return;
            if (key === null) {
              setLocateError('error.locate');
              return;
            }
            let candidates = await waitForValue(
              () => {
                const found = findTargetCandidates(sessionId, key);
                return found.length > 0 ? found : null;
              },
              tokenRef, token, 2000,
            );
            if (token !== tokenRef.current) return;
            if (candidates === null) {
              setLocateError('error.locate');
              return;
            }
            let chosen = pickCandidate(candidates, needle);
            if (chosen === null) {
              setLocateError('error.locate');
              return;
            }
            const revealed = revealHiddenAncestors(chosen.row, chosen.scroller);
            if (revealed) {
              await nextFrames(2);
              if (token !== tokenRef.current) return;
              candidates = findTargetCandidates(sessionId, key);
              if (candidates.length > 0) chosen = pickCandidate(candidates, needle) || chosen;
            }
            let visible = await waitForValue(
              () => (hasBox(chosen.row) ? true : null),
              tokenRef, token, 900,
            );
            if (token !== tokenRef.current) return;
            if (!visible) {
              const again = revealHiddenAncestors(chosen.row, chosen.scroller);
              if (again) {
                await nextFrames(2);
                if (token !== tokenRef.current) return;
                candidates = findTargetCandidates(sessionId, key);
                if (candidates.length > 0) chosen = pickCandidate(candidates, needle) || chosen;
                visible = await waitForValue(
                  () => (hasBox(chosen.row) ? true : null),
                  tokenRef, token, 700,
                );
              }
            }
            if (token !== tokenRef.current) return;
            if (!visible) {
              setLocateError('error.locate');
              return;
            }
            let ranges = collectRanges(chosen.row, needle);
            if (ranges.length === 0) {
              const terms = needle.split(/\s+/u).filter(Boolean);
              if (terms.length > 1) {
                ranges = [];
                for (const term of terms) ranges.push(...collectRanges(chosen.row, term));
              }
            }
            applyHighlight(ranges);
            setLocateNotice(ranges.length === 0 ? 'state.locatedNoHighlight' : null);
            scrollToRect(chosen.scroller, anchorRectOf(chosen.row, ranges));
            await nextFrames(2);
            if (token !== tokenRef.current) return;
            scrollToRect(chosen.scroller, anchorRectOf(chosen.row, ranges));
            holdTargetPosition(chosen.scroller, chosen.row, ranges, tokenRef, token);
            const roleLabel = tRef.current(hit.role === 'user' ? 'role.user' : 'role.assistant');
            const snippetText = hit.snippet.length > 60
              ? `${hit.snippet.slice(0, 60)}…`
              : hit.snippet;
            setAnnouncement(tRef.current('announce.located', {
              index: index + 1,
              total: search.hits.length,
              role: roleLabel,
              snippet: snippetText,
            }));
          } catch {
            if (token === tokenRef.current) setLocateError('error.locate');
          } finally {
            if (token === tokenRef.current) setLocating(false);
          }
        }, [applyHighlight, ctx, query, search.hits.length, sessionId]);

        const step = useCallback((delta) => {
          const hits = search.hits;
          if (search.status !== 'ready' || hits.length === 0) return;
          let next;
          if (activeIndex < 0) next = delta > 0 ? 0 : hits.length - 1;
          else next = (activeIndex + delta + hits.length) % hits.length;
          void locate(hits[next], next);
        }, [activeIndex, locate, search.hits, search.status]);

        const loadMore = useCallback(async () => {
          if (search.status !== 'ready' || search.hasMore !== true || loadingMore) return;
          const trimmedQuery = query.trim();
          if (trimmedQuery === '') return;
          const requestId = requestSeq.current;
          const offset = search.hits.length;
          setLoadingMore(true);
          setMoreError(false);
          if (loadMoreAbortRef.current !== null) loadMoreAbortRef.current.abort();
          const controller = new AbortController();
          loadMoreAbortRef.current = controller;
          try {
            const result = await requestHits(sessionId, trimmedQuery, offset, controller.signal);
            if (controller.signal.aborted || requestSeq.current !== requestId) return;
            setSearch((current) => {
              if (current.status !== 'ready') return current;
              return {
                ...current,
                hits: [...current.hits, ...result.hits],
                total: result.total,
                hasMore: result.hasMore,
              };
            });
            setAnnouncement(tRef.current('announce.loadedMore', { count: result.hits.length }));
          } catch {
            if (controller.signal.aborted || requestSeq.current !== requestId) return;
            setMoreError(true);
          } finally {
            if (loadMoreAbortRef.current === controller) loadMoreAbortRef.current = null;
            if (requestSeq.current === requestId) setLoadingMore(false);
          }
        }, [loadingMore, query, search.hasMore, search.hits.length, search.status, sessionId]);

        const retryLocate = () => {
          const hit = search.hits[activeIndex];
          if (hit !== undefined) void locate(hit, activeIndex);
        };

        const onInputKeyDown = (event) => {
          if (composingRef.current || isComposingEvent(event)) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            step(event.shiftKey ? -1 : 1);
          }
        };

        const onPanelKeyDown = (event) => {
          if (composingRef.current || isComposingEvent(event)) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            step(event.key === 'ArrowDown' ? 1 : -1);
          }
        };

        const trimmed = query.trim();
        const hits = search.hits;
        const countLabel = search.status === 'ready' && hits.length > 0
          ? `${activeIndex >= 0 ? `${activeIndex + 1}/` : ''}${hits.length}`
          : '';
        const statusText = locating ? t('state.locating') : countLabel;

        let body;
        if (trimmed === '') {
          body = null;
        } else if (search.status === 'loading') {
          body = h('div', { className: 'dcs-state', role: 'status' }, t('state.loading'));
        } else if (search.status === 'error') {
          body = h('div', { className: 'dcs-state dcs-error', role: 'alert' },
            h('span', null, t(errorKey(search.error))),
            h('button', {
              type: 'button',
              className: 'dcs-retry dcs-retry-inline',
              onClick: () => { setSearchNonce(value => value + 1); },
            }, t('action.retry')));
        } else if (search.status === 'ready' && hits.length === 0) {
          body = h('div', { className: 'dcs-state', role: 'status' }, t('state.empty'));
        } else if (search.status === 'ready') {
          const rows = hits.map((hit, index) => {
            const roleKey = hit.role === 'user' ? 'role.user' : 'role.assistant';
            return h('li', {
              key: `${hit.seq}:${index}`,
              id: optionId(index),
              role: 'option',
              className: 'dcs-result',
              'aria-selected': index === activeIndex ? 'true' : 'false',
              'data-active': index === activeIndex ? 'true' : undefined,
              onMouseDown: (event) => { event.preventDefault(); },
              onClick: () => {
                void locate(hit, index);
                const input = inputRef.current;
                if (input !== null && typeof input.focus === 'function') {
                  input.focus({ preventScroll: true });
                }
              },
            },
            h('span', {
              className: 'dcs-role',
              'data-role': hit.role === 'user' ? 'user' : 'assistant',
            }, t(roleKey)),
            h('span', { className: 'dcs-snippet' }, highlightParts(hit.snippet, trimmed)));
          });
          const list = h('ul', {
            className: 'dcs-list',
            id: listboxId,
            role: 'listbox',
            'aria-label': t('panel.label'),
            ref: listRef,
          }, rows);
          const more = search.hasMore === true
            ? h('div', { className: 'dcs-more-wrap' },
              h('button', {
                type: 'button',
                className: 'dcs-more',
                'data-error': moreError ? 'true' : undefined,
                disabled: loadingMore,
                onClick: () => { void loadMore(); },
              }, loadingMore
                ? t('state.loadingMore')
                : moreError ? t('error.loadMore') : t('action.loadMore')))
            : null;
          body = h(React.Fragment, null, list, more);
        } else {
          body = null;
        }

        const footerStatus = locateError !== null
          ? t(locateError)
          : locateNotice !== null
            ? t(locateNotice)
            : locating ? t('state.locating') : '';
        const footerTone = locateError !== null
          ? 'dcs-footer-status dcs-footer-error'
          : locateNotice !== null
            ? 'dcs-footer-status dcs-footer-notice'
            : 'dcs-footer-status';
        const hasFooter = footerStatus !== ''
          || (locateError !== null && search.hits[activeIndex] !== undefined)
          || (search.status === 'ready' && search.total > hits.length);

        return h('div', {
          ref: panelRef,
          className: 'dcs-panel',
          role: 'dialog',
          'aria-label': t('panel.label'),
          onKeyDown: onPanelKeyDown,
          style: {
            top: `${position.top}px`,
            right: `${position.right}px`,
            maxHeight: `${position.maxHeight}px`,
          },
        },
        h('div', { className: body === null ? 'dcs-bar dcs-bar-solo' : 'dcs-bar' },
          h(SearchIcon, { size: 16 }),
          h('input', {
            ref: inputRef,
            className: 'dcs-input',
            type: 'text',
            role: 'combobox',
            'aria-expanded': search.status === 'ready' && hits.length > 0,
            'aria-controls': search.status === 'ready' && hits.length > 0 ? listboxId : undefined,
            'aria-activedescendant': activeIndex >= 0 && search.status === 'ready' && hits[activeIndex] !== undefined
              ? optionId(activeIndex)
              : undefined,
            'aria-autocomplete': 'list',
            'aria-haspopup': 'listbox',
            value: query,
            placeholder: t('input.placeholder'),
            'aria-label': t('input.aria'),
            autoComplete: 'off',
            spellCheck: false,
            onChange: (event) => { setQuery(event.target.value); },
            onKeyDown: onInputKeyDown,
            onCompositionStart: () => { composingRef.current = true; },
            onCompositionEnd: () => { composingRef.current = false; },
          }),
          h('span', { className: 'dcs-count' }, statusText),
          h('button', {
            type: 'button',
            className: 'dcs-icon-button',
            title: t('action.prev'),
            'aria-label': t('action.prev'),
            disabled: hits.length === 0,
            onClick: () => { step(-1); },
          }, h(ChevronIcon, { direction: 'up', size: 16 })),
          h('button', {
            type: 'button',
            className: 'dcs-icon-button',
            title: t('action.next'),
            'aria-label': t('action.next'),
            disabled: hits.length === 0,
            onClick: () => { step(1); },
          }, h(ChevronIcon, { direction: 'down', size: 16 })),
          h('button', {
            type: 'button',
            className: 'dcs-icon-button',
            title: t('action.refresh'),
            'aria-label': t('action.refresh'),
            disabled: trimmed === '' || search.status === 'loading',
            onClick: () => { setSearchNonce(value => value + 1); },
          }, h(RefreshIcon, { size: 15 })),
          h('button', {
            type: 'button',
            className: 'dcs-icon-button',
            title: t('action.close'),
            'aria-label': t('action.close'),
            onClick: () => { close(true); },
          }, h(CloseIcon, { size: 16 })),
        ),
        body === null ? null : h('div', { className: 'dcs-body' }, body),
        hasFooter ? h('div', { className: 'dcs-footer' },
          h('span', {
            className: footerTone,
            role: locateError !== null
              ? 'alert'
              : (locating || locateNotice !== null ? 'status' : undefined),
          }, footerStatus),
          locateError !== null && search.hits[activeIndex] !== undefined
            ? h('button', {
              type: 'button',
              className: 'dcs-retry',
              onClick: retryLocate,
            }, t('action.retry'))
            : null,
          search.status === 'ready' && search.total > hits.length
            ? h('span', { className: 'dcs-footer-truncated' },
              t('state.loaded', { shown: hits.length, total: search.total }))
            : null,
        ) : null,
        h('div', {
          className: 'dcs-live',
          role: 'status',
          'aria-live': 'polite',
          'aria-atomic': 'true',
        }, announcement));
      }

      function ConversationSearchButton(props) {
        const t = props.t || boundT;
        const sessionId = props.sessionId;
        const useChat = props.useChat;
        const [open, setOpen] = useState(false);
        const [focusRequest, setFocusRequest] = useState(0);
        const triggerRef = useRef(null);

        const closePanel = useCallback((restoreFocus = true) => {
          setOpen(false);
          if (restoreFocus !== false && typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
              const trigger = triggerRef.current;
              if (trigger !== null && typeof trigger.focus === 'function') {
                trigger.focus({ preventScroll: true });
              }
            });
          }
        }, []);

        useEffect(() => {
          if (open && (typeof sessionId !== 'string' || sessionId === '')) setOpen(false);
        }, [open, sessionId]);

        useEffect(() => {
          if (typeof window === 'undefined') return undefined;
          const onFindShortcut = (event) => {
            if (event.defaultPrevented || event.altKey || event.shiftKey) return;
            if (!(event.ctrlKey || event.metaKey)) return;
            if (event.key !== 'f' && event.key !== 'F' && event.code !== 'KeyF') return;
            if (typeof sessionId !== 'string' || sessionId === '') return;
            if (isComposingEvent(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
            setFocusRequest(value => value + 1);
          };
          window.addEventListener('keydown', onFindShortcut, true);
          return () => { window.removeEventListener('keydown', onFindShortcut, true); };
        }, [sessionId]);

        if (typeof sessionId !== 'string' || sessionId === '') return null;

        const panel = open && typeof createPortal === 'function'
          ? createPortal(h(ConversationSearchPanel, {
            t,
            sessionId,
            useChat,
            triggerRef,
            onClose: closePanel,
            focusRequest,
          }), document.body)
          : null;

        return h(React.Fragment, null,
          h('button', {
            ref: triggerRef,
            type: 'button',
            className: 'dcs-trigger',
            title: t('button.label'),
            'aria-label': t('button.aria'),
            'aria-expanded': open,
            'aria-haspopup': 'dialog',
            onClick: () => { setOpen(value => !value); },
          }, h(SearchIcon, { size: 16 })),
          panel);
      }

      ctx.effect(() => ctx.locale.register(NS, dictionaries), 'conversation-search: copy');

      ctx.effect(() => {
        const style = document.createElement('style');
        style.setAttribute('data-dsh-conversation-search', '');
        style.textContent = CSS;
        document.head.appendChild(style);
        return () => { style.remove(); };
      }, 'conversation-search: styles');

      ctx.effect(
        () => ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register({
            name: 'conversation.session.header.utilities',
            id: 'conversation-search',
            order: 10,
            locale: NS,
          }, ConversationSearchButton)),
        'conversation-search: header action',
      );
    }

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply,
    };
  },
});
