import type { FlushMessage, Mode, ModeMessage, PageMessage } from '../lib/messages';
import {
  actedOn,
  describeTarget,
  editableRoot,
  isSignInPage,
  isTextField,
  readValue,
} from '../lib/page';
import type { PageEvent } from '../lib/recording';

const MARKER = '__taughtlyRecorder';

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
    if (picking || !mayCapture(event)) return;
    const source = event.composedPath()[0];
    if (!(source instanceof Element)) return;
    const element = actedOn(source);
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

  function setPicking(on: boolean): void {
    if (on === picking) return;
    picking = on;
    hovered = null;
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
  function onPickClick(event: Event): void {
    if (!picking || !event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'click') pick(pickable(event.composedPath()[0]));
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

  function pick(element: Element | null): void {
    setPicking(false);
    send({ kind: 'page:picked' });
    if (element) reportResult(element, readText(element));
  }

  function reportResult(element: Element, text: string): void {
    if (!mayCapture()) return;
    const target = describeTarget(element);
    // For a plain element the name is the value itself. Look for the text that labels it instead.
    if (!isTextField(element)) {
      const label = resultLabel(element);
      if (label) target.name = label;
      else delete target.name;
    }
    report({ type: 'result', target, value: readValue(element, text) });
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
      const selection = getSelection();
      const text = selection?.toString().trim();
      const container = selection?.rangeCount
        ? selection.getRangeAt(0).commonAncestorContainer
        : null;
      const element = container instanceof Element ? container : container?.parentElement;
      if (text && element) {
        reportResult(element, text);
        selection?.removeAllRanges();
        send({ kind: 'page:picked' });
        return;
      }
    }
    setPicking(message.picking && mode === 'recording');
    render();
  }

  function render(): void {
    badge.show(mode, picking, signIn);
  }

  function onMessage(message: ModeMessage | FlushMessage, _sender: unknown, respond: () => void) {
    if (message.kind === 'flush') commitTyping();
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

/** The marker in the page: what is happening right now. It never takes clicks. */
function createBadge() {
  const host = document.createElement('taughtly-recorder');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { all: initial; }
    .pill {
      position: fixed; z-index: 2147483647; left: 50%; bottom: 20px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 9px; box-sizing: border-box;
      max-width: calc(100vw - 32px); padding: 9px 15px 9px 13px; border-radius: 10px;
      background: #14213d; color: #fff; pointer-events: none;
      font: 600 14px/1.3 system-ui, sans-serif;
      box-shadow: 0 0 0 1px rgb(255 255 255 / .18), 0 6px 20px rgb(20 33 61 / .28);
    }
    .dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #ff6a33; }
    [data-mode=paused] .dot { border-radius: 2px; background: #a9b4c9; }
    [data-mode=picking] .dot { border-radius: 3px; background: #ffd23f; }
    .box {
      position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 5px;
      outline: 3px solid #d13c08; outline-offset: 2px; background: rgb(209 60 8 / .1);
    }
  </style><div class="box" hidden></div><div class="pill" role="status"><span class="dot"></span><span class="text"></span></div>`;
  const pill = root.querySelector<HTMLElement>('.pill');
  const text = root.querySelector<HTMLElement>('.text');
  const box = root.querySelector<HTMLElement>('.box');

  return {
    show(mode: Mode, picking: boolean, signIn: boolean) {
      if (mode === 'off') return host.remove();
      if (!pill || !text) return;
      const state = picking ? 'picking' : mode === 'recording' && !signIn ? 'recording' : 'paused';
      pill.dataset.mode = state;
      text.textContent = picking
        ? 'Click the result, or press Esc to cancel'
        : signIn
          ? 'Sign-in page. Taughtly is not recording'
          : state === 'recording'
            ? 'Taughtly is recording this tab'
            : 'Taughtly is paused';
      if (!host.isConnected) document.documentElement?.append(host);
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
