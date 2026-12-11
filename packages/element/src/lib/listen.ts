import { type ListenerSelector, metadataStore } from "./metadata.js";

export function listen<This extends HTMLElement>(
  event: string,
  selector?: ListenerSelector<This> | string,
) {
  return function listenDecorator(
    value: (e: any) => void,
    ctx: ClassMethodDecoratorContext<This>,
  ): void {
    const metadata = metadataStore.read<This>(ctx.metadata);

    let selectorInternal: ListenerSelector<This> = (el) => el.shadowRoot ?? el;
    let callbackInternal: (e: any) => void = value;

    if (selector) {
      if (typeof selector === "string") {
        selectorInternal = (el: This) => el.shadowRoot ?? el;

        callbackInternal = function (this: This, e: any) {
          const path = e.composedPath ? e.composedPath() : [];
          let match: Element | null = null;

          for (const item of path) {
            if (item instanceof Element && item.matches(selector)) {
              match = item;
              break;
            }

            if (item === this || (this.shadowRoot && item === this.shadowRoot)) {
              break;
            }
          }

          if (!match && e.target instanceof Element) {
            match = e.target.closest(selector);
          }

          if (match) {
            value.call(this, e);
          }
        };
      } else {
        selectorInternal = selector;
      }
    }

    metadata.listeners.push({
      event,
      cb: callbackInternal,
      selector: selectorInternal,
    });
  };
}
