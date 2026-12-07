/**
 * Reproduce DayPact's passive SVG copy of Yuujiso/aitumap (MIT).
 * Run from the repository root: node src/web/study/campus/generate-assets.mjs
 * Upstream JSX is parsed as data, never evaluated. Only a narrow passive-SVG
 * allowlist and known boolean component branches can reach generated assets.
 */
import { parseSync } from 'rolldown/utils';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const revision = '028869ba9f6b03627d7bef64511491101adf2ace';
const sources = {
  'src/shared/ui/ios/C1_ALL_1.jsx': '7e29801a052572bbba13c0a1a2a70016350d75a8',
  'src/shared/ui/ios/C1_ALL_2.jsx': 'ad9518cede6b6941b58b8d45d2d47291b9b8fdfd',
  'src/shared/ui/ios/C1_ALL_3.jsx': '575fa6af0cff376f8a211366fc10d4e90980a9de',
  'src/shared/ui/general/map/Wallpaper.jsx': 'dde68db71fa2545b222b2ab1ae6533fa9d33f79e',
  'src/shared/ui/general/map/IconsCommon.jsx': '70d6124abb87826ad56b012939d2f2220ce2d2d1',
  'src/shared/ui/general/map/Stairs.jsx': '7ff4329fd402e9f18d1bd04c2991721a9b6595c4',
  'src/shared/ui/general/map/IconsEscapesFirstSecond.jsx':
    'aea6f09c0669869877369cc866db7ce41fb408c4',
  'src/shared/ui/general/map/IconsEscapesSecondThird.jsx':
    '942208c8d70c500037671c0571d6c79e59045b63',
};
const components = new Map();
for (const [path, expected] of Object.entries(sources)) {
  const response = await fetch(
    `https://raw.githubusercontent.com/Yuujiso/aitumap/${revision}/${path}`,
  );
  if (!response.ok) throw new Error(`Cannot read pinned source: ${path} (${response.status})`);
  const source = await response.text();
  const bytes = Buffer.from(source);
  const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  if (blob !== expected) throw new Error(`Source integrity failed: ${path}`);
  const parsed = parseSync(path, source);
  if (parsed.errors.length) throw new Error(`Source parse failed: ${path}`);
  for (const statement of parsed.program.body) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const declaration of statement.declarations) {
      if (
        declaration.id.type !== 'Identifier' ||
        declaration.init?.type !== 'ArrowFunctionExpression'
      )
        continue;
      const body = declaration.init.body;
      if (body.type !== 'BlockStatement') throw new Error('Unexpected component body');
      const returned = body.body.find(
        (statement) => statement.type === 'ReturnStatement',
      )?.argument;
      if (!returned) throw new Error('Missing JSX return');
      components.set(declaration.id.name, returned);
    }
  }
}
components.set('IconsEscapesSecondThird', components.get('IconsUpperFloors'));
const tags = new Set([
  'g',
  'path',
  'polygon',
  'polyline',
  'line',
  'rect',
  'text',
  'circle',
  'ellipse',
]);
const attributes = new Set([
  'id',
  'className',
  'data-name',
  'd',
  'points',
  'transform',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'fill',
  'stroke',
]);
const roomPattern = /^C1\.[123]\.[123]\d{2}[PKL]?$/;
const escape = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const index = [];
let floor;
function boolean(node, props) {
  if (node.type === 'Identifier' && ['isFirst', 'isThird'].includes(node.name))
    return props[node.name] === true;
  if (node.type === 'UnaryExpression' && node.operator === '!')
    return !boolean(node.argument, props);
  throw new Error(`Unsupported boolean: ${node.type}`);
}
function render(node, props = {}) {
  if (node.type === 'ParenthesizedExpression') return render(node.expression, props);
  if (node.type === 'JSXExpressionContainer') return render(node.expression, props);
  if (node.type === 'JSXEmptyExpression') return '';
  if (node.type === 'ConditionalExpression')
    return render(boolean(node.test, props) ? node.consequent : node.alternate, props);
  if (node.type === 'LogicalExpression' && node.operator === '&&')
    return boolean(node.left, props) ? render(node.right, props) : '';
  if (node.type === 'JSXText') return escape(node.value.replace(/\s+/g, ' ').trim());
  if (node.type === 'JSXFragment')
    return node.children.map((child) => render(child, props)).join('');
  if (node.type !== 'JSXElement') throw new Error(`Unsupported syntax: ${node.type}`);
  const element = node.openingElement;
  const tag = element.name.name;
  const children = node.children.map((child) => render(child, props)).join('');
  if (tag === 'MapLayout')
    return `${render(components.get('Wallpaper'))}${children}${render(components.get('IconsCommon'))}`;
  if (components.has(tag)) {
    const componentProps = {};
    for (const attr of element.attributes) {
      if (
        attr.type !== 'JSXAttribute' ||
        attr.value ||
        !['isFirst', 'isThird'].includes(attr.name.name)
      )
        throw new Error('Unsupported component props');
      componentProps[attr.name.name] = true;
    }
    return render(components.get(tag), componentProps);
  }
  if (!tags.has(tag)) throw new Error(`Disallowed SVG element: ${tag}`);
  const output = [];
  for (const attr of element.attributes) {
    if (
      attr.type !== 'JSXAttribute' ||
      !attributes.has(attr.name.name) ||
      attr.value?.type !== 'Literal' ||
      typeof attr.value.value !== 'string'
    )
      throw new Error(`Disallowed SVG attribute: ${JSON.stringify(attr)}`);
    let name = attr.name.name;
    const value = attr.value.value;
    if (/url\s*\(|javascript:|data:|https?:/i.test(value))
      throw new Error('Active/external SVG attribute');
    if (name === 'data-name') continue;
    if (name === 'id') {
      if (!roomPattern.test(value)) continue;
      if (tag !== 'g' || Number(value.split('.')[2][0]) !== floor)
        throw new Error(`Unexpected room: ${value}`);
      index.push({ id: value, block: value.slice(0, 4), floor });
      output.push(`data-room-id="${value}"`);
    }
    if (name === 'className') name = 'class';
    output.push(`${name}="${escape(value)}"`);
  }
  return `<${tag}${output.length ? ' ' + output.join(' ') : ''}>${children}</${tag}>`;
}
const directory = new URL('./', import.meta.url);
await mkdir(directory, { recursive: true });
for (const [level, component] of [
  [1, 'FirstFloorAll'],
  [2, 'SecondFloorAll'],
  [3, 'ThirdFloorAll'],
]) {
  floor = level;
  const body = render(components.get(component));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 924.69 396.16">${body}</svg>\n`;
  await writeFile(new URL(`floor-${floor}.svg`, directory), svg);
}
if (new Set(index.map(({ id }) => id)).size !== index.length)
  throw new Error('Duplicate room identifier');
await writeFile(new URL('rooms.json', directory), JSON.stringify(index, null, 2) + '\n');
console.log(
  `Generated ${index.length} rooms and 3 passive SVG floor plans in ${fileURLToPath(directory)}`,
);
