// The only way the app creates elements. Text always goes in as text, never as markup.
const SVG = 'http://www.w3.org/2000/svg';

export const $ = (id) => document.getElementById(id);

function build(node, attributes, children) {
  for (const [name, value] of Object.entries(attributes)) {
    if (/^on/i.test(name)) throw new TypeError(`use addEventListener, not ${name}`);
    if (value === false || value == null) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

export const h = (tag, attributes = {}, ...children) => (
  build(document.createElement(tag), attributes, children));
export const s = (tag, attributes = {}, ...children) => (
  build(document.createElementNS(SVG, tag), attributes, children));

/** Write text only when it changed, so screen readers and layout are left alone. */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}
