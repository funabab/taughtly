import { MARK_PROBLEMS } from '../lib/describe';
import type {
  FlushMessage,
  MarkAnswer,
  MarkHighlightedMessage,
  Mode,
  ModeMessage,
  PageMessage,
  ResultEvent,
} from '../lib/messages';
import {
  actedOn,
  describeTarget,
  editableRoot,
  isInteractive,
  isSignInPage,
  isTextField,
  readValue,
} from '../lib/page';
import type { MarkProblem, PageEvent } from '../lib/recording';

const MARKER = '__taughtlyRecorder';
/** CAPTURE_LIMITS.text, copied so that every recorded page does not load the whole contract. */
const MAX_RESULT = 500;

/**
 * Runs in the recorded tab only, after the person approved the site. It starts silent, asks the
 * background script what to do, and removes itself when the recording ends.
 */
export default defineUnlistedScript(() => {
  const scope = globalThis as typeof globalThis & { [MARKER]?: boolean };
  if (scope[MARKER]) return;
  scope[MARKER] = true;

  let mode: Mode = 'off';
  let picking = false;
  let signIn = false;
  /** The field being typed in, and its value when typing began. */
  let typing: { element: Element; before: string } | null = null;
  const removal = new AbortController();
  const badge = createBadge();

  function send(message: PageMessage): void {
    browser.runtime.sendMessage(message).catch(() => stop());
  }

  function report(event: PageEvent): void {
    send({ kind: 'page:event', event, url: location.href });
  }

  /** The one gate every captured event passes through. */
  function mayCapture(event?: Event): boolean {
    if (mode !== 'recording' || (event && !event.isTrusted)) return false;
    return !checkSignIn(event?.composedPath()[0]);
  }

  function checkSignIn(source?: EventTarget): boolean {
    const now = isSignInPage(source instanceof Node ? source.getRootNode() : undefined);
    if (now !== signIn) {
      signIn = now;
      if (now) {
        typing = null;
        setPicking(false);
      }
      send({ kind: 'page:sign-in', visible: now });
      render();
    }
    return now;
  }

  /** What a person can read in an element, or has typed into it. */
  function readText(element: Element): string {
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    ) {
      return element.value;
    }
    // biome-ignore lint/performance/useDomNodeTextContent: hidden text must not be captured
    return element instanceof HTMLElement ? element.innerText : (element.textContent ?? '');
  }

  function commitTyping(): void {
    if (!typing) return;
    const { element, before } = typing;
    typing = null;
    const text = readText(element);
    if (text === before || mode !== 'recording' || checkSignIn(element)) return;
    report({ type: 'input', target: describeTarget(element), value: readValue(element, text) });
  }

  /** Starts on a real keystroke or paste, so a value the page's own script fills in is not a step. */
  function onTyping(event: Event): void {
    if (!mayCapture(event)) return;
    const source = event.composedPath()[0];
    if (!(source instanceof Element)) return;
    const element = isTextField(source) ? source : editableRoot(source);
    if (!element || typing?.element === element) return;
    commitTyping();
    typing = { element, before: readText(element) };
  }

  function onChange(event: Event): void {
    if (!mayCapture(event)) return;
    const element = event.composedPath()[0];
    // Text fields report through typing instead.
    if (!(element instanceof Element) || isTextField(element)) return;
    if (element instanceof HTMLSelectElement) {
      const text = [...element.selectedOptions].map((option) => option.text).join(', ');
      report({ type: 'select', target: describeTarget(element), value: readValue(element, text) });
    } else if (element instanceof HTMLInputElement) {
      if (element.type === 'checkbox' || element.type === 'radio') {
        report({ type: 'toggle', target: describeTarget(element), checked: element.checked });
      } else if (element.type === 'file') {
        report({ type: 'gap', reason: 'file' });
      } else {
        report({
          type: 'input',
          target: describeTarget(element),
          value: readValue(element, element.value),
        });
      }
    }
  }

  let lastClick = 0;

  function onClick(event: MouseEvent): void {
    if (picking || justPicked(event) || !mayCapture(event)) return;
    const source = event.composedPath()[0];
    if (!(source instanceof Element)) return;
    const element = actedOn(source);
    // Dragging over text to select it also ends in a click, but it is not a step.
    if (element === source && !isInteractive(source) && !getSelection()?.isCollapsed) return;
    const field = element instanceof HTMLLabelElement ? element.control : element;
    // Fields report through typing and change events, so clicking into one is not a step.
    if (
      field &&
      (isTextField(field) ||
        field instanceof HTMLSelectElement ||
        editableRoot(field) ||
        (field instanceof HTMLInputElement &&
          ['checkbox', 'radio', 'file', 'range', 'color'].includes(field.type)))
    ) {
      return;
    }
    commitTyping();
    lastClick = event.timeStamp;
    report({
      type: 'click',
      target: describeTarget(element),
      ...(element instanceof HTMLAnchorElement &&
        element.hasAttribute('download') && { opens: 'download' as const }),
    });
  }

  function onSubmit(event: SubmitEvent): void {
    // A submit that follows a click on its button is already recorded.
    if (!mayCapture(event) || event.timeStamp - lastClick < 100) return;
    commitTyping();
    if (event.target instanceof HTMLFormElement) {
      report({ type: 'submit', target: describeForm(event.target) });
    }
  }

  function describeForm(form: HTMLFormElement) {
    // A form's text is everything inside it, so name it only when the page does.
    const { tag, role, name, ...rest } = describeTarget(form);
    return {
      tag,
      role: role ?? 'form',
      ...(form.hasAttribute('aria-label') && name && { name }),
      ...rest,
    };
  }

  /** A click inside an embedded page is invisible here, but it does take focus. */
  function onWindowBlur(): void {
    setTimeout(() => {
      if (document.activeElement instanceof HTMLIFrameElement && mayCapture()) {
        report({ type: 'gap', reason: 'embedded-frame' });
      }
    }, 0);
  }

  // --- Marking a result ---

  let hovered: Element | null = null;
  /** Where the press began. A longer drag selects text; anything shorter is a click. */
  let press: { element: Element | null; x: number; y: number } | null = null;
  let pickedAt = Number.NEGATIVE_INFINITY;

  /** The second half of a double click belongs to the mark, not to the page. */
  function justPicked(event: Event): boolean {
    return event.isTrusted && event.timeStamp - pickedAt < 500;
  }

  function setPicking(on: boolean): void {
    if (on === picking) return;
    picking = on;
    hovered = null;
    press = null;
    if (on) badge.say(null);
    badge.outline(null);
    render();
  }

  function pickable(source: EventTarget | undefined): Element | null {
    return source instanceof Element &&
      source !== document.documentElement &&
      source !== document.body
      ? source
      : null;
  }

  function onPickMove(event: Event): void {
    if (!picking) return;
    hovered = pickable(event.composedPath()[0]);
    badge.outline(hovered);
  }

  /** While choosing a result, the page must not react to the click that chooses it. */
  function onPickClick(event: MouseEvent): void {
    if (!event.isTrusted || !(picking || justPicked(event))) return;
    event.stopImmediatePropagation();
    const source = pickable(event.composedPath()[0]);
    // The browser's own text selection stays on, so a value can be marked by dragging over it.
    // Preventing pointerdown would also drop the mousedown that starts the selection.
    const selects = event.type.endsWith('down') && !(source instanceof HTMLSelectElement);
    if (!selects || !picking) event.preventDefault();
    if (!picking) return;

    if (event.type === 'mousedown') {
      getSelection()?.removeAllRanges();
      press = { element: source, x: event.clientX, y: event.clientY };
    } else if (event.type === 'click') {
      const moved = press ? Math.hypot(event.clientX - press.x, event.clientY - press.y) : 0;
      const dragged = moved > 8 ? selectedValue() : null;
      if (dragged) pick(dragged.element, dragged.text);
      else pick(press?.element ?? source);
      press = null;
    }
  }

  /** Dragging a link or picture would start a drag instead of marking it. */
  function onPickDrag(event: DragEvent): void {
    if (picking && event.isTrusted) event.preventDefault();
  }

  function onPickKey(event: KeyboardEvent): void {
    if (!picking || !event.isTrusted) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      setPicking(false);
      send({ kind: 'page:picked' });
    } else if (event.key === 'Enter' && hovered) {
      event.preventDefault();
      event.stopImmediatePropagation();
      pick(hovered);
    }
  }

  /** Selected text in whole words, and the smallest element that holds it. */
  function selectedValue(): { element: Element; text: string } | null {
    const selection = getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    const root = range.commonAncestorContainer;
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (
      let node: Node | null = root instanceof Text ? root : walker.nextNode();
      node;
      node = walker.nextNode()
    ) {
      // A drag often ends just inside the next line without selecting anything there.
      if (node instanceof Text && range.intersectsNode(node) && part(node, range).trim()) {
        nodes.push(node);
      }
    }
    // A drag past the end of a value also takes the next row's label, which is never the answer.
    const values = nodes.filter((node) => !node.parentElement?.closest('dt,th'));
    const chosen = values.length > 0 ? values : nodes;
    const [first] = chosen;
    const last = chosen.at(-1);
    if (!first?.parentElement || !last) return null;

    const whole = document.createRange();
    whole.setStart(
      first,
      wordStart(first.data, first === range.startContainer ? range.startOffset : 0),
    );
    whole.setEnd(
      last,
      wordEnd(last.data, last === range.endContainer ? range.endOffset : last.length),
    );
    const common = whole.commonAncestorContainer;
    const element = common instanceof Element ? common : common.parentElement;
    return element && { element, text: whole.toString().trim() };
  }

  function part(node: Text, range: Range): string {
    return node.data.slice(
      node === range.startContainer ? range.startOffset : 0,
      node === range.endContainer ? range.endOffset : node.length,
    );
  }

  function wordStart(text: string, offset: number): number {
    let at = offset;
    if (/\S/.test(text[at] ?? '')) while (at > 0 && /\S/.test(text[at - 1] ?? '')) at--;
    return at;
  }

  function wordEnd(text: string, offset: number): number {
    let at = offset;
    if (/\S/.test(text[at - 1] ?? '')) while (at < text.length && /\S/.test(text[at] ?? '')) at++;
    return at;
  }

  /** Several values at once. A skill needs to know which one is the answer. */
  function isWholeSection(element: Element): boolean {
    return (
      element.matches('main,section,form,table,thead,tbody,tr,dl,ul,ol,nav,header,footer') &&
      [...element.querySelectorAll('*')].filter(
        (child) => child.matches(':not(:has(*))') && child.textContent?.trim(),
      ).length > 1
    );
  }

  function pick(element: Element | null, selected?: string): void {
    const text = element && (selected ?? readText(element)).trim();
    if (!element || !text) refuse('no-text');
    else if (isWholeSection(element) || text.length > MAX_RESULT) refuse('too-much');
    else void saveResult(element, text);
  }

  /** Marking stays on, so the next click can put it right. */
  function refuse(problem: MarkProblem): void {
    badge.say('problem', MARK_PROBLEMS[problem]);
    send({ kind: 'page:mark-failed', problem });
  }

  async function saveResult(element: Element, text: string): Promise<void> {
    if (checkSignIn(element)) return refuse('not-recording');
    const target = describeTarget(element);
    // For a plain element the name is the value itself. Look for the text that labels it instead.
    if (!isTextField(element)) {
      const label = resultLabel(element);
      if (label) target.name = label;
      else delete target.name;
    }
    const event: ResultEvent = { type: 'result', target, value: readValue(element, text) };
    if (event.value.state === 'hidden') return refuse('private');

    setPicking(false);
    pickedAt = performance.now();
    getSelection()?.removeAllRanges();
    const message: PageMessage = { kind: 'page:mark', event, url: location.href };
    const answer: MarkAnswer = await browser.runtime
      .sendMessage(message)
      .catch(() => ({ saved: false, problem: 'unreachable' }));
    if (answer.saved) badge.say('marked', `Result marked: ${text}`);
    else badge.say('problem', MARK_PROBLEMS[answer.problem]);
  }

  function resultLabel(element: Element): string | null {
    const cell = element.closest('td,dd');
    const row = cell?.closest('tr');
    const label =
      cell?.localName === 'dd'
        ? previous(cell, 'dt')
        : (row?.querySelector('th') ??
          (cell ? cell.closest('table')?.querySelectorAll('thead th')[indexOf(cell)] : null));
    const text = (label ?? element.previousElementSibling)?.textContent?.trim() ?? '';
    const clean = readValue(element, text.replace(/[:：]\s*$/, ''));
    return clean.state === 'text' && clean.text && clean.text.length <= 60 ? clean.text : null;
  }

  function previous(element: Element, tag: string): Element | null {
    let sibling = element.previousElementSibling;
    while (sibling && sibling.localName !== tag) sibling = sibling.previousElementSibling;
    return sibling;
  }

  function indexOf(cell: Element): number {
    return [...(cell.parentElement?.children ?? [])].indexOf(cell);
  }

  // --- Lifecycle ---

  function apply(message: ModeMessage): void {
    if (message.mode === 'off') {
      stop();
      return;
    }
    if (message.mode !== mode) {
      mode = message.mode;
      if (mode !== 'recording') typing = null;
    }
    if (message.picking && !picking && mode === 'recording') {
      // Text that is already selected is the quickest, and a keyboard-only, way to mark a result.
      const selected = selectedValue();
      if (selected) {
        setPicking(true);
        pick(selected.element, selected.text);
        return;
      }
    }
    setPicking(message.picking && mode === 'recording');
    render();
  }

  function render(): void {
    badge.show(mode, picking, signIn);
  }

  function markHighlighted(): void {
    const selected = selectedValue();
    if (mode !== 'recording') refuse('not-recording');
    else if (selected) pick(selected.element, selected.text);
    else refuse('no-highlight');
  }

  function onMessage(
    message: ModeMessage | FlushMessage | MarkHighlightedMessage,
    _sender: unknown,
    respond: () => void,
  ) {
    if (message.kind === 'flush') commitTyping();
    else if (message.kind === 'mark-highlighted') markHighlighted();
    else if (message.kind === 'mode') apply(message);
    respond();
  }

  function stop(): void {
    mode = 'off';
    typing = null;
    removal.abort();
    observer.disconnect();
    badge.remove();
    try {
      browser.runtime.onMessage.removeListener(onMessage);
    } catch {
      // The extension was reloaded or removed.
    }
    delete scope[MARKER];
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (!removal.signal.aborted) checkSignIn();
    }, 250);
  });

  const listen = { capture: true, signal: removal.signal } as const;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
    addEventListener(type, onPickClick, listen);
  }
  addEventListener('dragstart', onPickDrag, listen);
  addEventListener('pointermove', onPickMove, { ...listen, passive: true });
  addEventListener('focusin', onPickMove, listen);
  addEventListener('keydown', onPickKey, listen);
  addEventListener('beforeinput', onTyping, listen);
  addEventListener('focusout', commitTyping, listen);
  addEventListener('change', onChange, listen);
  addEventListener('click', onClick, listen);
  addEventListener('submit', onSubmit, listen);
  addEventListener('pagehide', commitTyping, listen);
  addEventListener('blur', onWindowBlur, { signal: removal.signal });
  // Enter in a search box can navigate before the field loses focus.
  addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.isTrusted && typing && isTextField(typing.element)) {
        if (typing.element instanceof HTMLInputElement) commitTyping();
      }
    },
    listen,
  );

  browser.runtime.onMessage.addListener(onMessage);

  const begin = async () => {
    const answer: ModeMessage = await browser.runtime.sendMessage({ kind: 'page:hello' });
    apply(answer);
    if (mode === 'off') return;
    checkSignIn();
    if (document.documentElement) {
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['type', 'autocomplete', 'class', 'style', 'hidden', 'open'],
      });
    }
  };
  begin().catch(() => stop());
});

/**
 * The marker in the page: what is happening right now. It never takes clicks. Its colours are the
 * values from brand.css, copied because no stylesheet may reach the recorded page.
 */
function createBadge() {
  const host = document.createElement('taughtly-recorder');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { all: initial; }
    .pill {
      position: fixed; z-index: 2147483647; left: 50%; bottom: 20px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 11px; box-sizing: border-box;
      max-width: calc(100vw - 32px); padding: 10px 17px 10px 15px; border-radius: 21px;
      background: #1b1e24; color: #f6f7f9; pointer-events: none;
      font: 600 14px/1.35 system-ui, sans-serif;
      box-shadow: 0 0 0 1.5px #f6f7f9, 0 6px 20px rgb(0 0 0 / .3);
    }
    .sign { position: relative; flex: none; width: 12px; height: 12px; }
    [data-mode=recording] .sign, [data-mode=recording] .sign::after { border-radius: 50%; background: #f6f7f9; }
    [data-mode=recording] .sign::after {
      content: ''; position: absolute; inset: 0; animation: ring 2s cubic-bezier(.23, 1, .32, 1) infinite;
    }
    [data-mode=paused] .sign { border-radius: 2px; background: #a5a9b1; }
    [data-mode=picking] .sign { border-radius: 50%; box-shadow: inset 0 0 0 3px #f6f7f9; }
    [data-mode=marked] .sign::after {
      content: ''; position: absolute; left: 3px; top: -1px; width: 4px; height: 9px;
      border: solid #f6f7f9; border-width: 0 2.5px 2.5px 0; transform: rotate(45deg);
    }
    [data-mode=problem] .sign { background: #f6f7f9; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
    @keyframes ring { from { opacity: .6 } to { opacity: 0; transform: scale(2.2) } }
    @media (prefers-reduced-motion: reduce) { [data-mode=recording] .sign::after { animation: none; } }
    .text { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    .box {
      position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 4px;
      outline: 3px solid #1b1e24; outline-offset: 2px; background: rgb(128 128 128 / .14);
      box-shadow: 0 0 0 7px #f6f7f9;
    }
  </style><div class="box" hidden></div><div class="pill" role="status"><span class="sign"></span><span class="text"></span></div>`;
  const pill = root.querySelector<HTMLElement>('.pill');
  const text = root.querySelector<HTMLElement>('.text');
  const box = root.querySelector<HTMLElement>('.box');

  type State = 'recording' | 'paused' | 'picking' | 'marked' | 'problem';
  let usual: [State, string] = ['paused', ''];
  let news: ReturnType<typeof setTimeout> | undefined;

  function draw([state, words]: [State, string]): void {
    if (!pill || !text) return;
    pill.dataset.mode = state;
    text.textContent = words;
  }

  return {
    show(mode: Mode, picking: boolean, signIn: boolean) {
      if (mode === 'off') return host.remove();
      usual = picking
        ? ['picking', 'Click the result, or drag over it. Press Esc to cancel']
        : signIn
          ? ['paused', 'Sign-in page. Taughtly is not recording']
          : mode === 'recording'
            ? ['recording', 'Taughtly is recording this tab']
            : ['paused', 'Taughtly is paused'];
      if (news === undefined) draw(usual);
      if (!host.isConnected) document.documentElement?.append(host);
    },
    /** Shows what came of a mark for a few seconds, then goes back to the usual words. */
    say(state: 'marked' | 'problem' | null, words = '') {
      clearTimeout(news);
      news = undefined;
      if (!state) return draw(usual);
      draw([state, words]);
      news = setTimeout(() => {
        news = undefined;
        draw(usual);
      }, 4000);
    },
    outline(element: Element | null) {
      if (!box) return;
      box.hidden = !element;
      if (!element) return;
      const { left, top, width, height } = element.getBoundingClientRect();
      Object.assign(box.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      });
    },
    remove: () => host.remove(),
  };
}
