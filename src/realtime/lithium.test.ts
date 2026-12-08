import { describe, expect, it } from 'vitest';
import { Circuit } from '../model/types';
import { generateNetlist } from '../netlist/generate';
import { compileCircuit } from './compile';
import { RealtimeEngine } from './engine';
import { getDevice } from '../library/devices';
import { followingValue } from '../library/propOptions';
import { bmsCheck, cellVoltage, lifepo4Spec, lithiumSpec, nextCharge, nominalEnergy, nominalVoltage, packResistance, packVoltage } from './lithium';
import { LiveSimulation } from './liveSimulation';
import { circuitFromNets } from './testCircuits';

describe('the lithium pack', () => {
  it('3S: 12.6 V full, 11.4 V half, 9 V empty', () => {
    const spec = lithiumSpec('3', '2', 'real')!;
    expect(packVoltage(spec, 1)).toBeCloseTo(12.6, 6);
    expect(packVoltage(spec, 0.5)).toBeCloseTo(11.4, 6);
    expect(packVoltage(spec, 0)).toBeCloseTo(9, 6);
    expect(cellVoltage(0.95)).toBeCloseTo(4.14, 6);
  });

  it('3S of 2 Ah: 75 mΩ inside', () => {
    expect(packResistance(lithiumSpec('3', '2', 'real')!)).toBeCloseTo(0.075, 6);
    expect(packResistance(lithiumSpec('1', '10', 'real')!)).toBeCloseTo(0.005, 6);
  });

  it('refuses what it cannot be', () => {
    expect(lithiumSpec('6', '2', 'real')).toBeNull();
    expect(lithiumSpec('3', '12', 'real')).toBeNull();
  });
});

/** A pack on a resistor; the charge read from the engine. */
const packOn = (load: string, props: Record<string, string> = {}): Circuit =>
  circuitFromNets('t', [
    { def: 'lithium', tag: 'B1', nets: ['p', '0'], props: { cells: '1', capacity: '1', pace: 'real', recharge: '0', ...props } },
    { def: 'resistor', tag: 'RL', nets: ['p', '0'], props: { value: load } },
  ]);

const engineOf = (c: Circuit) => {
  const compiled = compileCircuit(c);
  if (!compiled.ok) throw new Error(compiled.errors.join());
  const engine = new RealtimeEngine(compiled.compiled);
  engine.initialize();
  return { engine, b: compiled.compiled.elementIds.indexOf('b1') };
};

describe('the pack running down', () => {
  it('at the pace of the simulation, 2 A for 36 s take 2% of 1 Ah', () => {
    // About 2.1 A at first on 2 Ω, a little less as the voltage falls
    const { engine, b } = engineOf(packOn('2'));
    const current = Math.abs(engine.deviceCurrent(b));
    for (let t = 0; t < 36; t += 0.01) engine.step(0.01);
    const used = 1 - engine.batteryStatus(b)!.charge;
    expect(used).toBeCloseTo((current * 36) / 3600, 3);
  });

  it('an hour a second: with the simulation at 20 ms a second, a second of battery is 180000 of simulation', () => {
    const { engine, b } = engineOf(packOn('4.2', { pace: '3600' }));
    engine.simPerReal = 0.02;
    // 1 A for 1 ms of simulation: 180 s of battery, 1/20 of 1 Ah
    for (let k = 0; k < 10; k++) engine.step(1e-4);
    expect(1 - engine.batteryStatus(b)!.charge).toBeCloseTo(0.05, 2);
  });

  it('opens as empty and gives nothing more; a charge again brings it back full', () => {
    const c = packOn('4.2', { pace: '3600' });
    const sim = new LiveSimulation();
    expect(sim.load(c)).toEqual({ ok: true });
    const { b } = engineOf(c);
    let k = 0;
    // At 0.24 s of simulation a second, 1 Ah at 1 A lasts 1 s of real time: 2400 steps of 1e-4
    for (; k < 100 && !sim.frame()!.batteries[b]!.isCut; k++) sim.advance(100, 1e-4, 1e6);
    expect(sim.frame()!.batteries[b]).toMatchObject({ isCut: true, charge: 0 });
    expect(k).toBeGreaterThan(20);
    expect(k).toBeLessThan(30);
    sim.advance(10, 1e-4, 1e6);
    expect(Math.abs(sim.frame()!.deviceCurrent[b])).toBeLessThan(1e-6);
    // Loaded again without charging: still empty
    expect(sim.load(c)).toEqual({ ok: true });
    sim.advance(10, 1e-4, 1e6);
    expect(sim.frame()!.batteries[b]!.isCut).toBe(true);
    // Charged again
    expect(sim.load(packOn('4.2', { pace: '3600', recharge: '1' }))).toEqual({ ok: true });
    sim.advance(10, 1e-4, 1e6);
    expect(sim.frame()!.batteries[b]!.isCut).toBe(false);
    expect(sim.frame()!.batteries[b]!.charge).toBeGreaterThan(0.99);
  });

  it('charges with a current into it, up to full', () => {
    const spec = lithiumSpec('1', '1', 'real')!;
    // 1 A into it for 36 s: 1% more; never past full
    expect(nextCharge(spec, 0.5, -1, 36, 1)).toBeCloseTo(0.51, 6);
    expect(nextCharge(spec, 0.999, -1, 36, 1)).toBe(1);
  });

  it('goes to ngspice full, behind its resistance', () => {
    const netlist = generateNetlist(packOn('10', { cells: '3', capacity: '2' }), { type: 'tran', step: '1u', stop: '10u' });
    expect(netlist.errors).toEqual([]);
    expect(netlist.text).toMatch(/^VB1 \S+ \S+ DC 12\.6$/m);
    expect(netlist.text).toMatch(/^RIVB1 \S+ \S+ 0\.075$/m);
  });
});

describe('the LiFePO₄ pack', () => {
  const lfp = (voltage = '12.8', capacity = '100', dod = '90') => lifepo4Spec(voltage, capacity, 'real', dod)!;

  it('12.8 V: 13.4 V full at rest, 12.8 V at 20%, 13.2 V at 90%, 10 V empty: flat in between', () => {
    const spec = lfp();
    expect(spec.cells).toBe(4);
    expect(packVoltage(spec, 1)).toBeCloseTo(13.4, 6);
    expect(packVoltage(spec, 0.9)).toBeCloseTo(13.2, 6);
    expect(packVoltage(spec, 0.2)).toBeCloseTo(12.8, 6);
    expect(packVoltage(spec, 0)).toBeCloseTo(10, 6);
    for (let c = 0.2; c <= 0.9; c += 0.05) expect(cellVoltage(c, 'lifepo4')).toBeGreaterThanOrEqual(3.2 - 1e-9);
    for (let c = 0.2; c <= 0.9; c += 0.05) expect(cellVoltage(c, 'lifepo4')).toBeLessThanOrEqual(3.3 + 1e-9);
  });

  it('24 V of 8 cells and 48 V of 16: 20 V and 40 V empty', () => {
    expect(packVoltage(lfp('25.6'), 0)).toBeCloseTo(20, 6);
    expect(packVoltage(lfp('51.2'), 0)).toBeCloseTo(40, 6);
    expect(nominalVoltage(lfp('25.6'))).toBeCloseTo(25.6, 6);
    expect(nominalVoltage(lfp('51.2'))).toBeCloseTo(51.2, 6);
  });

  it('energy as V nominal × Ah: 1.28 kWh for 12.8 V 100 Ah', () => {
    expect(nominalEnergy(lfp())).toBeCloseTo(1280, 6);
    expect(nominalEnergy(lfp('51.2', '280'))).toBeCloseTo(14336, 6);
  });

  it('its BMS: 1C at most, never over 200 A; cut off at the depth of discharge', () => {
    expect(lfp().maxCurrent).toBe(100);
    expect(lfp('12.8', '7').maxCurrent).toBe(7);
    expect(lfp('12.8', '300').maxCurrent).toBe(200);
    expect(lfp().floor).toBeCloseTo(0.1, 9);
    expect(lfp('12.8', '100', '80').floor).toBeCloseTo(0.2, 9);
    expect(lfp('12.8', '100', '100').floor).toBe(0);
  });

  it('a few mΩ inside a large pack, with its BMS', () => {
    expect(packResistance(lfp())).toBeCloseTo(4 * 0.0006 + 0.004, 9);
    expect(packResistance(lfp('12.8', '7'))).toBeCloseTo((4 * 0.06) / 7 + 0.004, 9);
  });

  it('only the capacities sold at each voltage', () => {
    expect(lifepo4Spec('25.6', '7', 'real', '90')).toBeNull();
    expect(lifepo4Spec('51.2', '150', 'real', '90')).toBeNull();
    expect(lifepo4Spec('12', '100', 'real', '90')).toBeNull();
    expect(lifepo4Spec('25.6', '280', 'real', '90')).not.toBeNull();
  });

  it('the menu of capacities follows the voltage, keeping what it can', () => {
    const capacity = getDevice('lifepo4')!.props.find((p) => p.key === 'capacity')!;
    expect(followingValue(capacity, '100', '51.2')).toBe('100');
    expect(followingValue(capacity, '7', '25.6')).toBe('100');
    expect(followingValue(capacity, '150', '51.2')).toBe('100');
    expect(followingValue(capacity, '280', '25.6')).toBe('280');
  });

  it('its BMS opens after a second over its current, at once at three times it, after a second under 2.5 V a cell', () => {
    const spec = lfp('12.8', '7');
    let over = 0;
    let cut = null;
    for (let t = 0; t < 0.99; t += 0.01) ({ overTime: over, cut } = bmsCheck(spec, 10, 12.8, over, 0, 0.01));
    expect(cut).toBeNull();
    for (let t = 0; t < 0.03; t += 0.01) ({ overTime: over, cut } = bmsCheck(spec, 10, 12.8, over, 0, 0.01));
    expect(cut).toBe('overcurrent');
    expect(bmsCheck(spec, 22, 12.8, 0, 0, 1e-4).cut).toBe('overcurrent');
    expect(bmsCheck(spec, -10, 13.4, 0.995, 0, 0.01).cut).toBe('overcurrent');
    expect(bmsCheck(spec, 1, 9.9, 0, 0.995, 0.01).cut).toBe('undervoltage');
    expect(bmsCheck(spec, 1, 9.9, 0, 0.5, 0.01).cut).toBeNull();
    // A pack with no such protection never opens for these
    expect(bmsCheck(lithiumSpec('3', '2', 'real')!, 100, 1, 5, 5, 0.01).cut).toBeNull();
  });
});

const lfpOn = (load: string, props: Record<string, string> = {}): Circuit =>
  circuitFromNets('t', [
    { def: 'lifepo4', tag: 'B1', nets: ['p', '0'], props: { voltage: '12.8', capacity: '7', dod: '90', pace: 'real', recharge: '0', reset: '0', ...props } },
    { def: 'resistor', tag: 'RL', nets: ['p', '0'], props: { value: load } },
  ]);

describe('the LiFePO₄ pack in a circuit', () => {
  it('opens as empty once 90% of it is used, and stays at 10%', () => {
    const sim = new LiveSimulation();
    // About 6.5 A from 7 Ah, an hour a second at 1e-4 s a step: 0.24 s of simulation a real second
    expect(sim.load(lfpOn('2', { pace: '3600' }))).toEqual({ ok: true });
    const { b } = engineOf(lfpOn('2'));
    for (let k = 0; k < 200 && !sim.frame()!.batteries[b]!.isCut; k++) sim.advance(100, 1e-4, 1e6);
    const status = sim.frame()!.batteries[b]!;
    expect(status).toMatchObject({ isCut: true, cause: 'empty' });
    expect(status.charge).toBeCloseTo(0.1, 6);
  });

  it('over its current for a second its BMS opens; reset, it gives again', () => {
    // 7 A at most; about 13 A on 1 Ω
    const sim = new LiveSimulation();
    expect(sim.load(lfpOn('1'))).toEqual({ ok: true });
    const { b } = engineOf(lfpOn('1'));
    sim.advance(90, 0.01, 1e6);
    expect(sim.frame()!.batteries[b]!.isCut).toBe(false);
    sim.advance(20, 0.01, 1e6);
    expect(sim.frame()!.batteries[b]).toMatchObject({ isCut: true, cause: 'overcurrent' });
    expect(Math.abs(sim.frame()!.deviceCurrent[b])).toBeLessThan(1e-3);
    // Reset with the load taken lighter: it gives again, with the charge it had
    const charge = sim.frame()!.batteries[b]!.charge;
    expect(sim.load(lfpOn('10', { reset: '1' }))).toEqual({ ok: true });
    sim.advance(10, 0.01, 1e6);
    expect(sim.frame()!.batteries[b]!.isCut).toBe(false);
    expect(sim.frame()!.batteries[b]!.charge).toBeCloseTo(charge, 3);
  });

  it('a short circuit opens it at once', () => {
    const sim = new LiveSimulation();
    expect(sim.load(lfpOn('0.05'))).toEqual({ ok: true });
    const { b } = engineOf(lfpOn('0.05'));
    sim.advance(2, 1e-4, 1e6);
    expect(sim.frame()!.batteries[b]).toMatchObject({ isCut: true, cause: 'overcurrent' });
  });

  it('goes to ngspice full: 13.4 V behind its resistance', () => {
    const netlist = generateNetlist(lfpOn('10', { capacity: '100' }), { type: 'tran', step: '1u', stop: '10u' });
    expect(netlist.errors).toEqual([]);
    expect(netlist.text).toMatch(/^VB1 \S+ \S+ DC 13\.4$/m);
    expect(netlist.text).toMatch(/^RIVB1 \S+ \S+ 0\.0064$/m);
  });

  it('refuses a capacity not sold at its voltage', () => {
    const compiled = compileCircuit(lfpOn('10', { voltage: '25.6', capacity: '7' }));
    expect(compiled.ok).toBe(false);
  });
});
