import { expect, assert } from "chai";
import { effect, observe } from "@joist/observable";

import { attr } from "./attr.js";
import { element } from "./element.js";

it("should read and parse the correct values", () => {
  @element({
    tagName: "attr-test-1",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor value1 = 100; // no attribute

    @attr()
    accessor value2 = 0; // number

    @attr()
    accessor value3 = false; // boolean

    @attr()
    accessor value4 = "hello"; // string
  }

  const container = document.createElement("div");
  container.innerHTML = /*html*/ `
    <attr-test-1 value2="2" value3 value4="world"></attr-test-1>
  `;

  document.body.append(container);

  const el = document.querySelector<MyElement>("attr-test-1");

  assert.isNotNull(el);

  expect(el.value1).to.equal(100);
  expect(el.value2).to.equal(2);
  expect(el.value3).to.equal(true);
  expect(el.value4).to.equal("world");

  container.remove();
});

it("should not write falsy props to attributes", async () => {
  @element({
    tagName: "attr-test-2",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor value1 = undefined;

    @attr()
    accessor value2 = null;

    @attr()
    accessor value3 = "";
  }

  const el = new MyElement();

  expect(el.hasAttribute("value1")).to.be.false;
  expect(el.hasAttribute("value2")).to.be.false;
  expect(el.hasAttribute("value3")).to.be.false;
});

it("should update attributes when props are changed", async () => {
  @element({
    tagName: "attr-test-3",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor value1 = "hello"; // no attribute

    @attr()
    accessor value2 = 0; // number

    @attr()
    accessor value3 = true; // boolean

    @attr()
    accessor value4 = false; // boolean
  }

  const el = new MyElement();

  el.value1 = "world";
  el.value2 = 100;
  el.value3 = false;
  el.value4 = true;

  expect(el.getAttribute("value1")).to.equal("world");
  expect(el.getAttribute("value2")).to.equal("100");
  expect(el.hasAttribute("value3")).to.be.false;
  expect(el.hasAttribute("value4")).to.be.true;
});

it("should normalize attribute names", async () => {
  const value2 = "Value 2";
  const value3 = Symbol("Value from SYMBOL");

  @element({
    tagName: "attr-test-4",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor Value1 = "hello";

    @attr()
    accessor [value2] = 0;

    @attr()
    accessor [value3] = true;
  }

  const el = new MyElement();

  document.body.append(el);

  expect([...el.attributes].map((attr) => attr.name)).to.deep.equal([
    "value1",
    "value-2",
    "value-from-symbol",
  ]);

  el.remove();
});

it("should throw an error for symbols with no description", async () => {
  expect(() => {
    const value = Symbol();

    @element({
      tagName: "attr-test-4",
    })
    class MyElement extends HTMLElement {
      @attr()
      accessor [value] = true;
    }

    new MyElement();
  }).to.throw("Cannot handle Symbol property without description");
});

it("non reflective attributes should still read new attribute values", async () => {
  @element({
    tagName: "attr-test-6",
  })
  class MyElement extends HTMLElement {
    @attr({ reflect: false })
    accessor value = "foo";
  }

  const el = new MyElement();
  el.setAttribute("value", "bar");

  expect(el.value).to.equal("bar");
});

it("should allow a manually defined attribute name", async () => {
  @element({
    tagName: "attr-test-7",
  })
  class MyElement extends HTMLElement {
    @attr({
      name: "aria-label",
    })
    accessor value = "";
  }

  const el = new MyElement();
  el.setAttribute("aria-label", "TEST");

  document.body.append(el);

  expect(el.value).to.equal("TEST");

  el.remove();
});

it("should update property when attribute changes", async () => {
  @element({
    tagName: "attr-test-8",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor value = "foo";

    @attr()
    accessor count = 0;

    @attr()
    accessor enabled = false;
  }

  const el = new MyElement();
  document.body.append(el);

  // Test string property
  el.setAttribute("value", "bar");
  expect(el.value).to.equal("bar");

  // Test number property
  el.setAttribute("count", "42");
  expect(el.count).to.equal(42);

  // Test boolean property
  el.setAttribute("enabled", "");
  expect(el.enabled).to.equal(true);

  el.removeAttribute("enabled");
  expect(el.enabled).to.equal(false);

  el.remove();
});

it("setters should be called when attributes change", async () => {
  let callCount = 0;

  @element({
    tagName: "attr-test-9",
  })
  class MyElement extends HTMLElement {
    @attr()
    @observe()
    accessor value = "foo";

    @effect()
    onValueChange() {
      callCount++;
    }
  }

  const el = new MyElement();
  document.body.append(el);

  el.setAttribute("value", "bar");

  // needs to wait for the mutation observer to run
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(callCount, 1);

  el.remove();
});

it("should support explicit type option in AttrOpts", async () => {
  @element({
    tagName: "attr-test-explicit-type",
  })
  class MyElement extends HTMLElement {
    @attr({ type: Number })
    accessor count: number | undefined = undefined;

    @attr({ type: Boolean })
    accessor enabled: boolean | undefined = undefined;
  }

  const el = new MyElement();
  document.body.append(el);

  el.setAttribute("count", "100");
  expect(el.count).to.equal(100);

  el.setAttribute("enabled", "true");
  expect(el.enabled).to.equal(true);

  el.setAttribute("enabled", "false");
  expect(el.enabled).to.equal(false);

  el.remove();
});

it("should respect explicit type option during element initialization", async () => {
  @element({
    tagName: "attr-test-explicit-init",
  })
  class MyElement extends HTMLElement {
    @attr({ type: Number })
    accessor count: number | undefined = undefined;

    @attr({ type: Boolean })
    accessor enabled: boolean | undefined = undefined;
  }

  const container = document.createElement("div");
  container.innerHTML = /*html*/ `
    <attr-test-explicit-init count="42" enabled></attr-test-explicit-init>
  `;

  document.body.append(container);

  const el = document.querySelector<MyElement>("attr-test-explicit-init");
  assert.isNotNull(el);

  expect(el.count).to.equal(42);
  expect(el.enabled).to.equal(true);

  container.remove();
});

it("should remove attribute when accessor is set to null or undefined", async () => {
  @element({
    tagName: "attr-test-remove-null-undefined",
  })
  class MyElement extends HTMLElement {
    @attr()
    accessor titleProp: string | null | undefined = "initial";

    @attr()
    accessor count: number | null | undefined = 10;
  }

  const el = new MyElement();
  document.body.append(el);

  expect(el.getAttribute("titleprop")).to.equal("initial");
  expect(el.getAttribute("count")).to.equal("10");

  el.titleProp = null;
  expect(el.hasAttribute("titleprop")).to.be.false;

  el.titleProp = "updated";
  expect(el.getAttribute("titleprop")).to.equal("updated");

  el.titleProp = undefined;
  expect(el.hasAttribute("titleprop")).to.be.false;

  el.count = null;
  expect(el.hasAttribute("count")).to.be.false;

  el.remove();
});
