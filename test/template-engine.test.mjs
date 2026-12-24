import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression } from '../app/src/expression.js';
import {
  parseCollage,
  parseBoothlab,
  parseTemplate,
  validateTemplate,
  toCollageJson,
  toBoothlabJson,
  BOOTHLAB_FORMAT
} from '../app/src/template-engine.js';

test('expressions resolve against canvas dimensions', () => {
  assert.equal(evaluateExpression('x * 0.5', { x: 600, y: 1800 }), 300);
  assert.equal(Math.round(evaluateExpression('y * 0.07', { x: 600, y: 1800 })), 126);
  assert.ok(Math.abs(evaluateExpression('1.5 * y * 0.40812', { x: 600, y: 1800 }) - 1800 * 1.5 * 0.40812) < 1e-9);
  assert.equal(evaluateExpression('0', { x: 600, y: 1800 }), 0);
  assert.equal(evaluateExpression(200, { x: 600, y: 1800 }), 200);
  assert.equal(evaluateExpression('(x - 20) / 2', { x: 600, y: 1800 }), 290);
  assert.equal(evaluateExpression('-5', { x: 600, y: 1800 }), -5);
});

test('expressions reject anything that is not arithmetic', () => {
  assert.throws(() => evaluateExpression('process.exit(1)', { x: 1, y: 1 }));
  assert.throws(() => evaluateExpression('x ** 2', { x: 1, y: 1 }));
  assert.throws(() => evaluateExpression('', { x: 1, y: 1 }));
  assert.throws(() => evaluateExpression('1/0', { x: 1, y: 1 }));
});

test('reads a Photobooth Project collage file', () => {
  const template = parseCollage({
    name: '1x3-01 for landscape images',
    author: 'Andreas Skomski',
    aspect_ratio: '1:3',
    width: '600',
    height: '1800',
    layout: [
      ['x*0.02', 'y*0.07', 'x*0.96', 'y*0.21333', '0'],
      ['x*0.02', 'y*0.29', 'x*0.96', 'y*0.21333', '0'],
      ['x*0.02', 'y*0.51', 'x*0.96', 'y*0.21333', '0']
    ]
  }, { fileName: '1x3-01.json' });

  assert.equal(template.width, 600);
  assert.equal(template.height, 1800);
  assert.equal(template.slots.length, 3);
  assert.equal(template.slots[0].width, 576);
  assert.equal(template.slots[0].height, 383.994);
  assert.equal(template.slots[0].id, 'slot-1');
  assert.equal(validateTemplate(template).ok, true);
});

test('reads a collage file with no width or height from its aspect ratio', () => {
  const template = parseCollage({ aspect_ratio: '2:3', layout: [['0', '0', 'x', 'y', '0']] });
  assert.equal(template.height, 1800);
  assert.equal(template.width, 1200);
});

test('reads the extended collage object with frame and background', () => {
  const template = parseCollage({
    width: '1800',
    height: '1200',
    apply_frame: 'once',
    frame: '/resources/img/frames/frame_stone.png',
    background_color: '#101010',
    layout: [['0', '0', '900', '1200', '0', true]]
  });
  assert.equal(template.background.color, '#101010');
  assert.equal(template.overlay.image, '/resources/img/frames/frame_stone.png');
  assert.equal(template.overlay.mode, 'once');
  assert.equal(template.slots[0].applyFrame, true);
});

test('reads a BoothLab template file', () => {
  const template = parseBoothlab({
    format: BOOTHLAB_FORMAT,
    name: 'Strip',
    width: 600,
    height: 1800,
    dpi: 300,
    background: { color: '#F5F1EA' },
    overlay: { image: 'app/assets/overlay-demo.png', mode: 'once' },
    slots: [{ x: 10, y: 10, width: 580, height: 500 }]
  });
  assert.equal(template.source, 'boothlab');
  assert.equal(template.slots[0].rotation, 0);
  assert.equal(template.slots[0].applyFrame, false);
});

test('rejects a template with no slots or no size', () => {
  assert.throws(() => parseCollage({ width: 600, height: 600, layout: [] }));
  assert.throws(() => parseBoothlab({ width: 0, height: 100, slots: [{ x: 0, y: 0, width: 1, height: 1 }] }));
  assert.throws(() => parseBoothlab({ width: 100, height: 100, slots: [] }));
});

test('validation reports slots that fall outside the canvas', () => {
  const template = parseBoothlab({
    width: 600,
    height: 600,
    slots: [{ x: 500, y: 10, width: 200, height: 100 }]
  });
  const check = validateTemplate(template);
  assert.equal(check.ok, false);
  assert.match(check.errors[0], /right edge/);
});

test('round-trips a template back to collage JSON', () => {
  const original = parseCollage({
    width: '600',
    height: '1800',
    background_color: '#FFFFFF',
    layout: [['x*0.02', 'y*0.07', 'x*0.96', 'y*0.2', '0']]
  });
  const json = toCollageJson(original);
  assert.deepEqual(json.layout, [['12', '126', '576', '360', '0', false]]);
  const reparsed = parseCollage(json);
  assert.equal(reparsed.slots[0].width, 576);
  assert.equal(reparsed.slots[0].y, 126);
});

test('writes a BoothLab file with the photo names beside each slot', () => {
  const template = parseBoothlab({
    width: 600,
    height: 600,
    slots: [{ x: 0, y: 0, width: 300, height: 300 }, { x: 300, y: 0, width: 300, height: 300 }]
  });
  const json = toBoothlabJson(template, { 'slot-2': { name: 'frame-02.jpg' } });
  assert.equal(json.format, BOOTHLAB_FORMAT);
  assert.equal(json.slots[0].photo, null);
  assert.equal(json.slots[1].photo, 'frame-02.jpg');
});

test('parseTemplate picks the reader from the file shape', () => {
  assert.equal(parseTemplate({ layout: [['0', '0', '10', '10', '0']], width: 10, height: 10 }).source, 'photoboothproject-collage');
  assert.equal(parseTemplate({ slots: [{ x: 0, y: 0, width: 10, height: 10 }], width: 10, height: 10 }).source, 'boothlab');
});
