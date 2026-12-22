import { type AnyNode, type Element, isTag, isText } from 'domhandler';
import { parseDocument } from 'htmlparser2';

/**
 * What a page offers to someone who describes a task: its forms, the values it labels, and the
 * marked elements that can hold a message. Read from HTML as the server sent it, without running
 * scripts, so a page that builds its form in the browser shows no form here.
 *
 * Page text is data only. It names fields and results, and never adds steps, sites or permissions.
 */
export interface PageOutline {
  forms: OutlineForm[];
  /** Values the page labels, such as a `dt` and its `dd`. */
  values: OutlineValue[];
  /** Elements with a test ID, a DOM ID, or the role status or alert, and their text. */
  marked: OutlineMarked[];
  /** How often each test ID and DOM ID appears, to refuse ones that are not unique. */
  testIds: Record<string, number>;
  ids: Record<string, number>;
  /** Accessible names of every button, to refuse a button name that is not unique. */
  buttonNames: Record<string, number>;
  /** Field labels across the whole page, to refuse a label that is not unique. */
  fieldLabels: Record<string, number>;
  /** The page loads scripts, so it may build part of itself in the browser. */
  hasScripts: boolean;
}

export interface OutlineField {
  tag: 'input' | 'select' | 'textarea';
  type: string;
  name?: string | undefined;
  id?: string | undefined;
  /** The text a person reads as the field's label: its `label`, or its `aria-label`. */
  label?: string | undefined;
  value: string;
  checked: boolean;
}

export interface OutlineButton {
  /** Accessible name: `aria-label`, the button's text, or an input's value. */
  name: string;
  submits: boolean;
  fieldName?: string | undefined;
  fieldValue?: string | undefined;
}

export interface OutlineForm {
  action: string;
  method: string;
  fields: OutlineField[];
  buttons: OutlineButton[];
}

export interface OutlineValue {
  label: string;
  text: string;
  testId?: string | undefined;
  id?: string | undefined;
}

export interface OutlineMarked {
  text: string;
  testId?: string | undefined;
  id?: string | undefined;
  role?: string | undefined;
}

const MAX_TEXT = 300;
const IGNORED = new Set(['script', 'style', 'noscript', 'template', 'svg', 'head']);

/** One line, the way a browser computes accessible names: whitespace collapsed and trimmed. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function textOf(node: AnyNode): string {
  if (isText(node)) return node.data;
  if (!isTag(node) || IGNORED.has(node.name)) return '';
  return node.children.map(textOf).join('');
}

const visibleText = (node: AnyNode) => normalizeText(textOf(node));

function elements(node: AnyNode, out: Element[] = []): Element[] {
  if (isTag(node)) {
    out.push(node);
    if (IGNORED.has(node.name) && node.name !== 'head') return out;
  }
  if ('children' in node) for (const child of node.children) elements(child, out);
  return out;
}

function closest(node: Element, name: string): Element | undefined {
  for (let at = node.parent; at; at = at.parent) {
    if (isTag(at) && at.name === name) return at;
  }
  return undefined;
}

function count(map: Record<string, number>, key: string | undefined): void {
  if (key) map[key] = (map[key] ?? 0) + 1;
}

function nextTagSibling(node: Element): Element | undefined {
  for (let at = node.next; at; at = at.next) if (isTag(at)) return at;
  return undefined;
}

function attr(node: Element, name: string): string | undefined {
  const value = node.attribs[name];
  return value === undefined || value.trim() === '' ? undefined : value.trim();
}

function hidden(node: Element): boolean {
  for (let at: Element | undefined = node; at; at = parentTag(at)) {
    if ('hidden' in at.attribs || at.attribs['aria-hidden'] === 'true') return true;
    if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(at.attribs.style ?? '')) return true;
  }
  return false;
}

function parentTag(node: Element): Element | undefined {
  const parent = node.parent;
  return parent && isTag(parent) ? parent : undefined;
}

/** Reads one page. Never throws: HTML that cannot be read gives an empty outline. */
export function outlinePage(html: string): PageOutline {
  const document = parseDocument(html.slice(0, 1_000_000), { decodeEntities: true });
  const all = elements(document);
  const outline: PageOutline = {
    forms: [],
    values: [],
    marked: [],
    testIds: {},
    ids: {},
    buttonNames: {},
    fieldLabels: {},
    hasScripts: all.some((node) => node.name === 'script'),
  };

  const byId = new Map<string, Element>();
  const labelFor = new Map<string, string>();
  for (const node of all) {
    count(outline.testIds, attr(node, 'data-testid'));
    const id = attr(node, 'id');
    count(outline.ids, id);
    if (id && !byId.has(id)) byId.set(id, node);
    if (node.name === 'label') {
      const target = attr(node, 'for');
      if (target && !labelFor.has(target)) labelFor.set(target, visibleText(node));
    }
  }

  const labelOf = (node: Element): string | undefined => {
    const aria = attr(node, 'aria-label');
    if (aria) return normalizeText(aria);
    const labelledBy = attr(node, 'aria-labelledby');
    if (labelledBy) {
      const text = normalizeText(
        labelledBy
          .split(/\s+/)
          .map((ref) => {
            const target = byId.get(ref);
            return target ? visibleText(target) : '';
          })
          .join(' '),
      );
      if (text) return text;
    }
    const id = attr(node, 'id');
    const forLabel = id ? labelFor.get(id) : undefined;
    if (forLabel) return forLabel;
    const wrapping = closest(node, 'label');
    return wrapping ? visibleText(wrapping) || undefined : undefined;
  };

  const fieldOf = (node: Element): OutlineField | undefined => {
    if (node.name !== 'input' && node.name !== 'select' && node.name !== 'textarea') return;
    const type = node.name === 'input' ? (attr(node, 'type') ?? '').toLowerCase() : node.name;
    if (['submit', 'button', 'reset', 'image'].includes(type)) return;
    let value = node.attribs.value ?? '';
    if (node.name === 'textarea') value = textOf(node);
    if (node.name === 'select') {
      const options = elements(node).filter((child) => child.name === 'option');
      const chosen = options.find((option) => 'selected' in option.attribs) ?? options[0];
      value = chosen ? (chosen.attribs.value ?? visibleText(chosen)) : '';
    }
    const label = type === 'hidden' ? undefined : labelOf(node);
    return {
      tag: node.name,
      type,
      ...(attr(node, 'name') ? { name: attr(node, 'name') } : {}),
      ...(attr(node, 'id') ? { id: attr(node, 'id') } : {}),
      ...(label ? { label } : {}),
      value,
      checked: 'checked' in node.attribs,
    };
  };

  const buttonOf = (node: Element): OutlineButton | undefined => {
    const inputType = (attr(node, 'type') ?? '').toLowerCase();
    if (node.name === 'button') {
      const name = attr(node, 'aria-label') ?? visibleText(node);
      return {
        name: normalizeText(name),
        submits: inputType === '' || inputType === 'submit',
        ...(attr(node, 'name') ? { fieldName: attr(node, 'name') } : {}),
        ...(node.attribs.value !== undefined ? { fieldValue: node.attribs.value } : {}),
      };
    }
    if (node.name === 'input' && ['submit', 'button', 'reset'].includes(inputType)) {
      const name = attr(node, 'aria-label') ?? node.attribs.value ?? 'Submit';
      return {
        name: normalizeText(name),
        submits: inputType === 'submit',
        ...(attr(node, 'name') ? { fieldName: attr(node, 'name') } : {}),
        ...(node.attribs.value !== undefined ? { fieldValue: node.attribs.value } : {}),
      };
    }
    return undefined;
  };

  for (const node of all) {
    if (hidden(node)) continue;
    const button = buttonOf(node);
    if (button) count(outline.buttonNames, button.name);
    const field = fieldOf(node);
    if (field?.label) count(outline.fieldLabels, field.label);
  }

  for (const form of all.filter((node) => node.name === 'form')) {
    const inside = elements(form).slice(1);
    outline.forms.push({
      action: form.attribs.action ?? '',
      method: (attr(form, 'method') ?? 'get').toLowerCase(),
      fields: inside
        .filter((node) => !hidden(node) || node.attribs.type === 'hidden')
        .flatMap((node) => fieldOf(node) ?? []),
      buttons: inside.filter((node) => !hidden(node)).flatMap((node) => buttonOf(node) ?? []),
    });
  }

  const valueFrom = (label: string, node: Element): OutlineValue | undefined => {
    const text = visibleText(node);
    if (!label || !text || label.length > MAX_TEXT || text.length > MAX_TEXT) return undefined;
    return {
      label,
      text,
      ...(attr(node, 'data-testid') ? { testId: attr(node, 'data-testid') } : {}),
      ...(attr(node, 'id') ? { id: attr(node, 'id') } : {}),
    };
  };

  for (const node of all) {
    if (hidden(node)) continue;
    if (node.name === 'dt') {
      const value = nextTagSibling(node);
      if (value?.name === 'dd') {
        const found = valueFrom(visibleText(node), value);
        if (found) outline.values.push(found);
      }
    }
    if (node.name === 'th' && closest(node, 'tr')) {
      // A header cell followed by a data cell in the same row: "Status | Delayed".
      const value = nextTagSibling(node);
      if (value?.name === 'td') {
        const found = valueFrom(visibleText(node), value);
        if (found) outline.values.push(found);
      }
    }
    if (node.name === 'output' || (attr(node, 'aria-labelledby') && !fieldOf(node))) {
      const label = labelOf(node);
      if (label) {
        const found = valueFrom(label, node);
        if (found) outline.values.push(found);
      }
    }
    const testId = attr(node, 'data-testid');
    const id = attr(node, 'id');
    const role = attr(node, 'role');
    const isMessage = role === 'status' || role === 'alert';
    if (testId || id || isMessage) {
      const text = visibleText(node);
      if (text && text.length <= MAX_TEXT) {
        outline.marked.push({
          text,
          ...(testId ? { testId } : {}),
          ...(id ? { id } : {}),
          ...(isMessage ? { role } : {}),
        });
      }
    }
  }

  return outline;
}
