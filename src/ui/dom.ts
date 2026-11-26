export type Child = Node | string | number | false | null | undefined | Child[];

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  props?: Record<string, any> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null) continue;
    if (key === 'class' || key === 'className') el.className = String(value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'string') el.style.cssText = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (key === 'html') {
      el.innerHTML = String(value);
    } else {
      (el as unknown as Record<string, unknown>)[key] = value;
    }
  }
  appendChildren(el, children);
  return el;
}

export function appendChildren(el: HTMLElement, children: Child[]) {
  for (const child of children.flat()) {
    if (child === false || child === null || child === undefined) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el: HTMLElement) {
  el.replaceChildren();
}

export function field(label: string, input: HTMLElement, hint?: string): HTMLLabelElement {
  return h('label', { className: 'field' }, h('span', { className: 'field-label' }, label), input, hint ? h('small', { className: 'hint' }, hint) : null);
}

export function numberInput(value: number, onInput: (v: number) => void, step = 0.1, min?: number, max?: number) {
  return h('input', {
    type: 'number',
    className: 'input',
    value: Number.isFinite(value) ? String(round(value, 4)) : '',
    step: String(step),
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    // Commit on change/blur rather than every keystroke; otherwise a full page
    // rerender from a coordinate callback would steal focus while typing.
    onchange: (e: Event) => onInput(Number((e.target as HTMLInputElement).value))
  } as Partial<HTMLInputElement>);
}

export function textInput(value: string, onInput: (v: string) => void, placeholder = '') {
  return h('input', {
    type: 'text',
    className: 'input',
    value,
    placeholder,
    onchange: (e: Event) => onInput((e.target as HTMLInputElement).value),
    oninput: (e: Event) => onInput((e.target as HTMLInputElement).value)
  } as Partial<HTMLInputElement>);
}

export function selectInput<T extends string | number>(value: T, options: Array<{ value: T; label: string }>, onChange: (v: T) => void) {
  return h(
    'select',
    {
      className: 'input',
      onchange: (e: Event) => {
        const raw = (e.target as HTMLSelectElement).value;
        const match = options.find((o) => String(o.value) === raw);
        onChange(match ? match.value : (raw as T));
      }
    } as Partial<HTMLSelectElement>,
    ...options.map((o) => h('option', { value: String(o.value), selected: o.value === value }, o.label))
  );
}

export function button(label: string, onClick: () => void, variant: 'primary' | 'ghost' | 'danger' | (string & {}) = 'ghost', extraClass = '') {
  return h('button', { className: `btn btn-${variant} ${extraClass}`, onclick: onClick, type: 'button' }, label);
}

export function badge(text: string, tone: 'ok' | 'bad' | 'warn' | 'info' = 'info') {
  return h('span', { className: `badge badge-${tone}` }, text);
}

export function statCard(label: string, value: string, sub?: string, tone: 'ok' | 'bad' | 'warn' | 'info' = 'info') {
  return h('div', { className: `stat-card tone-${tone}` }, h('div', { className: 'stat-label' }, label), h('div', { className: 'stat-value' }, value), sub ? h('div', { className: 'stat-sub' }, sub) : null);
}

export function confirmDanger(message: string): boolean {
  return window.confirm(message);
}

export function round(v: number, digits = 2): number {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}
