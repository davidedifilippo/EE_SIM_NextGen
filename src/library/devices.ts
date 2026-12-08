import { METER_MODES } from '../realtime/meterModes';
import { MAX_BLOCK_PINS, MIN_BLOCK_PINS } from './blockPins';
import { ComponentDef, Prim, Rotation, Circuit, Element, Pt, SensorSpec, MotorPlate, RelaySpec, TimerSpec } from '../model/types';
import { emptyTable, GateKind, MAX_TABLE_INPUTS, MAX_TABLE_OUTPUTS } from '../realtime/logic';
import { closedWay, SwitchKind } from '../realtime/switches';
import { SEGMENT_COLORS, SEGMENT_LINES } from '../realtime/display7';
import { SourceShape, sourceShape } from '../netlist/source';
import { CUSTOM_SKETCH, SKETCHES } from '../samples/arduino/sketches';
import { UNO_PINS } from '../realtime/unoPins';
import { NE555, TLC555 } from '../realtime/timerSpecs';
import { CTR_CLASSES } from '../realtime/opto';
import { CONTROL_OPTIONS, CURRENT_OPTIONS, TYPE_OPTIONS } from '../realtime/ssr';
import { COIL_OPTIONS, StepVersion, VERSION_OPTIONS } from '../realtime/stepRelay';
import { FUSE_RATING_OPTIONS, FUSE_TYPE_OPTIONS } from '../realtime/fuse';
import { CAPACITY_OPTIONS, CELL_OPTIONS, DOD_OPTIONS, LFP_CAPACITY_OPTIONS, LFP_VOLTAGE_OPTIONS, PACE_OPTIONS } from '../realtime/lithium';


/** One part for each number of pins, as terminals belong to the kind of part: half on the left, the rest on the right. */
function blockDevice(count: number): ComponentDef {
  const left = Math.ceil(count / 2);
  const rows = (side: number, index: number) => (index - (side - 1) / 2) * 20;
  const terminals = Array.from({ length: count }, (_, k) => (k < left ? { id: `p${k + 1}`, x: -50, y: rows(left, k) } : { id: `p${k + 1}`, x: 50, y: rows(count - left, k - left) }));
  const halfHeight = (left * 20) / 2 + 6;
  return {
    id: blockId(count),
    name: 'Sottocircuito',
    category: 'Altri',
    tagPrefix: 'X',
    terminals,
    symbol: [
      ...terminals.map((t): Prim => ({ t: 'line', x1: t.x, y1: t.y, x2: Math.sign(t.x) * 34, y2: t.y })),
      { t: 'rect', x: -34, y: -halfHeight, w: 68, h: 2 * halfHeight, fill: 'var(--sch-part-soft)' },
    ],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: '', modelType: 'SUBCKT' }],
    spice: { kind: 'block', pins: terminals.map((t) => t.id), modelProp: 'model' },
    isHidden: count !== DEFAULT_BLOCK_PINS,
  };
}

/** Typical values from the datasheets of the fixed series, for a TO-220 without a heatsink; they differ by maker. */
const FIXED_REGULATOR = { iq: 5e-3, imax: '2.2', dropout: '2', rth: '65' };
const ADJUSTABLE_REGULATOR = { iq: 50e-6, imax: '2.2', dropout: '2', rth: '50' };

function regulatorDevice(name: string, vNominal: number, polarity: 1 | -1, isAdjustable = false): ComponentDef {
  const { iq, imax, dropout, rth } = isAdjustable ? ADJUSTABLE_REGULATOR : FIXED_REGULATOR;
  return {
    id: `reg${name.toLowerCase()}`,
    name,
    category: 'Regolatori',
    tagPrefix: 'U',
    terminals: [
      { id: 'in', x: -40, y: 0 },
      { id: 'out', x: 40, y: 0 },
      { id: 'ref', x: 0, y: 40 },
    ],
    symbol: [...leads(32), { t: 'line', x1: 0, y1: 20, x2: 0, y2: 40 }, { t: 'rect', x: -32, y: -20, w: 64, h: 40, fill: 'var(--sch-part-soft)' }],
    props: [
      { key: 'model', label: 'Modello', type: 'model', default: '', modelType: 'REGULATOR' },
      { key: 'imax', label: 'Corrente massima (A)', type: 'text', default: imax },
      { key: 'dropout', label: 'Caduta minima (V)', type: 'text', default: dropout },
      { key: 'rth', label: 'Resistenza termica (°C/W)', type: 'text', default: rth },
      { key: 'ta', label: 'Temperatura ambiente (°C)', type: 'text', default: '25' },
    ],
    spice: { kind: 'regulator', input: 'in', output: 'out', ref: 'ref', vNominal, polarity, iq },
  };
}

/** The part for a model with so many pins. */
export const blockId = (count: number) => `block${count}`;
const DEFAULT_BLOCK_PINS = 3;

const twoPin = (a: string, b: string) => [
  { id: a, x: -40, y: 0 },
  { id: b, x: 40, y: 0 },
];

const leads = (inner: number): Prim[] => [
  { t: 'line', x1: -40, y1: 0, x2: -inner, y2: 0 },
  { t: 'line', x1: inner, y1: 0, x2: 40, y2: 0 },
];

const SOURCE_BODY: Prim[] = [
  ...leads(18),
  { t: 'circle', cx: 0, cy: 0, r: 18, fill: 'var(--sch-part)' },
  { t: 'line', x1: -14, y1: 0, x2: -8, y2: 0 },
  { t: 'line', x1: -11, y1: -3, x2: -11, y2: 3 },
  { t: 'line', x1: 8, y1: 0, x2: 14, y2: 0 },
];

/** What is drawn inside the generator, and on the buttons that choose the signal. */
export const SOURCE_GLYPHS: Record<SourceShape, string> = {
  sin: 'M -6 0 Q -3 -9 0 0 T 6 0',
  square: 'M -6 4 L -6 -4 L 0 -4 L 0 4 L 6 4',
  dc: 'M -6 -2 L 6 -2 M -6 2 L 6 2',
  custom: 'M -6 3 L -3 -5 L -1 1 L 2 -3 L 6 4',
};

/** The instrument, with the pointer of its dial on a mode. */
function meterSymbol(mode: unknown): Prim[] {
  const { x, y } = (METER_MODES.find((m) => m.value === mode) ?? METER_MODES[0]).dial;
  const length = Math.hypot(x, y);
  const [ux, uy] = [x / length, y / length];
  const at = (along: number, across: number) => `${ux * along - uy * across} ${uy * along + ux * across}`;
  const ticks = METER_MODES.map(({ dial }): Prim => {
    const size = Math.hypot(dial.x, dial.y);
    return { t: 'line', x1: (dial.x / size) * 18, y1: (dial.y / size) * 18, x2: (dial.x / size) * 22, y2: (dial.y / size) * 22, w: 1.2 };
  });
  const socket = (cx: number, ring: string, center: string): Prim[] => [
    { t: 'line', x1: cx, y1: 60, x2: cx, y2: 80 },
    { t: 'circle', cx, cy: 50, r: 9, fill: ring },
    { t: 'circle', cx, cy: 50, r: 4, fill: center },
  ];
  return [
    { t: 'path', d: 'M -42 -80 H 42 A 8 8 0 0 1 50 -72 V 58 A 8 8 0 0 1 42 66 H -42 A 8 8 0 0 1 -50 58 V -72 A 8 8 0 0 1 -42 -80 Z', fill: 'var(--sch-part)' },
    { t: 'rect', x: -41, y: -71, w: 82, h: 32, fill: '#e2e8e0' },
    ...ticks,
    { t: 'circle', cx: 0, cy: 0, r: 16, fill: 'var(--sch-part)' },
    { t: 'path', d: `M ${at(14, 0)} L ${at(7, 4)} L ${at(7, -4)} Z`, fill: 'var(--sch-ink)' },
    ...socket(-20, '#dc2626', '#7f1d1d'),
    ...socket(20, '#475569', '#1e293b'),
  ];
}

/** A source that only gives a fixed voltage. To the engines it is a generator like the others. */
function dcSource(id: string, name: string, voltage: string, resistance: string, symbol: Prim[], searchTerms: string): ComponentDef {
  return {
    id,
    category: 'Sorgenti',
    name,
    tagPrefix: 'V',
    searchTerms,
    terminals: twoPin('pos', 'neg'),
    symbol,
    props: [
      { key: 'shape', label: 'Tipo di segnale', type: 'text', default: 'dc' },
      { key: 'amplitude', label: 'Tensione', type: 'text', default: voltage },
      { key: 'rint', label: 'Resistenza interna', type: 'text', default: resistance },
    ],
    spice: { kind: 'vsource', pos: 'pos', neg: 'neg' },
  };
}

const BJT_TERMINALS = [
  { id: 'collector', x: 20, y: -40 },
  { id: 'base', x: -40, y: 0 },
  { id: 'emitter', x: 20, y: 40 },
];

const BJT_BODY: Prim[] = [
  { t: 'line', x1: -40, y1: 0, x2: -6, y2: 0 },
  { t: 'line', x1: -6, y1: -14, x2: -6, y2: 14, w: 3 },
  { t: 'line', x1: -6, y1: -6, x2: 20, y2: -20 },
  { t: 'line', x1: 20, y1: -20, x2: 20, y2: -40 },
  { t: 'line', x1: -6, y1: 6, x2: 20, y2: 20 },
  { t: 'line', x1: 20, y1: 20, x2: 20, y2: 40 },
];

const MOS_TERMINALS = [
  { id: 'drain', x: 20, y: -40 },
  { id: 'gate', x: -40, y: 0 },
  { id: 'source', x: 20, y: 40 },
];

const MOS_BODY: Prim[] = [
  { t: 'line', x1: -40, y1: 0, x2: -12, y2: 0 },
  { t: 'line', x1: -12, y1: -14, x2: -12, y2: 14, w: 2 },
  { t: 'line', x1: -6, y1: -16, x2: -6, y2: -6, w: 3 },
  { t: 'line', x1: -6, y1: -4, x2: -6, y2: 4, w: 3 },
  { t: 'line', x1: -6, y1: 6, x2: -6, y2: 16, w: 3 },
  { t: 'line', x1: -6, y1: -12, x2: 20, y2: -12 },
  { t: 'line', x1: 20, y1: -12, x2: 20, y2: -40 },
  { t: 'line', x1: -6, y1: 12, x2: 20, y2: 12 },
  { t: 'line', x1: 20, y1: 12, x2: 20, y2: 40 },
  { t: 'line', x1: -6, y1: 0, x2: 20, y2: 0 },
];

export const DEVICES: ComponentDef[] = [
  {
    id: 'resistor',
    category: 'Passivi',
    name: 'Resistore',
    tagPrefix: 'R',
    terminals: twoPin('a', 'b'),
    symbol: [...leads(20), { t: 'rect', x: -20, y: -8, w: 40, h: 16, fill: 'var(--sch-part)' }],
    props: [{ key: 'value', label: 'Resistenza', type: 'text', default: '1k' }],
    spice: { kind: 'passive', prefix: 'R', a: 'a', b: 'b', valueProp: 'value' },
  },
  {
    // A household or bench load given by its plate, as an oven of 500 W at 230 V: a resistance of V²/P
    id: 'load',
    category: 'Passivi',
    name: 'Utilizzatore generico',
    tagPrefix: 'RL',
    searchTerms: 'utilizzatore carico elettrodomestico fornetto forno stufa scaldabagno frigo potenza tensione nominale',
    terminals: twoPin('a', 'b'),
    symbol: [...leads(20), { t: 'rect', x: -20, y: -8, w: 40, h: 16, fill: 'var(--sch-part)' }],
    props: [
      { key: 'power', label: 'Potenza nominale (W)', type: 'text', default: '500' },
      { key: 'volts', label: 'Tensione nominale (V)', type: 'text', default: '230' },
    ],
    spice: { kind: 'passive', prefix: 'R', a: 'a', b: 'b', valueProp: 'power', rated: { powerProp: 'power', voltsProp: 'volts' } },
  },
  {
    id: 'capacitor',
    category: 'Passivi',
    name: 'Condensatore',
    tagPrefix: 'C',
    terminals: twoPin('a', 'b'),
    symbol: [
      ...leads(5),
      { t: 'line', x1: -5, y1: -14, x2: -5, y2: 14, w: 2 },
      { t: 'line', x1: 5, y1: -14, x2: 5, y2: 14, w: 2 },
    ],
    props: [{ key: 'value', label: 'Capacità', type: 'text', default: '100u' }],
    spice: { kind: 'passive', prefix: 'C', a: 'a', b: 'b', valueProp: 'value' },
  },
  {
    id: 'inductor',
    category: 'Passivi',
    name: 'Induttore',
    tagPrefix: 'L',
    terminals: twoPin('a', 'b'),
    symbol: [...leads(24), { t: 'path', d: 'M -24 0 A 6 6 0 0 1 -12 0 A 6 6 0 0 1 0 0 A 6 6 0 0 1 12 0 A 6 6 0 0 1 24 0' }],
    props: [{ key: 'value', label: 'Induttanza', type: 'text', default: '10m' }],
    spice: { kind: 'passive', prefix: 'L', a: 'a', b: 'b', valueProp: 'value' },
  },
  // Both start ideal, with no internal resistance, as a source is first met in a lesson; a real battery gets
  // its own in the properties
  dcSource('dcsupply', 'Alimentazione continua', '12', '0', SOURCE_BODY, 'dc alimentatore'),
  dcSource(
    'battery',
    'Batteria',
    '9',
    '0',
    [
      ...leads(9),
      // Two cells: the long plate is the positive one
      { t: 'line', x1: -9, y1: -14, x2: -9, y2: 14 },
      { t: 'line', x1: -3, y1: -7, x2: -3, y2: 7, w: 3 },
      { t: 'line', x1: 3, y1: -14, x2: 3, y2: 14 },
      { t: 'line', x1: 9, y1: -7, x2: 9, y2: 7, w: 3 },
      { t: 'line', x1: -20, y1: -9, x2: -14, y2: -9, w: 1.2 },
      { t: 'line', x1: -17, y1: -12, x2: -17, y2: -6, w: 1.2 },
      { t: 'line', x1: 14, y1: -9, x2: 20, y2: -9, w: 1.2 },
    ],
    'dc pila',
  ),
  {
    // A pack of lithium cells in series that runs down as it is used: its charge may run faster than the circuit
    id: 'lithium',
    category: 'Sorgenti',
    name: 'Batteria al litio',
    tagPrefix: 'B',
    searchTerms: 'batteria litio lipo li-ion pacco celle 1s 2s 3s 4s 5s scarica capacità ah',
    terminals: twoPin('pos', 'neg'),
    symbol: [
      ...leads(9),
      { t: 'line', x1: -9, y1: -14, x2: -9, y2: 14 },
      { t: 'line', x1: -3, y1: -7, x2: -3, y2: 7, w: 3 },
      { t: 'line', x1: 3, y1: -14, x2: 3, y2: 14 },
      { t: 'line', x1: 9, y1: -7, x2: 9, y2: 7, w: 3 },
      { t: 'line', x1: -20, y1: -9, x2: -14, y2: -9, w: 1.2 },
      { t: 'line', x1: -17, y1: -12, x2: -17, y2: -6, w: 1.2 },
      { t: 'line', x1: 14, y1: -9, x2: 20, y2: -9, w: 1.2 },
    ],
    props: [
      { key: 'cells', label: 'Celle in serie', type: 'choice', default: '3', options: CELL_OPTIONS },
      { key: 'capacity', label: 'Capacità', type: 'choice', default: '2', options: CAPACITY_OPTIONS },
      { key: 'pace', label: 'Velocità della scarica', type: 'choice', default: '3600', options: PACE_OPTIONS },
      { key: 'recharge', label: 'Ricaricata', type: 'text', default: '0', isHidden: true },
    ],
    spice: { kind: 'lithium', pos: 'pos', neg: 'neg', cellsProp: 'cells', capacityProp: 'capacity', paceProp: 'pace', rechargeProp: 'recharge' },
  },
  {
    // A LiFePO₄ pack of 12.8, 25.6 or 51.2 V, with its BMS: the same model as the lithium one, with its own chemistry
    id: 'lifepo4',
    category: 'Sorgenti',
    name: 'Batteria LiFePO₄',
    tagPrefix: 'B',
    searchTerms: 'batteria lifepo4 lfp litio ferro fosfato 12v 24v 48v 12,8 25,6 51,2 bms accumulo fotovoltaico camper ah kwh',
    terminals: twoPin('pos', 'neg'),
    symbol: [
      ...leads(9),
      { t: 'line', x1: -9, y1: -14, x2: -9, y2: 14 },
      { t: 'line', x1: -3, y1: -7, x2: -3, y2: 7, w: 3 },
      { t: 'line', x1: 3, y1: -14, x2: 3, y2: 14 },
      { t: 'line', x1: 9, y1: -7, x2: 9, y2: 7, w: 3 },
      { t: 'line', x1: -20, y1: -9, x2: -14, y2: -9, w: 1.2 },
      { t: 'line', x1: -17, y1: -12, x2: -17, y2: -6, w: 1.2 },
      { t: 'line', x1: 14, y1: -9, x2: 20, y2: -9, w: 1.2 },
    ],
    props: [
      { key: 'voltage', label: 'Tensione nominale', type: 'choice', default: '12.8', options: LFP_VOLTAGE_OPTIONS },
      { key: 'capacity', label: 'Capacità', type: 'choice', default: '100', options: LFP_CAPACITY_OPTIONS['12.8'], optionsBy: { prop: 'voltage', options: LFP_CAPACITY_OPTIONS, fallback: '100' } },
      { key: 'dod', label: 'Profondità di scarica utilizzabile', type: 'choice', default: '90', options: DOD_OPTIONS },
      { key: 'pace', label: 'Velocità della scarica', type: 'choice', default: '3600', options: PACE_OPTIONS },
      { key: 'recharge', label: 'Ricaricata', type: 'text', default: '0', isHidden: true },
      { key: 'reset', label: 'BMS ripristinato', type: 'text', default: '0', isHidden: true },
    ],
    spice: { kind: 'lithium', chemistry: 'lifepo4', pos: 'pos', neg: 'neg', cellsProp: 'voltage', capacityProp: 'capacity', paceProp: 'pace', rechargeProp: 'recharge', dodProp: 'dod', resetProp: 'reset' },
  },
  {
    id: 'vsource',
    category: 'Sorgenti',
    name: 'Generatore',
    tagPrefix: 'V',
    terminals: twoPin('pos', 'neg'),
    symbol: [...SOURCE_BODY, { t: 'path', d: SOURCE_GLYPHS.sin }],
    props: [
      { key: 'shape', label: 'Tipo di segnale', type: 'text', default: 'sin' },
      { key: 'amplitude', label: 'Valore massimo', type: 'text', default: '10' },
      { key: 'offset', label: 'Offset', type: 'text', default: '0' },
      { key: 'frequency', label: 'Frequenza', type: 'text', default: '50' },
      { key: 'phase', label: 'Fase iniziale', type: 'text', default: '0' },
      { key: 'duty', label: 'Duty cycle', type: 'text', default: '50' },
      { key: 'spec', label: 'Stringa ngspice', type: 'text', default: '' },
      { key: 'rint', label: 'Resistenza interna', type: 'text', default: '0' },
    ],
    spice: { kind: 'vsource', pos: 'pos', neg: 'neg' },
  },
  {
    id: 'diode',
    category: 'Semiconduttori',
    name: 'Diodo',
    tagPrefix: 'D',
    terminals: twoPin('anode', 'cathode'),
    symbol: [
      ...leads(10),
      { t: 'path', d: 'M -10 -12 L 10 0 L -10 12 Z', fill: 'var(--sch-ink)' },
      { t: 'line', x1: 10, y1: -12, x2: 10, y2: 12, w: 2 },
    ],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: 'D1N4148', modelType: 'D' }],
    spice: { kind: 'diode', anode: 'anode', cathode: 'cathode', modelProp: 'model' },
  },
  {
    id: 'led',
    category: 'Semiconduttori',
    name: 'LED',
    tagPrefix: 'D',
    searchTerms: 'led luce diodo luminoso',
    terminals: twoPin('anode', 'cathode'),
    symbol: [
      ...leads(10),
      { t: 'path', d: 'M -10 -12 L 10 0 L -10 12 Z', fill: 'var(--sch-part)' },
      { t: 'line', x1: 10, y1: -12, x2: 10, y2: 12, w: 2 },
      { t: 'path', d: 'M 0 -15 L 7 -24 M 3 -24 L 7 -24 L 7 -20', w: 1.2 },
      { t: 'path', d: 'M 7 -13 L 14 -22 M 10 -22 L 14 -22 L 14 -18', w: 1.2 },
    ],
    props: [
      {
        key: 'model',
        label: 'Colore',
        type: 'choice',
        default: 'LED_ROSSO',
        options: [
          { value: 'LED_ROSSO', label: 'Rosso' },
          { value: 'LED_GIALLO', label: 'Giallo' },
          { value: 'LED_VERDE', label: 'Verde' },
          { value: 'LED_BLU', label: 'Blu' },
          { value: 'LED_BIANCO', label: 'Bianco' },
        ],
      },
      // What 100% of its light means beside it: 20 mA for the common 5 mm ones
      { key: 'rated', label: 'Corrente nominale (mA)', type: 'text', default: '20' },
    ],
    spice: { kind: 'diode', anode: 'anode', cathode: 'cathode', modelProp: 'model' },
  },
  {
    id: 'zener',
    category: 'Semiconduttori',
    name: 'Zener',
    tagPrefix: 'D',
    terminals: twoPin('anode', 'cathode'),
    symbol: [
      ...leads(10),
      { t: 'path', d: 'M -10 -12 L 10 0 L -10 12 Z', fill: 'var(--sch-ink)' },
      { t: 'path', d: 'M 15 -15 L 10 -12 L 10 12 L 5 15', w: 2 },
    ],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: 'DZ5V1', modelType: 'D' }],
    spice: { kind: 'diode', anode: 'anode', cathode: 'cathode', modelProp: 'model' },
  },
  {
    id: 'npn',
    category: 'Semiconduttori',
    name: 'NPN',
    tagPrefix: 'Q',
    terminals: BJT_TERMINALS,
    symbol: [...BJT_BODY, { t: 'path', d: 'M 20 20 L 13 9 L 7 18 Z', fill: 'var(--sch-ink)' }],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: '2N3904', modelType: 'NPN' }],
    spice: { kind: 'bjt', collector: 'collector', base: 'base', emitter: 'emitter', modelProp: 'model', modelType: 'NPN' },
  },
  {
    id: 'tip120',
    category: 'Semiconduttori',
    name: 'Darlington TIP120',
    tagPrefix: 'Q',
    searchTerms: 'darlington tip120 tip 120 npn transistor potenza bjt',
    // C, B and E where an NPN has them: the pins of the inner schematic
    terminals: [
      { id: 'C', x: 20, y: -40 },
      { id: 'B', x: -40, y: 0 },
      { id: 'E', x: 20, y: 40 },
    ],
    // Two transistors: the first drives the base of the second, the collectors together
    symbol: [
      { t: 'circle', cx: 2, cy: 2, r: 30 },
      { t: 'line', x1: -40, y1: 0, x2: -22, y2: 0 },
      { t: 'line', x1: -22, y1: -11, x2: -22, y2: 11, w: 3 },
      { t: 'line', x1: -22, y1: -5, x2: -8, y2: -16 },
      { t: 'line', x1: -8, y1: -16, x2: 20, y2: -16 },
      { t: 'line', x1: -22, y1: 5, x2: -8, y2: 16 },
      { t: 'path', d: 'M -10 14.4 L -16.6 13.1 L -12.9 8.3 Z', fill: 'var(--sch-ink)' },
      { t: 'line', x1: -8, y1: 16, x2: 2, y2: 16 },
      { t: 'line', x1: 2, y1: 6, x2: 2, y2: 26, w: 3 },
      { t: 'line', x1: 2, y1: 10, x2: 20, y2: 0 },
      { t: 'line', x1: 20, y1: 0, x2: 20, y2: -40 },
      { t: 'line', x1: 2, y1: 22, x2: 20, y2: 32 },
      { t: 'path', d: 'M 16 29.8 L 7.1 29.4 L 10.9 22.4 Z', fill: 'var(--sch-ink)' },
      { t: 'line', x1: 20, y1: 32, x2: 20, y2: 40 },
    ],
    props: [],
    spice: { kind: 'userblock', blockId: 'tip120' },
  },
  {
    id: 'pnp',
    category: 'Semiconduttori',
    name: 'PNP',
    tagPrefix: 'Q',
    // Emitter on top, where a PNP is drawn: towards the positive supply
    terminals: [
      { id: 'collector', x: 20, y: 40 },
      { id: 'base', x: -40, y: 0 },
      { id: 'emitter', x: 20, y: -40 },
    ],
    symbol: [...BJT_BODY, { t: 'path', d: 'M -6 -6 L 7 -8 L 2 -16 Z', fill: 'var(--sch-ink)' }],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: '2N3906', modelType: 'PNP' }],
    spice: { kind: 'bjt', collector: 'collector', base: 'base', emitter: 'emitter', modelProp: 'model', modelType: 'PNP' },
  },
  {
    id: 'nmos',
    category: 'Semiconduttori',
    name: 'MOS N',
    tagPrefix: 'M',
    terminals: MOS_TERMINALS,
    // The middle line is the bulk, tied to the source
    symbol: [...MOS_BODY, { t: 'line', x1: 20, y1: 0, x2: 20, y2: 12 }, { t: 'path', d: 'M -6 0 L 4 -5 L 4 5 Z', fill: 'var(--sch-ink)' }],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: 'MN1', modelType: 'NMOS' }],
    spice: { kind: 'mos', drain: 'drain', gate: 'gate', source: 'source', modelProp: 'model', modelType: 'NMOS' },
  },
  {
    id: 'pmos',
    category: 'Semiconduttori',
    name: 'MOS P',
    tagPrefix: 'M',
    // Source on top, where a P channel is drawn: towards the positive supply
    terminals: [
      { id: 'drain', x: 20, y: 40 },
      { id: 'gate', x: -40, y: 0 },
      { id: 'source', x: 20, y: -40 },
    ],
    symbol: [...MOS_BODY, { t: 'line', x1: 20, y1: 0, x2: 20, y2: -12 }, { t: 'path', d: 'M 6 0 L -4 -5 L -4 5 Z', fill: 'var(--sch-ink)' }],
    props: [{ key: 'model', label: 'Modello', type: 'model', default: 'MP1', modelType: 'PMOS' }],
    spice: { kind: 'mos', drain: 'drain', gate: 'gate', source: 'source', modelProp: 'model', modelType: 'PMOS' },
  },
  {
    id: 'opamp',
    category: 'Operazionali',
    name: 'Op. amp',
    tagPrefix: 'U',
    terminals: [
      { id: 'minus', x: -40, y: -10 },
      { id: 'plus', x: -40, y: 10 },
      { id: 'out', x: 40, y: 0 },
    ],
    symbol: [
      { t: 'line', x1: -40, y1: -10, x2: -24, y2: -10 },
      { t: 'line', x1: -40, y1: 10, x2: -24, y2: 10 },
      { t: 'line', x1: 28, y1: 0, x2: 40, y2: 0 },
      { t: 'path', d: 'M -24 -30 L 28 0 L -24 30 Z', fill: 'var(--sch-part)' },
      { t: 'line', x1: -20, y1: -10, x2: -15, y2: -10, w: 1.2 },
      { t: 'line', x1: -20, y1: 10, x2: -15, y2: 10, w: 1.2 },
      { t: 'line', x1: -17.5, y1: 7.5, x2: -17.5, y2: 12.5, w: 1.2 },
    ],
    props: [
      { key: 'high', label: 'Alimentazione + (V)', type: 'text', default: '15' },
      { key: 'low', label: 'Alimentazione − (V)', type: 'text', default: '-15' },
      { key: 'model', label: 'Modello', type: 'model', default: '', modelType: 'OPAMP' },
      { key: 'gbw', label: 'GBW (Hz), vuoto se ideale', type: 'text', default: '' },
    ],
    spice: { kind: 'opamp', plus: 'plus', minus: 'minus', out: 'out', highProp: 'high', lowProp: 'low', gbwProp: 'gbw', modelProp: 'model', pinsProp: 'pins' },
  },
  {
    id: 'multimeter',
    category: 'Strumenti',
    name: 'Multimetro',
    tagPrefix: 'MM',
    // On the sockets at the bottom: the red one, on the left, is the positive
    terminals: [
      { id: 'a', x: -20, y: 80 },
      { id: 'b', x: 20, y: 80 },
    ],
    symbol: meterSymbol('vdc'),
    props: [{ key: 'mode', label: 'Misura', type: 'choice', default: 'vdc', options: METER_MODES.map(({ value, label }) => ({ value, label })) }],
    spice: { kind: 'meter', a: 'a', b: 'b', modeProp: 'mode' },
  },
  {
    id: 'multimetercompact',
    category: 'Strumenti',
    name: 'Multimetro compatto',
    tagPrefix: 'MM',
    searchTerms: 'multimetro piccolo',
    // The display is drawn over it, upright whatever the rotation: a square leaves room for it
    terminals: twoPin('a', 'b'),
    symbol: [
      ...leads(28),
      { t: 'rect', x: -28, y: -28, w: 56, h: 56, fill: 'var(--sch-part-soft)' },
      { t: 'line', x1: -38, y1: -8, x2: -32, y2: -8, w: 1.2 },
      { t: 'line', x1: -35, y1: -11, x2: -35, y2: -5, w: 1.2 },
      { t: 'line', x1: 32, y1: -8, x2: 38, y2: -8, w: 1.2 },
    ],
    props: [{ key: 'mode', label: 'Misura', type: 'choice', default: 'vdc', options: METER_MODES.map(({ value, label }) => ({ value, label })) }],
    spice: { kind: 'meter', a: 'a', b: 'b', modeProp: 'mode' },
  },
  {
    id: 'isource',
    category: 'Sorgenti',
    name: 'Generatore di corrente',
    tagPrefix: 'I',
    searchTerms: 'corrente isource',
    terminals: twoPin('a', 'b'),
    symbol: [
      ...leads(18),
      { t: 'circle', cx: 0, cy: 0, r: 18, fill: 'var(--sch-part)' },
      { t: 'line', x1: -11, y1: 0, x2: 10, y2: 0 },
      { t: 'path', d: 'M 4 -5 L 11 0 L 4 5' },
    ],
    props: [{ key: 'value', label: 'Corrente (A)', type: 'text', default: '10m' }],
    spice: { kind: 'isource', a: 'a', b: 'b', valueProp: 'value' },
  },
  {
    id: 'transformer',
    category: 'Passivi',
    name: 'Trasformatore',
    tagPrefix: 'T',
    // The upper terminals are in phase, as the dots say
    terminals: [
      { id: 'p1', x: -40, y: -20 },
      { id: 'p2', x: -40, y: 20 },
      { id: 's1', x: 40, y: -20 },
      { id: 's2', x: 40, y: 20 },
    ],
    symbol: [
      { t: 'line', x1: -40, y1: -20, x2: -14, y2: -20 },
      { t: 'line', x1: -40, y1: 20, x2: -14, y2: 20 },
      { t: 'line', x1: 14, y1: -20, x2: 40, y2: -20 },
      { t: 'line', x1: 14, y1: 20, x2: 40, y2: 20 },
      { t: 'path', d: 'M -14 -20 A 5 5 0 0 1 -14 -10 A 5 5 0 0 1 -14 0 A 5 5 0 0 1 -14 10 A 5 5 0 0 1 -14 20' },
      { t: 'path', d: 'M 14 -20 A 5 5 0 0 0 14 -10 A 5 5 0 0 0 14 0 A 5 5 0 0 0 14 10 A 5 5 0 0 0 14 20' },
      { t: 'line', x1: -3, y1: -22, x2: -3, y2: 22 },
      { t: 'line', x1: 3, y1: -22, x2: 3, y2: 22 },
      { t: 'circle', cx: -19, cy: -25, r: 2, fill: 'var(--sch-ink)' },
      { t: 'circle', cx: 19, cy: -25, r: 2, fill: 'var(--sch-ink)' },
    ],
    props: [
      { key: 'ratio', label: 'Rapporto spire N1/N2', type: 'text', default: '10' },
      { key: 'inductance', label: 'Induttanza primaria (H)', type: 'text', default: '10' },
      { key: 'coupling', label: 'Accoppiamento k (minore di 1)', type: 'text', default: '0.999' },
    ],
    spice: { kind: 'transformer', p1: 'p1', p2: 'p2', s1: 's1', s2: 's2', ratioProp: 'ratio', inductanceProp: 'inductance', couplingProp: 'coupling' },
  },
  {
    id: 'ground',
    category: 'Sorgenti',
    searchTerms: 'gnd ground terra',
    name: 'Massa',
    terminals: [{ id: 'g', x: 0, y: 0 }],
    symbol: [
      { t: 'line', x1: 0, y1: 0, x2: 0, y2: 10 },
      { t: 'line', x1: -12, y1: 10, x2: 12, y2: 10, w: 2 },
      { t: 'line', x1: -8, y1: 15, x2: 8, y2: 15, w: 2 },
      { t: 'line', x1: -4, y1: 20, x2: 4, y2: 20, w: 2 },
    ],
    props: [],
    spice: { kind: 'ground', terminal: 'g' },
  },
];

/** Inputs on the left, the output on the right: the usual drawing of a gate in a schematic. */
const GATE_INPUTS = [
  { id: 'a', x: -40, y: -10 },
  { id: 'b', x: -40, y: 10 },
];
const GATE_LEADS: Prim[] = [
  { t: 'line', x1: -40, y1: -10, x2: -20, y2: -10 },
  { t: 'line', x1: -40, y1: 10, x2: -20, y2: 10 },
];
const AND_BODY = 'M -20 -18 H 0 A 18 18 0 0 1 0 18 H -20 Z';
const OR_BODY = 'M -24 -18 Q -14 0 -24 18 Q 4 18 18 0 Q 4 -18 -24 -18 Z';
const bubble = (x: number): Prim => ({ t: 'circle', cx: x + 4, cy: 0, r: 4, fill: 'var(--sch-part)' });
const output = (from: number): Prim => ({ t: 'line', x1: from, y1: 0, x2: 40, y2: 0 });
const SUPPLY_PROP = { key: 'vdd', label: 'Alimentazione (V)', type: 'text' as const, default: '5' };

function gateDevice(gate: GateKind, name: string, body: Prim[], searchTerms: string): ComponentDef {
  const isNot = gate === 'not';
  return {
    id: `gate_${gate}`,
    category: 'Logica',
    name,
    tagPrefix: 'U',
    searchTerms: `porta logica ${searchTerms}`,
    terminals: [...(isNot ? [{ id: 'a', x: -40, y: 0 }] : GATE_INPUTS), { id: 'y', x: 40, y: 0 }],
    symbol: body,
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate, inputs: isNot ? ['a'] : ['a', 'b'], outputs: ['y'], vddProp: 'vdd' },
  };
}

/** Pins in a column, centred on the part, 20 apart. */
const column = (ids: string[], x: number) => ids.map((id, k) => ({ id, x, y: (k - (ids.length - 1) / 2) * 20 }));

/** A box with inputs on the left and outputs on the right: a truth table, or a decoder built on one. */
export function tableBox(inputs: string[], outputs: string[]): Pick<ComponentDef, 'terminals' | 'symbol'> {
  const terminals = [...column(inputs, -40), ...column(outputs, 40)];
  const half = (Math.max(inputs.length, outputs.length) * 20) / 2 + 4;
  return {
    terminals,
    symbol: [
      ...terminals.map((t): Prim => ({ t: 'line', x1: t.x, y1: t.y, x2: Math.sign(t.x) * 24, y2: t.y })),
      { t: 'rect', x: -24, y: -half, w: 48, h: 2 * half, fill: 'var(--sch-part-soft)' },
    ],
  };
}

const LETTERS = 'ABCDEF';

/** The id of the truth table with so many inputs and outputs. */
export const tableId = (inputs: number, outputs: number) => (inputs === 2 && outputs === 1 ? 'truthtable' : `truthtable_${inputs}x${outputs}`);

function truthTableDevice(inputs: number, outputs: number): ComponentDef {
  const [inIds, outIds] = [[...LETTERS.slice(0, inputs)], Array.from({ length: outputs }, (_, j) => `Y${j + 1}`)];
  return {
    id: tableId(inputs, outputs),
    category: 'Logica',
    name: 'Tabella di verità',
    tagPrefix: 'U',
    searchTerms: 'tabella verita logica combinatoria truth table',
    ...tableBox(inIds, outIds),
    props: [{ key: 'table', label: 'Tabella', type: 'text', default: emptyTable(inputs, outputs) }, SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'table', inputs: inIds, outputs: outIds, vddProp: 'vdd', tableProp: 'table' },
    isHidden: !(inputs === 2 && outputs === 1),
  };
}

/** Segments a to g of each BCD digit, 0 to 9; 10 to 15 leave the display dark. */
const BCD_SEGMENTS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
const BCD_TABLE = Array.from({ length: 16 }, (_, row) => BCD_SEGMENTS[row] ?? '0000000').join(' ');

/** A small diode on the edge of the bridge, from its anode corner to its cathode corner. */
function edgeDiode(ax: number, ay: number, kx: number, ky: number): Prim[] {
  const [mx, my] = [(ax + kx) / 2, (ay + ky) / 2];
  const length = Math.hypot(kx - ax, ky - ay);
  const [ux, uy] = [(kx - ax) / length, (ky - ay) / length];
  const [px, py] = [-uy, ux];
  const size = 5;
  const at = (along: number, across: number) => `${(mx + ux * along + px * across).toFixed(2)} ${(my + uy * along + py * across).toFixed(2)}`;
  return [
    { t: 'path', d: `M ${at(-size, -size)} L ${at(size, 0)} L ${at(-size, size)} Z`, fill: 'var(--sch-ink)' },
    { t: 'path', d: `M ${at(size, -size)} L ${at(size, size)}`, w: 1.8 },
  ];
}

const BRIDGE: ComponentDef = {
  id: 'bridge',
  category: 'Semiconduttori',
  name: 'Ponte di Graetz',
  tagPrefix: 'D',
  searchTerms: 'ponte graetz raddrizzatore diodi bridge rectifier',
  terminals: [
    { id: 'ac1', x: 0, y: -40 },
    { id: 'ac2', x: 0, y: 40 },
    { id: 'plus', x: 40, y: 0 },
    { id: 'minus', x: -40, y: 0 },
  ],
  symbol: [
    { t: 'line', x1: 0, y1: -40, x2: 0, y2: -22 },
    { t: 'line', x1: 0, y1: 40, x2: 0, y2: 22 },
    { t: 'line', x1: 22, y1: 0, x2: 40, y2: 0 },
    { t: 'line', x1: -40, y1: 0, x2: -22, y2: 0 },
    { t: 'path', d: 'M 0 -22 L 22 0 L 0 22 L -22 0 Z' },
    // All four point towards the positive output, on the right
    ...edgeDiode(-22, 0, 0, -22),
    ...edgeDiode(0, -22, 22, 0),
    ...edgeDiode(-22, 0, 0, 22),
    ...edgeDiode(0, 22, 22, 0),
    { t: 'path', d: 'M 28 -10 H 36 M 32 -14 V -6', w: 1.2 },
    { t: 'path', d: 'M -36 -10 H -28', w: 1.2 },
    { t: 'path', d: 'M 5 -32 Q 7.5 -35 10 -32 T 15 -32', w: 1.2 },
    { t: 'path', d: 'M 5 32 Q 7.5 29 10 32 T 15 32', w: 1.2 },
  ],
  props: [{ key: 'model', label: 'Modello dei diodi', type: 'model', default: 'DIODO_1A', modelType: 'D' }],
  spice: { kind: 'bridge', ac1: 'ac1', ac2: 'ac2', plus: 'plus', minus: 'minus', modelProp: 'model' },
};

/** Half loops of a winding along x, from y1 to y2, bulging away from the core. */
const coil = (x: number, y1: number, y2: number, side: 1 | -1): Prim => {
  const turns = Math.round(Math.abs(y2 - y1) / 10);
  const step = (y2 - y1) / turns;
  const arcs = Array.from({ length: turns }, () => `a 5 5 0 0 ${side === 1 ? 1 : 0} 0 ${step}`).join(' ');
  return { t: 'path', d: `M ${x} ${y1} ${arcs}` };
};

const CT_TRANSFORMER: ComponentDef = {
  id: 'cttransformer',
  category: 'Passivi',
  name: 'Trasformatore a presa centrale',
  tagPrefix: 'T',
  searchTerms: 'trasformatore presa centrale centrale 12+12 alimentatore duale rete',
  terminals: [
    { id: 'p1', x: -40, y: -40 },
    { id: 'p2', x: -40, y: 40 },
    { id: 's1', x: 40, y: -40 },
    { id: 'ct', x: 40, y: 0 },
    { id: 's2', x: 40, y: 40 },
  ],
  symbol: [
    { t: 'line', x1: -40, y1: -40, x2: -14, y2: -40 },
    { t: 'line', x1: -14, y1: -40, x2: -14, y2: -30 },
    { t: 'line', x1: -40, y1: 40, x2: -14, y2: 40 },
    { t: 'line', x1: -14, y1: 30, x2: -14, y2: 40 },
    coil(-14, -30, 30, -1),
    { t: 'line', x1: 14, y1: -40, x2: 40, y2: -40 },
    { t: 'line', x1: 14, y1: -40, x2: 14, y2: -30 },
    { t: 'line', x1: 14, y1: 40, x2: 40, y2: 40 },
    { t: 'line', x1: 14, y1: 30, x2: 14, y2: 40 },
    coil(14, -30, 0, 1),
    coil(14, 0, 30, 1),
    { t: 'line', x1: 14, y1: 0, x2: 40, y2: 0 },
    { t: 'line', x1: -3, y1: -32, x2: -3, y2: 32 },
    { t: 'line', x1: 3, y1: -32, x2: 3, y2: 32 },
    { t: 'circle', cx: -20, cy: -34, r: 2, fill: 'var(--sch-ink)' },
    { t: 'circle', cx: 20, cy: -34, r: 2, fill: 'var(--sch-ink)' },
  ],
  props: [
    { key: 'primary', label: 'Tensione del primario (V efficaci)', type: 'text', default: '230' },
    { key: 'secondary', label: 'Tensione di ogni metà del secondario (V efficaci, a carico nominale)', type: 'text', default: '12' },
    { key: 'power', label: 'Potenza nominale (VA)', type: 'text', default: '15' },
  ],
  spice: { kind: 'ctransformer', p1: 'p1', p2: 'p2', s1: 's1', ct: 'ct', s2: 's2', primaryProp: 'primary', secondaryProp: 'secondary', powerProp: 'power' },
};

const SEGMENT_IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const DISPLAY_PINS = [...column(SEGMENT_IDS, -40), { id: 'k', x: 40, y: 0 }];

const DISPLAY7: ComponentDef = {
  id: 'display7',
  category: 'Logica',
  name: 'Display 7 segmenti',
  tagPrefix: 'DS',
  searchTerms: 'display 7 segmenti led cifra catodo comune',
  terminals: DISPLAY_PINS,
  symbol: [
    ...column(SEGMENT_IDS, -40).map((t): Prim => ({ t: 'line', x1: -40, y1: t.y, x2: -24, y2: t.y })),
    { t: 'line', x1: 30, y1: 0, x2: 40, y2: 0 },
    { t: 'rect', x: -24, y: -74, w: 54, h: 148, fill: 'var(--sch-part-soft)' },
    // The segments dark; the animation lights them over these
    ...SEGMENT_LINES.map(([x1, y1, x2, y2]): Prim => ({ t: 'line', x1, y1, x2, y2, w: 4, stroke: 'var(--sch-grid)' })),
  ],
  props: [{ key: 'color', label: 'Colore', type: 'choice', default: 'rosso', options: SEGMENT_COLORS.map(({ value, label }) => ({ value, label })) }],
  spice: { kind: 'display7', segments: SEGMENT_IDS, common: 'k', colorProp: 'color' },
};

const TRUTH_TABLES: ComponentDef[] = [];
for (let i = 1; i <= MAX_TABLE_INPUTS; i++) for (let o = 1; o <= MAX_TABLE_OUTPUTS; o++) TRUTH_TABLES.push(truthTableDevice(i, o));

const LOGIC: ComponentDef[] = [
  {
    id: 'logicinput',
    category: 'Logica',
    name: 'Ingresso logico',
    tagPrefix: 'IN',
    searchTerms: 'interruttore livello logico 0 1 switch',
    terminals: [{ id: 'y', x: 40, y: 0 }],
    symbol: [
      { t: 'rect', x: -24, y: -14, w: 34, h: 28, fill: 'var(--sch-part)' },
      { t: 'line', x1: 10, y1: 0, x2: 40, y2: 0 },
    ],
    props: [
      { key: 'state', label: 'Livello', type: 'choice', default: '0', options: [{ value: '0', label: '0' }, { value: '1', label: '1' }] },
      SUPPLY_PROP,
    ],
    spice: { kind: 'logic', gate: 'input', inputs: [], outputs: ['y'], vddProp: 'vdd', stateProp: 'state' },
  },
  gateDevice('and', 'AND', [...GATE_LEADS, { t: 'path', d: AND_BODY, fill: 'var(--sch-part)' }, output(18)], 'and e'),
  gateDevice('or', 'OR', [...GATE_LEADS, { t: 'path', d: OR_BODY, fill: 'var(--sch-part)' }, output(18)], 'or o'),
  gateDevice('not', 'NOT', [{ t: 'line', x1: -40, y1: 0, x2: -18, y2: 0 }, { t: 'path', d: 'M -18 -15 L 12 0 L -18 15 Z', fill: 'var(--sch-part)' }, bubble(12), output(20)], 'not inverter invertitore'),
  gateDevice('nand', 'NAND', [...GATE_LEADS, { t: 'path', d: AND_BODY, fill: 'var(--sch-part)' }, bubble(18), output(26)], 'nand'),
  gateDevice('nor', 'NOR', [...GATE_LEADS, { t: 'path', d: OR_BODY, fill: 'var(--sch-part)' }, bubble(18), output(26)], 'nor'),
  {
    id: 'bcd7seg',
    category: 'Logica',
    name: 'Driver BCD 7 segmenti',
    tagPrefix: 'U',
    searchTerms: 'decoder decodificatore bcd 7 segmenti 4511 display',
    ...tableBox(['D', 'C', 'B', 'A'], ['a', 'b', 'c', 'd', 'e', 'f', 'g']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'table', inputs: ['D', 'C', 'B', 'A'], outputs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], vddProp: 'vdd', fixedTable: BCD_TABLE },
  },
  gateDevice('xor', 'XOR', [...GATE_LEADS, { t: 'path', d: 'M -30 -18 Q -20 0 -30 18' }, { t: 'path', d: OR_BODY, fill: 'var(--sch-part)' }, output(18)], 'xor or esclusivo'),
  {
    id: 'clock',
    category: 'Logica',
    name: 'Clock',
    tagPrefix: 'CK',
    searchTerms: 'clock onda quadra generatore impulsi temporizzatore 555',
    terminals: [{ id: 'y', x: 40, y: 0 }],
    symbol: [
      { t: 'rect', x: -24, y: -14, w: 34, h: 28, fill: 'var(--sch-part-soft)' },
      { t: 'path', d: 'M -19 6 L -13 6 L -13 -6 L -5 -6 L -5 6 L 3 6 L 3 -6 L 6 -6' },
      { t: 'line', x1: 10, y1: 0, x2: 40, y2: 0 },
    ],
    props: [{ key: 'frequency', label: 'Frequenza (Hz)', type: 'text', default: '1' }, SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'clock', inputs: [], outputs: ['y'], vddProp: 'vdd' },
  },
  {
    id: 'dff',
    category: 'Logica',
    name: 'Flip-flop D',
    tagPrefix: 'FF',
    searchTerms: 'flip flop d memoria latch registro bistabile 74',
    ...tableBox(['D', 'CLK', 'S', 'R'], ['Q', 'nQ']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'dff', inputs: ['D', 'CLK', 'S', 'R'], outputs: ['Q', 'nQ'], vddProp: 'vdd' },
  },
  {
    id: 'tff',
    category: 'Logica',
    name: 'Flip-flop T',
    tagPrefix: 'FF',
    searchTerms: 'flip flop t toggle divisore per due bistabile',
    ...tableBox(['T', 'CLK', 'S', 'R'], ['Q', 'nQ']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'tff', inputs: ['T', 'CLK', 'S', 'R'], outputs: ['Q', 'nQ'], vddProp: 'vdd' },
  },
  {
    id: 'jkff',
    category: 'Logica',
    name: 'Flip-flop JK',
    tagPrefix: 'FF',
    searchTerms: 'flip flop jk bistabile 74 4027',
    ...tableBox(['J', 'CLK', 'K', 'S', 'R'], ['Q', 'nQ']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'jkff', inputs: ['J', 'CLK', 'K', 'S', 'R'], outputs: ['Q', 'nQ'], vddProp: 'vdd' },
  },
  {
    id: 'srff',
    category: 'Logica',
    name: 'Flip-flop SR',
    tagPrefix: 'FF',
    searchTerms: 'flip flop sr bistabile clock',
    ...tableBox(['S', 'CLK', 'R'], ['Q', 'nQ']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'srff', inputs: ['S', 'CLK', 'R'], outputs: ['Q', 'nQ'], vddProp: 'vdd' },
  },
  {
    id: 'srlatch',
    category: 'Logica',
    name: 'Latch SR',
    tagPrefix: 'FF',
    searchTerms: 'latch sr bistabile nor memoria asincrono',
    ...tableBox(['S', 'R'], ['Q', 'nQ']),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'srlatch', inputs: ['S', 'R'], outputs: ['Q', 'nQ'], vddProp: 'vdd' },
  },
  {
    id: 'counter4',
    category: 'Logica',
    name: 'Contatore',
    tagPrefix: 'U',
    searchTerms: 'contatore decimale binario decade 4 bit 4510 4520 counter',
    ...tableBox(['CLK', 'RST'], ['Q3', 'Q2', 'Q1', 'Q0']),
    props: [
      { key: 'modulus', label: 'Conteggio', type: 'choice', default: '10', options: [{ value: '10', label: 'Decimale (0–9)' }, { value: '16', label: 'Binario (0–15)' }] },
      SUPPLY_PROP,
    ],
    spice: { kind: 'logic', gate: 'counter', inputs: ['CLK', 'RST'], outputs: ['Q3', 'Q2', 'Q1', 'Q0'], vddProp: 'vdd' },
  },
];

/** Contacts as small circles where a lever or a bar can touch them. */
const contact = (cx: number, cy: number): Prim => ({ t: 'circle', cx, cy, r: 2.5, fill: 'var(--sch-part)' });
const SWITCH_LEADS: Prim[] = [
  { t: 'line', x1: -40, y1: 0, x2: -16, y2: 0 },
  { t: 'line', x1: 16, y1: 0, x2: 40, y2: 0 },
];

/** The drawing of a contact in its state: the lever or the bar moves, the rest stays. */
function switchSymbol(kind: SwitchKind, props: Element['props']): Prim[] {
  const way = closedWay(kind, props);
  const isPressed = String(props.pressed ?? '0') === '1';
  if (kind === 'sp3t') {
    const end = [-20, 0, 20][way] ?? 0;
    return [
      { t: 'line', x1: -40, y1: 0, x2: -16, y2: 0 },
      { t: 'line', x1: 16, y1: -20, x2: 40, y2: -20 },
      { t: 'line', x1: 16, y1: 0, x2: 40, y2: 0 },
      { t: 'line', x1: 16, y1: 20, x2: 40, y2: 20 },
      { t: 'line', x1: -16, y1: 0, x2: 14, y2: end, w: 2 },
      contact(-16, 0),
      contact(16, -20),
      contact(16, 0),
      contact(16, 20),
    ];
  }
  if (kind === 'spdt') {
    const end = way === 1 ? 20 : -20;
    return [
      { t: 'line', x1: -40, y1: 0, x2: -16, y2: 0 },
      { t: 'line', x1: 16, y1: -20, x2: 40, y2: -20 },
      { t: 'line', x1: 16, y1: 20, x2: 40, y2: 20 },
      { t: 'line', x1: -16, y1: 0, x2: 14, y2: end, w: 2 },
      contact(-16, 0),
      contact(16, -20),
      contact(16, 20),
    ];
  }
  if (kind === 'toggle') {
    return [...SWITCH_LEADS, { t: 'line', x1: -16, y1: 0, x2: way === 0 ? 14 : 12, y2: way === 0 ? 0 : -16, w: 2 }, contact(-16, 0), contact(16, 0)];
  }
  // The bar of a push button rests above the contacts if they are open, on them if closed; pressing moves it down
  const barY = kind === 'pushno' ? (isPressed ? -1 : -9) : isPressed ? 9 : 1;
  return [
    ...SWITCH_LEADS,
    contact(-16, 0),
    contact(16, 0),
    { t: 'line', x1: -18, y1: barY, x2: 18, y2: barY, w: 2 },
    { t: 'line', x1: 0, y1: barY, x2: 0, y2: barY - 12 },
    { t: 'line', x1: -7, y1: barY - 12, x2: 7, y2: barY - 12, w: 2 },
  ];
}

const SWITCH_SEARCH = 'interruttore pulsante deviatore switch contatto';

function switchDevice(switchKind: SwitchKind, id: string, name: string, extra: string, props: ComponentDef['props']): ComponentDef {
  const isChangeover = switchKind === 'spdt';
  const isThreeWay = switchKind === 'sp3t';
  return {
    id,
    category: 'Passivi',
    name,
    tagPrefix: 'S',
    searchTerms: `${SWITCH_SEARCH} ${extra}`,
    terminals: isThreeWay
      ? [
          { id: 'c', x: -40, y: 0 },
          { id: '1', x: 40, y: -20 },
          { id: '2', x: 40, y: 0 },
          { id: '3', x: 40, y: 20 },
        ]
      : isChangeover
      ? [
          { id: 'c', x: -40, y: 0 },
          { id: '1', x: 40, y: -20 },
          { id: '2', x: 40, y: 20 },
        ]
      : twoPin('a', 'b'),
    symbol: switchSymbol(switchKind, {}),
    props,
    spice: { kind: 'switch', switchKind, common: isChangeover || isThreeWay ? 'c' : 'a', ways: isThreeWay ? ['1', '2', '3'] : isChangeover ? ['1', '2'] : ['b'] },
  };
}

const SWITCHES: ComponentDef[] = [
  switchDevice('toggle', 'switch', 'Interruttore', 'bistabile spst', [
    { key: 'closed', label: 'Stato', type: 'choice', default: '0', options: [{ value: '0', label: 'Aperto' }, { value: '1', label: 'Chiuso' }] },
  ]),
  switchDevice('pushno', 'pushno', 'Pulsante NA', 'normalmente aperto push button', []),
  switchDevice('pushnc', 'pushnc', 'Pulsante NC', 'normalmente chiuso push button', []),
  switchDevice('spdt', 'spdt', 'Deviatore', 'spdt due vie scambio', [
    { key: 'position', label: 'Posizione', type: 'choice', default: '1', options: [{ value: '1', label: 'Verso 1' }, { value: '2', label: 'Verso 2' }] },
  ]),
  // A click moves it on along 1, 2, 3, 2, 1: the middle one is where it rests, between the other two
  switchDevice('sp3t', 'sp3t', 'Deviatore a tre posizioni', 'sp3t tre vie posizione centrale riposo selettore', [
    {
      key: 'position',
      label: 'Posizione',
      type: 'choice',
      default: '2',
      options: [
        { value: '1', label: 'Verso 1' },
        { value: '2', label: 'Centro, poi 3' },
        { value: '3', label: 'Verso 3' },
        { value: '4', label: 'Centro, poi 1' },
      ],
    },
  ]),
];

/** A resistance with a wiper on it: the arrow comes down from the wiper terminal onto the body. */
const POTENTIOMETER: ComponentDef = {
  id: 'potentiometer',
  category: 'Passivi',
  name: 'Potenziometro',
  tagPrefix: 'P',
  searchTerms: 'potenziometro reostato resistenza variabile partitore cursore',
  terminals: [...twoPin('a', 'b'), { id: 'w', x: 0, y: -40 }],
  symbol: [
    ...leads(20),
    { t: 'rect', x: -20, y: -8, w: 40, h: 16, fill: 'var(--sch-part)' },
    { t: 'line', x1: 0, y1: -40, x2: 0, y2: -14 },
    { t: 'path', d: 'M -5 -17 L 0 -9 L 5 -17 Z', fill: 'var(--sch-ink)' },
  ],
  props: [
    { key: 'value', label: 'Resistenza', type: 'text', default: '10k' },
    { key: 'position', label: 'Cursore (%)', type: 'range', default: '50', min: 0, max: 100, step: 1 },
  ],
  spice: { kind: 'pot', a: 'a', b: 'b', wiper: 'w', valueProp: 'value', positionProp: 'position' },
};

/** A lamp as the IEC draws it, a circle with a cross; its rating in two fields, power and voltage. */
const LAMP_CROSS = 16 / Math.SQRT2;
/** A fuse as the IEC draws it: a box with the wire through it. */
const FUSE: ComponentDef = {
  id: 'fuse',
  category: 'Passivi',
  name: 'Fusibile',
  tagPrefix: 'F',
  searchTerms: 'fusibile fuse protezione sovracorrente rapido ritardato',
  terminals: twoPin('a', 'b'),
  symbol: [...leads(20), { t: 'rect', x: -20, y: -7, w: 40, h: 14, fill: 'var(--sch-part)' }, { t: 'line', x1: -20, y1: 0, x2: 20, y2: 0 }],
  props: [
    { key: 'rating', label: 'Corrente nominale', type: 'choice', default: '1', options: FUSE_RATING_OPTIONS },
    { key: 'type', label: 'Tipo', type: 'choice', default: 'F', options: FUSE_TYPE_OPTIONS },
    { key: 'reset', label: 'Sostituito', type: 'text', default: '0', isHidden: true },
  ],
  spice: { kind: 'fuse', a: 'a', b: 'b', ratingProp: 'rating', typeProp: 'type', resetProp: 'reset' },
};

const LAMP: ComponentDef = {
  id: 'lamp',
  category: 'Passivi',
  name: 'Lampada',
  tagPrefix: 'LP',
  searchTerms: 'lampada lampadina luce incandescenza carico',
  terminals: twoPin('a', 'b'),
  symbol: [
    ...leads(16),
    { t: 'circle', cx: 0, cy: 0, r: 16, fill: 'var(--sch-part)' },
    { t: 'line', x1: -LAMP_CROSS, y1: -LAMP_CROSS, x2: LAMP_CROSS, y2: LAMP_CROSS },
    { t: 'line', x1: -LAMP_CROSS, y1: LAMP_CROSS, x2: LAMP_CROSS, y2: -LAMP_CROSS },
  ],
  props: [
    { key: 'power', label: 'Potenza (W)', type: 'text', default: '10' },
    { key: 'volts', label: 'Tensione nominale (V)', type: 'text', default: '48' },
  ],
  spice: { kind: 'lamp', a: 'a', b: 'b', powerProp: 'power', voltsProp: 'volts' },
};

/**
 * An optocoupler in its box: the LED on the left, anode above, the phototransistor on the right,
 * collector above, two arrows of light between them.
 */
const OPTO: ComponentDef = {
  id: 'pc817',
  category: 'Semiconduttori',
  name: 'Optoisolatore PC817',
  tagPrefix: 'U',
  searchTerms: 'optoisolatore fotoaccoppiatore optocoupler pc817 isolamento fototransistor',
  terminals: [
    { id: 'A', x: -40, y: -20 },
    { id: 'K', x: -40, y: 20 },
    { id: 'C', x: 40, y: -20 },
    { id: 'E', x: 40, y: 20 },
  ],
  symbol: [
    { t: 'rect', x: -30, y: -32, w: 60, h: 64, fill: 'var(--sch-part-soft)' },
    // The LED, pointing down
    { t: 'path', d: 'M -40 -20 H -16 V -8 M -40 20 H -16 V 8' },
    { t: 'path', d: 'M -24 -8 H -8 L -16 6 Z', fill: 'var(--sch-part)' },
    { t: 'line', x1: -24, y1: 7, x2: -8, y2: 7, w: 2 },
    // The light
    { t: 'path', d: 'M -5 -4 L 3 -4 M 0 -7 L 3 -4 L 0 -1 M -5 4 L 3 4 M 0 1 L 3 4 L 0 7', w: 1.2 },
    // The phototransistor: base bar, collector up, emitter down with its arrow
    { t: 'line', x1: 8, y1: -11, x2: 8, y2: 11, w: 2 },
    { t: 'path', d: 'M 8 -5 L 20 -13 V -20 H 40 M 8 5 L 20 13 V 20 H 40' },
    { t: 'path', d: 'M 14 12 L 20 13 L 17 7 Z', fill: 'var(--sch-ink)' },
  ],
  props: [{ key: 'ctr', label: 'Classe CTR', type: 'choice', default: 'none', options: CTR_CLASSES.map(({ value, label }) => ({ value, label })) }],
  spice: { kind: 'opto', anode: 'A', cathode: 'K', collector: 'C', emitter: 'E', ctrProp: 'ctr' },
};

/**
 * A solid state relay of the Panasonic AQ-G series in its box, as the catalogue draws it: the input on the
 * left, 3 (+) above, through its LED; the triac on the right between 1 and 2. The version in three choices,
 * as in its part number.
 */
const SSR_AQG: ComponentDef = {
  id: 'aqg',
  category: 'Passivi',
  name: 'Relè a stato solido AQ-G',
  tagPrefix: 'U',
  searchTerms: 'relè rele ssr stato solido solid state relay triac zero-cross random panasonic aqg alternata 230v',
  terminals: [
    { id: '3', x: -40, y: -20 },
    { id: '4', x: -40, y: 20 },
    { id: '1', x: 40, y: -20 },
    { id: '2', x: 40, y: 20 },
  ],
  symbol: [
    { t: 'rect', x: -30, y: -32, w: 60, h: 64, fill: 'var(--sch-part-soft)' },
    // The LED of the input, pointing down
    { t: 'path', d: 'M -40 -20 H -16 V -8 M -40 20 H -16 V 8' },
    { t: 'path', d: 'M -24 -8 H -8 L -16 6 Z', fill: 'var(--sch-part)' },
    { t: 'line', x1: -24, y1: 7, x2: -8, y2: 7, w: 2 },
    { t: 'path', d: 'M -5 -4 L 3 -4 M 0 -7 L 3 -4 L 0 -1 M -5 4 L 3 4 M 0 1 L 3 4 L 0 7', w: 1.2 },
    // The triac: two diodes the opposite way, between two bars
    { t: 'path', d: 'M 40 -20 H 20 V -10 M 40 20 H 20 V 10' },
    { t: 'line', x1: 9, y1: -10, x2: 31, y2: -10, w: 2 },
    { t: 'line', x1: 9, y1: 10, x2: 31, y2: 10, w: 2 },
    { t: 'path', d: 'M 10 -10 H 20 L 15 10 Z', fill: 'var(--sch-part)' },
    { t: 'path', d: 'M 20 10 H 30 L 25 -10 Z', fill: 'var(--sch-part)' },
  ],
  props: [
    { key: 'current', label: 'Corrente di carico', type: 'choice', default: '1', options: CURRENT_OPTIONS },
    { key: 'type', label: 'Accensione', type: 'choice', default: '1', options: TYPE_OPTIONS },
    { key: 'control', label: 'Tensione di comando', type: 'choice', default: '05', options: CONTROL_OPTIONS },
  ],
  spice: { kind: 'ssr', plus: '3', minus: '4', out1: '1', out2: '2', currentProp: 'current', typeProp: 'type', controlProp: 'control' },
};

/**
 * The contact blades of a step relay, normally open: at rest leaning away, pulled straight up to the contact
 * on the common rail. x is where each one is, 20 for the contact to 2 and 40 for that to 4.
 */
export function stepBlade(x: number): { rest: Segment; pulled: Segment; contacts: [number, number][] } {
  return { rest: { x1: x, y1: 14, x2: x - 12, y2: -12 }, pulled: { x1: x, y1: 14, x2: x, y2: -14 }, contacts: [[x, -14], [x, 14]] };
}

/** Where A1 meets the rail that feeds the contacts of a step relay. */
export const STEP_RAIL = { x: -20, y: -30 };

/**
 * A step relay of the Finder series 27, as the IEC draws an impulse relay: the coil on the left with the mark
 * of the steps, A1 above and A2 below; A1/1/3 feeds the contacts as well, along the rail at the top; the
 * contact to 2 and, on the versions with two, to 4, below.
 */
function stepRelayDevice(version: StepVersion): ComponentDef {
  const option = VERSION_OPTIONS.find((o) => o.value === version)!;
  const hasTwo = version !== '27.01';
  const blades = hasTwo ? [stepBlade(20), stepBlade(40)] : [stepBlade(20)];
  return {
    id: option.def,
    category: 'Passivi',
    name: `Relè passo passo Finder ${version}`,
    tagPrefix: 'K',
    searchTerms: 'relè rele passo passo impulsi finder serie 27 bistabile lampada più punti pulsanti impianto civile',
    terminals: [
      { id: 'A1', x: -20, y: -40 },
      { id: 'A2', x: -20, y: 40 },
      { id: '2', x: 20, y: 40 },
      ...(hasTwo ? [{ id: '4', x: 40, y: 40 }] : []),
    ],
    symbol: [
      { t: 'line', x1: -20, y1: -40, x2: -20, y2: -12 },
      { t: 'line', x1: -20, y1: 12, x2: -20, y2: 40 },
      { t: 'rect', x: -30, y: -12, w: 20, h: 24, fill: 'var(--sch-part)' },
      // The mark of the steps inside the coil
      { t: 'path', d: 'M -26 6 H -22 V 0 H -18 V -6 H -14', w: 1.2 },
      // A1 feeds the common of the contacts
      { t: 'path', d: `M ${STEP_RAIL.x} ${STEP_RAIL.y} H ${hasTwo ? 40 : 20}` },
      ...blades.map((b): Prim => ({ t: 'line', x1: b.contacts[0][0], y1: STEP_RAIL.y, x2: b.contacts[0][0], y2: -14 })),
      ...blades.map((b): Prim => ({ t: 'line', x1: b.contacts[1][0], y1: 14, x2: b.contacts[1][0], y2: 40 })),
      { t: 'path', d: `M -10 0 L -6 0 M -2 0 L 2 0 M 6 0 L 10 0${hasTwo ? ' M 14 0 L 18 0 M 22 0 L 25 0' : ''}` },
      ...blades.map((b): Prim => ({ t: 'line', ...b.rest, w: 2 })),
      ...blades.flatMap((b) => b.contacts.map(([x, y]) => contact(x, y))),
    ],
    props: [
      { key: 'coil', label: 'Bobina', type: 'choice', default: '230', options: COIL_OPTIONS },
      { key: 'version', label: 'Versione', type: 'choice', default: version, options: VERSION_OPTIONS.map(({ value, label }) => ({ value, label })) },
    ],
    spice: { kind: 'steprelay', common: 'A1', coil2: 'A2', c2: '2', ...(hasTwo ? { c4: '4' } : {}), version, coilProp: 'coil' },
  };
}

const STEP_RELAYS = (['27.01', '27.05', '27.06'] as const).map(stepRelayDevice);

/** A segment of a drawing. */
type Segment = { x1: number; y1: number; x2: number; y2: number };

/**
 * The blade of a relay contact, from its pivot on the common: at rest, and pulled in by the coil, with
 * the contacts it can touch. Normally open, it rests in the air; changeover, it rests on the normally
 * closed contact, to the right, and is pulled onto the normally open one, straight up.
 */
export function relayBlade(isChangeover: boolean): { rest: Segment; pulled: Segment; contacts: [number, number][] } {
  const pulled = { x1: 20, y1: 14, x2: 20, y2: -14 };
  return isChangeover
    ? { rest: { x1: 20, y1: 14, x2: 38, y2: -12 }, pulled, contacts: [[20, -14], [40, -14], [20, 14]] }
    : { rest: { x1: 20, y1: 14, x2: 8, y2: -12 }, pulled, contacts: [[20, -14], [20, 14]] };
}

/**
 * A relay: the coil on the left, A1 above and A2 below, linked by a dashed line to the blade of its
 * contact on the right. Normally open: 13 above, 14 below. Changeover: the common 11 below, the normally
 * open 14 above it, the normally closed 12 above and to the right.
 */
function relayDevice(id: string, spec: RelaySpec, isChangeover: boolean, searchTerms: string): ComponentDef {
  const blade = relayBlade(isChangeover);
  return {
    id,
    category: 'Passivi',
    name: `Relè ${isChangeover ? 'SPDT' : 'SPST'} ${spec.coilVolts} V`,
    tagPrefix: 'K',
    searchTerms: `relè rele relay bobina contatto ${isChangeover ? 'spdt scambio deviatore normalmente aperto chiuso' : 'spst normalmente aperto'} ${searchTerms}`,
    terminals: isChangeover
      ? [
          { id: 'A1', x: -20, y: -40 },
          { id: 'A2', x: -20, y: 40 },
          { id: '11', x: 20, y: 40 },
          { id: '14', x: 20, y: -40 },
          { id: '12', x: 40, y: -40 },
        ]
      : [
          { id: 'A1', x: -20, y: -40 },
          { id: 'A2', x: -20, y: 40 },
          { id: '13', x: 20, y: -40 },
          { id: '14', x: 20, y: 40 },
        ],
    symbol: [
      { t: 'line', x1: -20, y1: -40, x2: -20, y2: -12 },
      { t: 'line', x1: -20, y1: 12, x2: -20, y2: 40 },
      { t: 'rect', x: -30, y: -12, w: 20, h: 24, fill: 'var(--sch-part)' },
      { t: 'line', x1: 20, y1: -40, x2: 20, y2: -14 },
      { t: 'line', x1: 20, y1: 14, x2: 20, y2: 40 },
      ...(isChangeover ? [{ t: 'line', x1: 40, y1: -40, x2: 40, y2: -14 } as Prim] : []),
      { t: 'path', d: isChangeover ? 'M -10 0 L -6 0 M -2 0 L 2 0 M 6 0 L 10 0 M 14 0 L 18 0 M 22 0 L 25 0' : 'M -10 0 L -6 0 M -2 0 L 2 0 M 6 0 L 10 0' },
      { t: 'line', ...blade.rest, w: 2 },
      ...blade.contacts.map(([x, y]) => contact(x, y)),
    ],
    props: [],
    spice: isChangeover ? { kind: 'relay', coil1: 'A1', coil2: 'A2', c1: '11', c2: '14', nc: '12', spec } : { kind: 'relay', coil1: 'A1', coil2: 'A2', c1: '13', c2: '14', spec },
  };
}

/** Typical values of the small relays of the Arduino modules, as the SRD series: the coil inductance is estimated. */
const RELAY_5V: RelaySpec = { coilVolts: 5, coilResistance: 70, coilInductance: 0.2, pickup: 3.75, dropout: 0.5 };
const RELAY_12V: RelaySpec = { coilVolts: 12, coilResistance: 400, coilInductance: 1.2, pickup: 9, dropout: 1.2 };

const RELAYS = [
  relayDevice('relay5', RELAY_5V, false, '5v srd-05vdc arduino modulo'),
  relayDevice('relay12', RELAY_12V, false, '12v srd-12vdc'),
  relayDevice('relay5_spdt', RELAY_5V, true, '5v srd-05vdc arduino modulo'),
  relayDevice('relay12_spdt', RELAY_12V, true, '12v srd-12vdc'),
];

/**
 * An Arduino Uno as a box with its pins: 5V, the analog inputs and GND on the left, the digital pins
 * on the right, D13 at the top as on the board. The program is an example or a .hex file loaded in it.
 */
const ARDUINO_LEFT = ['5V', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'GND'];
const ARDUINO_RIGHT = UNO_PINS.slice(0, 14).reverse();
export const ARDUINO_HALF = (ARDUINO_RIGHT.length * 20) / 2 + 4;
const ARDUINO_TERMINALS = [...column(ARDUINO_LEFT, -50), ...column(ARDUINO_RIGHT, 50)];

const ARDUINO_UNO: ComponentDef = {
  id: 'arduino_uno',
  category: 'Arduino',
  name: 'Arduino Uno',
  tagPrefix: 'A',
  searchTerms: 'arduino uno microcontrollore atmega328p sketch',
  terminals: ARDUINO_TERMINALS,
  symbol: [
    ...ARDUINO_TERMINALS.map((t): Prim => ({ t: 'line', x1: t.x, y1: t.y, x2: Math.sign(t.x) * 34, y2: t.y })),
    { t: 'rect', x: -34, y: -ARDUINO_HALF, w: 68, h: 2 * ARDUINO_HALF, fill: 'var(--sch-part-soft)' },
  ],
  props: [
    { key: 'sketch', label: 'Programma', type: 'choice', default: 'blink', options: [...SKETCHES.map(({ value, label }) => ({ value, label })), { value: CUSTOM_SKETCH, label: 'File .hex caricato' }] },
    { key: 'hex', label: 'File .hex', type: 'text', default: '', isHidden: true },
    { key: 'hexName', label: 'Nome del file', type: 'text', default: '', isHidden: true },
    // Counts the presses of Reset: each one is a new start of the program
    { key: 'resets', label: 'Reset', type: 'text', default: '0', isHidden: true },
  ],
  spice: { kind: 'mcu', pins: UNO_PINS, vcc: '5V', gnd: 'GND', sketchProp: 'sketch', hexProp: 'hex' },
};

/**
 * The pins of the inner schematic of a part made of parts, or of a block: a flag whose name is the pin, the
 * input pointing in to the right, the output pointing out to the right. On the box of a block the first
 * goes on the left, the second on the right.
 */
const PORTS: ComponentDef[] = (['in', 'out'] as const).map((direction) => ({
  id: `port_${direction}`,
  category: 'Blocchi',
  name: direction === 'in' ? 'Piedino a sinistra' : 'Piedino a destra',
  tagPrefix: 'P',
  searchTerms: 'blocco piedino bandierina pin',
  terminals: [{ id: 'p', x: 0, y: 0 }],
  symbol: [
    direction === 'in'
      ? { t: 'path', d: 'M -34 -8 H -14 L -6 0 L -14 8 H -34 Z', fill: 'var(--sch-part-soft)' }
      : { t: 'path', d: 'M 6 -8 H 26 L 34 0 L 26 8 H 6 Z', fill: 'var(--sch-part-soft)' },
    direction === 'in' ? { t: 'line', x1: -6, y1: 0, x2: 0, y2: 0 } : { t: 'line', x1: 0, y1: 0, x2: 6, y2: 0 },
  ],
  props: [],
  spice: { kind: 'port', direction },
}));

/** A part made of parts: a box with its pins outside, and its inner schematic in library/composites. */
function compositeDevice(id: string, name: string, inputs: string[], outputs: string[], searchTerms: string): ComponentDef {
  return {
    id,
    category: 'Logica',
    name,
    tagPrefix: 'U',
    searchTerms: `componente composto ${searchTerms}`,
    ...tableBox(inputs, outputs),
    props: [SUPPLY_PROP],
    spice: { kind: 'logic', gate: 'network', inputs, outputs, vddProp: 'vdd', network: id },
  };
}

const range = (prefix: string, count: number) => Array.from({ length: count }, (_, k) => `${prefix}${k}`);

/** The parts made of parts, with the pins their inner schematics name. */
export const COMPOSITES: ComponentDef[] = [
  compositeDevice('halfadder', 'Half adder', ['A', 'B'], ['S', 'C'], 'half adder addizione riporto bit'),
  compositeDevice('fulladder', 'Full adder', ['A', 'B', 'Cin'], ['S', 'Cout'], 'full adder addizione riporto carry bit'),
  compositeDevice('mux2', 'MUX 2:1', ['D0', 'D1', 'S'], ['Y'], 'multiplexer mux selettore'),
  compositeDevice('mux4', 'MUX 4:1', [...range('D', 4), 'S1', 'S0'], ['Y'], 'multiplexer mux selettore'),
  compositeDevice('mux8', 'MUX 8:1', [...range('D', 8), 'S2', 'S1', 'S0'], ['Y'], 'multiplexer mux selettore'),
  compositeDevice('demux2', 'DEMUX 1:2', ['D', 'S'], range('Y', 2), 'demultiplexer demux distributore 2 uscite'),
  compositeDevice('demux4', 'DEMUX 1:4', ['D', 'S1', 'S0'], range('Y', 4), 'demultiplexer demux distributore 4 uscite decoder'),
  compositeDevice('demux8', 'DEMUX 1:8', ['D', 'S2', 'S1', 'S0'], range('Y', 8), 'demultiplexer demux distributore 8 uscite decoder'),
];

/**
 * A 555 as the books draw it: DIS, THR and TRIG on the left, OUT and CTRL on the right, VCC and RESET
 * above, GND below. The box reaches 40 from the centre on every side.
 */
export const TIMER_EDGE = 40;
const TIMER_TERMINALS = [
  { id: 'GND', x: 0, y: 60 },
  { id: 'TRIG', x: -60, y: 20 },
  { id: 'OUT', x: 60, y: -20 },
  { id: 'RESET', x: 20, y: -60 },
  { id: 'CTRL', x: 60, y: 20 },
  { id: 'THR', x: -60, y: 0 },
  { id: 'DIS', x: -60, y: -20 },
  { id: 'VCC', x: -20, y: -60 },
];

function timerDevice(spec: TimerSpec, searchTerms: string): ComponentDef {
  return {
    id: spec.name.toLowerCase(),
    category: 'Logica',
    name: `Timer ${spec.name}`,
    tagPrefix: 'U',
    searchTerms: `timer 555 astabile monostabile oscillatore temporizzatore ${searchTerms}`,
    terminals: TIMER_TERMINALS,
    symbol: [
      ...TIMER_TERMINALS.map((t): Prim =>
        Math.abs(t.x) > TIMER_EDGE ? { t: 'line', x1: t.x, y1: t.y, x2: Math.sign(t.x) * TIMER_EDGE, y2: t.y } : { t: 'line', x1: t.x, y1: t.y, x2: t.x, y2: Math.sign(t.y) * TIMER_EDGE },
      ),
      { t: 'rect', x: -TIMER_EDGE, y: -TIMER_EDGE, w: 2 * TIMER_EDGE, h: 2 * TIMER_EDGE, fill: 'var(--sch-part-soft)' },
    ],
    props: [],
    spice: { kind: 'timer', gnd: 'GND', trig: 'TRIG', out: 'OUT', reset: 'RESET', ctrl: 'CTRL', thr: 'THR', dis: 'DIS', vcc: 'VCC', spec },
  };
}

const TIMERS = [timerDevice(NE555, 'ne555 bipolare'), timerDevice(TLC555, 'tlc555 cmos')];

const REGULATORS = [
  ...[5, 6, 8, 9, 12, 15, 24].map((v) => regulatorDevice(`78${String(v).padStart(2, '0')}`, v, 1)),
  ...[5, 12, 15].map((v) => regulatorDevice(`79${String(v).padStart(2, '0')}`, v, -1)),
  regulatorDevice('LM317', 1.25, 1, true),
  regulatorDevice('LM337', 1.25, -1, true),
];

/**
 * An analog temperature sensor, generic from the typical values of the datasheets: +Vs on the left,
 * the output on the right, ground below, as on a regulator, whose behaviour it shares.
 */
function sensorDevice(name: string, sensor: SensorSpec, iq: number, range: [number, number]): ComponentDef {
  return {
    id: name.toLowerCase(),
    name: `Sensore ${name}`,
    category: 'Sensori',
    tagPrefix: 'U',
    searchTerms: `sensore temperatura termometro analogico ${name}`,
    terminals: [
      { id: 'vs', x: -40, y: 0 },
      { id: 'out', x: 40, y: 0 },
      { id: 'gnd', x: 0, y: 40 },
    ],
    symbol: [
      ...leads(32),
      { t: 'line', x1: 0, y1: 20, x2: 0, y2: 40 },
      { t: 'rect', x: -32, y: -20, w: 64, h: 40, fill: 'var(--sch-part-soft)' },
      // A small thermometer in the lower left corner, out of the way of the name: the stem and its bulb
      { t: 'line', x1: -23, y1: -1, x2: -23, y2: 9, w: 3 },
      { t: 'circle', cx: -23, cy: 12, r: 4, fill: 'var(--sch-part)' },
    ],
    props: [{ key: 'temp', label: 'Temperatura (°C)', type: 'range', default: '25', min: range[0], max: range[1], step: 1 }],
    spice: { kind: 'regulator', input: 'vs', output: 'out', ref: 'gnd', vNominal: 0, polarity: 1, iq, sensor },
  };
}

/**
 * A geared DC motor from its plate: + on the left, − on the right. The load is a braking torque at the
 * output shaft, from nothing to beyond the stall.
 */
const MOTOR_LETTER: [number, number][] = [[-8, 8], [-8, -8], [0, 2], [8, -8], [8, 8]];

/** The letter M turned back by the rotation of the part, so that it always reads upright. */
function motorLetter(rot: Rotation): string {
  const points = MOTOR_LETTER.map(([x, y]) => {
    let [px, py] = [x, y];
    // A quarter turn back for each quarter the part is turned
    for (let k = 0; k < rot / 90; k++) [px, py] = [py, -px];
    return `${px} ${py}`;
  });
  return `M ${points.join(' L ')}`;
}

function motorDevice(id: string, name: string, plate: MotorPlate, searchTerms: string): ComponentDef {
  const maxLoad = Math.round(plate.stallTorque * 1.3 * 10) / 10;
  return {
    id,
    name,
    category: 'Motori',
    tagPrefix: 'M',
    searchTerms: `motore motoriduttore corrente continua dc riduttore ${searchTerms}`,
    terminals: [
      { id: 'plus', x: -40, y: 0 },
      { id: 'minus', x: 40, y: 0 },
    ],
    symbol: [
      ...leads(20),
      { t: 'circle', cx: 0, cy: 0, r: 20, fill: 'var(--sch-part)' },
      // The letter M, and + beside its terminal
      { t: 'path', d: motorLetter(0) },
      { t: 'path', d: 'M -33 -10 L -27 -10 M -30 -13 L -30 -7' },
    ],
    props: [{ key: 'load', label: 'Carico (kgf·cm)', type: 'range', default: '0', min: 0, max: maxLoad, step: maxLoad > 2 ? 0.1 : 0.05 }],
    spice: { kind: 'motor', plus: 'plus', minus: 'minus', plate, loadProp: 'load' },
  };
}

const MOTORS = [
  // From the datasheet IG220019X00015R: 12 V, 1:19.225. Inductance and inertia are estimated
  motorDevice('motor_ig22', 'Motoriduttore IG22 12 V', { volts: 12, vMax: 13.2, noLoadRpm: 789, noLoadCurrent: 0.2, stallCurrent: 2.4, stallTorque: 2.2, inductance: 2e-3, tauMech: 0.02 }, 'ig22 12v 1:19'),
  // The yellow TT gear motor of the Arduino kits, 1:48: typical values of the sellers, at 6 V
  motorDevice('motor_tt', 'Motoriduttore TT 6 V', { volts: 6, vMax: 6.6, noLoadRpm: 200, noLoadCurrent: 0.17, stallCurrent: 1.5, stallTorque: 0.8, inductance: 1e-3, tauMech: 0.015 }, 'tt giallo arduino 1:48 robot'),
];

const SENSORS = [
  sensorDevice('LM35', { offset: 0, slope: 0.01, tempProp: 'temp', iMax: 10e-3, dropout: 1.5, vMin: 4, vMax: 30, vAbsMax: 35 }, 56e-6, [-55, 150]),
  sensorDevice('TMP36', { offset: 0.5, slope: 0.01, tempProp: 'temp', iMax: 10e-3, dropout: 1, vMin: 2.7, vMax: 5.5, vAbsMax: 7 }, 50e-6, [-40, 125]),
];

DEVICES.push(BRIDGE, CT_TRANSFORMER, ...REGULATORS, ...SENSORS, ...MOTORS, ...LOGIC, DISPLAY7, ...TRUTH_TABLES, ...SWITCHES, POTENTIOMETER, FUSE, LAMP, OPTO, ...RELAYS, ...STEP_RELAYS, SSR_AQG, ARDUINO_UNO, ...PORTS, ...COMPOSITES, ...TIMERS);
for (let count = MIN_BLOCK_PINS; count <= MAX_BLOCK_PINS; count++) DEVICES.push(blockDevice(count));

const byId = new Map(DEVICES.map((d) => [d.id, d]));

export function getDevice(id: string): ComponentDef | undefined {
  return byId.get(id);
}

/** Makes a part known that comes with a circuit rather than with the app, as a block: its id says what it is, so it is never replaced. */
export function registerDevice(def: ComponentDef) {
  if (!byId.has(def.id)) byId.set(def.id, def);
}

export function elementSymbol(def: ComponentDef, element: Element): Prim[] {
  if (def.id === 'multimeter' && def.spice.kind === 'meter') return meterSymbol(element.props[def.spice.modeProp]);
  if (def.spice.kind === 'switch') return switchSymbol(def.spice.switchKind, element.props);
  if (def.spice.kind === 'motor') return def.symbol.map((p, k) => (k === 3 && p.t === 'path' ? { ...p, d: motorLetter(element.rot) } : p));
  if (def.id !== 'vsource') return def.symbol;
  return [...SOURCE_BODY, { t: 'path', d: SOURCE_GLYPHS[sourceShape(element.props)] }];
}

/** Parts that are not the same when mirrored: on the others a mirror would change nothing. */
export const canMirror = (def: ComponentDef | undefined) => def?.spice.kind === 'opamp' || def?.spice.kind === 'bjt' || def?.spice.kind === 'mos' || def?.spice.kind === 'transformer';

/** The full instrument on its side could not be read. */
export const canRotate = (def: ComponentDef | undefined) => def?.id !== 'multimeter';

export const isVoltageSource = (el: Element) => getDevice(el.def)?.spice.kind === 'vsource';

/** First free tag for the prefix: deleting R1 from R1, R2 gives R1 again, never a duplicate R2. */
export function nextTag(prefix: string, elements: Element[]): string {
  const used = new Set(elements.map((e) => e.tag.toUpperCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`.toUpperCase())) n++;
  return `${prefix}${n}`;
}

export function createElement(def: ComponentDef, pos: Pt, rot: Rotation, circuit: Circuit, id: string): Element {
  return {
    id,
    def: def.id,
    x: pos.x,
    y: pos.y,
    rot: canRotate(def) ? rot : 0,
    tag: def.tagPrefix ? nextTag(def.tagPrefix, circuit.elements) : '',
    props: Object.fromEntries(def.props.map((p) => [p.key, p.default])),
  };
}
