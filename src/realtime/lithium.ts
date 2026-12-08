/**
 * A lithium pack of cells in series, LiPo or Li-ion: 3.7 V each, 4.2 V full and 3.0 V empty. Its open circuit
 * voltage follows its charge along a typical curve at 0.2C, behind a resistance that falls with its size; a
 * protection (BMS) opens its output when it is empty, until it is charged again. Its charge may run faster than
 * the rest of the circuit: an hour of battery for a second, while a DC circuit stays much as it was.
 *
 * A LiFePO₄ pack of 12.8, 25.6 or 51.2 V is the same, with its own chemistry: 3.2 V a cell, a curve flat between
 * 20% and 90% of the charge, and a BMS that also opens the output past its current, under 2.5 V a cell, and once
 * the usable share of the charge is used.
 */

export type Chemistry = 'lipo' | 'lifepo4';

/** Charge from 0 to 1, and the open circuit voltage of one cell there: a typical LiPo at 0.2C, estimated. */
const CURVE: [charge: number, volts: number][] = [
  [0, 3.0],
  [0.05, 3.45],
  [0.1, 3.58],
  [0.2, 3.67],
  [0.3, 3.72],
  [0.4, 3.76],
  [0.5, 3.8],
  [0.6, 3.85],
  [0.7, 3.91],
  [0.8, 3.98],
  [0.9, 4.08],
  [1, 4.2],
];

/**
 * The same for a LiFePO₄ cell, typical, estimated: 3.35 V at rest once charged, 3.2 to 3.3 V from 20% to
 * 90%, then down fast to 2.5 V.
 */
const LFP_CURVE: [charge: number, volts: number][] = [
  [0, 2.5],
  [0.03, 2.9],
  [0.07, 3.05],
  [0.1, 3.12],
  [0.2, 3.2],
  [0.3, 3.23],
  [0.4, 3.25],
  [0.5, 3.26],
  [0.6, 3.27],
  [0.7, 3.28],
  [0.8, 3.29],
  [0.9, 3.3],
  [0.95, 3.32],
  [0.99, 3.34],
  [1, 3.35],
];

/** The open circuit voltage of one cell at a charge, along the curve of its chemistry. */
export function cellVoltage(charge: number, chemistry: Chemistry = 'lipo'): number {
  const curve = chemistry === 'lifepo4' ? LFP_CURVE : CURVE;
  const c = Math.min(1, Math.max(0, charge));
  const k = curve.findIndex(([at]) => at >= c);
  if (k <= 0) return curve[0][1];
  const [[c0, v0], [c1, v1]] = [curve[k - 1], curve[k]];
  return v0 + ((v1 - v0) * (c - c0)) / (c1 - c0);
}

/** Estimated: about 50 mΩ for a cell of 1 Ah, less for a bigger one, never under 5 mΩ. */
export const cellResistance = (ampHours: number) => Math.max(0.005, 0.05 / ampHours);
/** Estimated: about 0.6 mΩ for a LiFePO₄ cell of 100 Ah, 9 mΩ for one of 7 Ah, never under 0.3 mΩ. */
export const lfpCellResistance = (ampHours: number) => Math.max(3e-4, 0.06 / ampHours);
/** The MOSFETs of the BMS of a LiFePO₄ pack, in series with the cells: estimated. */
export const BMS_RESISTANCE = 0.004;
/** Nominal voltage of a cell. */
export const NOMINAL_CELL: Record<Chemistry, number> = { lipo: 3.7, lifepo4: 3.2 };
/** Under this a LiFePO₄ cell is cut off by its BMS, even with charge left. */
export const LFP_CUT_VOLTS = 2.5;
/** The most a BMS lets through for long: 1C, and never more than this. */
export const LFP_MAX_CURRENT = 200;
/** Over its current or under its voltage for this long, the BMS opens: a starting peak goes through. */
export const BMS_DELAY = 1;
/** This many times its current, it opens at once: a short circuit. */
export const BMS_SHORT = 3;

export const CELL_OPTIONS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n}S, ${(3.7 * n).toFixed(1).replace('.', ',')} V` }));
export const CAPACITY_OPTIONS = ['0.5', '1', '1.5', '2', '2.2', '3', '4', '5', '6', '8', '10'].map((value) => ({ value, label: `${value.replace('.', ',')} Ah` }));
/** Seconds of battery for each real second; real follows the time of the simulation. */
export const PACE_OPTIONS = [
  { value: 'real', label: 'Reale, come la simulazione' },
  { value: '60', label: '1 minuto al secondo' },
  { value: '600', label: '10 minuti al secondo' },
  { value: '3600', label: "1 ora al secondo" },
];

/** The LiFePO₄ packs on the market: their voltage, their cells and the capacities they come in. */
export const LFP_PACKS = [
  { value: '12.8', cells: 4, capacities: ['7', '12', '20', '50', '100', '150', '200', '300'] },
  { value: '25.6', cells: 8, capacities: ['50', '100', '150', '200', '280'] },
  { value: '51.2', cells: 16, capacities: ['50', '100', '200', '280'] },
];
export const LFP_VOLTAGE_OPTIONS = LFP_PACKS.map(({ value, cells }) => ({ value, label: `${value.replace('.', ',')} V (${cells} celle)` }));
/** The capacities of each voltage: the menu follows the voltage chosen. */
export const LFP_CAPACITY_OPTIONS: Record<string, { value: string; label: string }[]> = Object.fromEntries(LFP_PACKS.map(({ value, capacities }) => [value, capacities.map((c) => ({ value: c, label: `${c} Ah` }))]));
export const DOD_OPTIONS = [
  { value: '80', label: '80%' },
  { value: '90', label: '90%, consigliata' },
  { value: '100', label: '100%' },
];

export interface LithiumSpec {
  chemistry: Chemistry;
  cells: number;
  ampHours: number;
  /** Seconds of battery for a real second, or null to follow the simulation. */
  pace: number | null;
  /** The charge where its BMS opens it as empty: 0, or what the usable depth leaves. */
  floor: number;
  /** The current its BMS lets through, either way; null with no such protection. */
  maxCurrent: number | null;
}

const paceOf = (pace: unknown) => {
  const p = Number(pace);
  return pace === 'real' || !Number.isFinite(p) || p <= 0 ? null : p;
};

export function lithiumSpec(cells: unknown, capacity: unknown, pace: unknown): LithiumSpec | null {
  const n = Number(cells);
  const ah = Number(capacity);
  if (!Number.isInteger(n) || n < 1 || n > 5 || !Number.isFinite(ah) || ah <= 0 || ah > 10) return null;
  return { chemistry: 'lipo', cells: n, ampHours: ah, pace: paceOf(pace), floor: 0, maxCurrent: null };
}

/** A LiFePO₄ pack from its voltage, one of its capacities and the depth of discharge it may use, in percent. */
export function lifepo4Spec(voltage: unknown, capacity: unknown, pace: unknown, depth: unknown): LithiumSpec | null {
  const pack = LFP_PACKS.find((p) => p.value === String(voltage));
  const dod = Number(depth);
  if (!pack || !pack.capacities.includes(String(capacity)) || !Number.isFinite(dod) || dod < 50 || dod > 100) return null;
  const ah = Number(capacity);
  return { chemistry: 'lifepo4', cells: pack.cells, ampHours: ah, pace: paceOf(pace), floor: 1 - dod / 100, maxCurrent: Math.min(ah, LFP_MAX_CURRENT) };
}

/** The pack of a part, from its properties as its kind names them. */
export function specOf(s: { chemistry?: Chemistry; cellsProp: string; capacityProp: string; paceProp: string; dodProp?: string }, props: Record<string, unknown>): LithiumSpec | null {
  return s.chemistry === 'lifepo4'
    ? lifepo4Spec(props[s.cellsProp], props[s.capacityProp], props[s.paceProp], s.dodProp ? props[s.dodProp] : '90')
    : lithiumSpec(props[s.cellsProp], props[s.capacityProp], props[s.paceProp]);
}

/** The pack: its open circuit voltage at a charge, and its resistance, with its BMS for a LiFePO₄. */
export const packVoltage = (spec: LithiumSpec, charge: number) => spec.cells * cellVoltage(charge, spec.chemistry);
export const packResistance = (spec: LithiumSpec) => (spec.chemistry === 'lifepo4' ? spec.cells * lfpCellResistance(spec.ampHours) + BMS_RESISTANCE : spec.cells * cellResistance(spec.ampHours));
/** Nominal voltage, and the energy it holds at it: V × Ah. */
export const nominalVoltage = (spec: LithiumSpec) => spec.cells * NOMINAL_CELL[spec.chemistry];
export const nominalEnergy = (spec: LithiumSpec) => nominalVoltage(spec) * spec.ampHours;

/**
 * What its BMS says of a current and of the voltage at its poles, with how long each has been out of bounds
 * before this step: the time out of bounds after it, and whether to open now. Only a pack with such a protection.
 */
export function bmsCheck(spec: LithiumSpec, current: number, volts: number, overTime: number, lowTime: number, h: number): { overTime: number; lowTime: number; cut: CutCause | null } {
  if (spec.maxCurrent === null) return { overTime: 0, lowTime: 0, cut: null };
  const amps = Math.abs(current);
  const over = amps > spec.maxCurrent ? overTime + h : 0;
  const low = volts < spec.cells * LFP_CUT_VOLTS ? lowTime + h : 0;
  const cut = amps > BMS_SHORT * spec.maxCurrent || over >= BMS_DELAY ? 'overcurrent' : low >= BMS_DELAY ? 'undervoltage' : null;
  return { overTime: over, lowTime: low, cut };
}

/**
 * How many seconds of battery pass in a second of simulation: 1 to follow it, else the pace of the battery over
 * how fast the simulation runs against real time.
 */
export const batterySecondsPerSimSecond = (spec: LithiumSpec, simPerReal: number) => (spec.pace === null || simPerReal <= 0 ? 1 : spec.pace / simPerReal);

/** The charge after a step of h seconds of simulation with a current out of the positive pole, from 0 to 1. */
export function nextCharge(spec: LithiumSpec, charge: number, delivered: number, h: number, simPerReal: number): number {
  const used = (delivered * h * batterySecondsPerSimSecond(spec, simPerReal)) / (spec.ampHours * 3600);
  return Math.min(1, Math.max(spec.floor, charge - used));
}

/** Why the BMS opened a pack: empty, too much current, too low a voltage. */
export type CutCause = 'empty' | 'overcurrent' | 'undervoltage';

export interface BatteryStatus {
  /** From 0 to 1. */
  charge: number;
  /** Opened by its protection. */
  isCut: boolean;
  cause: CutCause | null;
  /** Seconds of battery left at the present current, or null when it is not delivering. */
  autonomy: number | null;
}
