import type { ShadowResult } from "./result.js";

export class HTMLResult<T extends HTMLElement> implements ShadowResult {
  #template: HTMLTemplateElement;

  constructor(raw: TemplateStringsArray, ...values: any[]) {
    this.#template = document.createElement("template");
    this.#template.innerHTML = concat(raw, values);
  }

  createNode(): Node {
    return document.importNode(this.#template.content, true);
  }

  apply(el: T): void {
    if (el.shadowRoot) {
      el.shadowRoot.append(this.createNode());
    }
  }
}

export function html<T extends HTMLElement>(
  strings: TemplateStringsArray,
  ...values: any[]
): HTMLResult<T> {
  return new HTMLResult(strings, ...values);
}

export class CSSResult implements ShadowResult {
  #sheet;

  constructor(raw: TemplateStringsArray, ...values: any[]) {
    this.#sheet = new CSSStyleSheet();
    this.#sheet.replaceSync(concat(raw, values));
  }

  apply(el: HTMLElement): void {
    if (el.shadowRoot) {
      el.shadowRoot.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets, this.#sheet];
    }
  }
}

export function css(strings: TemplateStringsArray, ...values: any[]): CSSResult {
  return new CSSResult(strings, ...values);
}

function concat(strings: TemplateStringsArray, values: any[] = []) {
  let res = "";

  for (let i = 0; i < strings.length; i++) {
    res += strings[i];

    if (i < values.length) {
      res += String(values[i]);
    }
  }

  return res;
}
