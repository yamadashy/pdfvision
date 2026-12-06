import { describe, expect, it } from 'vitest';
import { readRowBars } from '../../src/core/layout/rowBarValues.js';
import type { LayoutLine, TextSpan } from '../../src/types/index.js';
import { filledRect, shapeSet } from '../helpers/vectorShapes.js';

const PITCH = 30;
const GRID_LEFT = 200;
const ROW_TOP = 100;
const ROW_H = 18;
const WEEKS = ['9/7', '9/14', '9/21', '9/28', '10/5', '10/12', '10/19', '10/26'];
const GREEN = '#5aa469';
const RED = '#d64545';

function span(text: string, x: number, y: number, width = text.length * 4): TextSpan {
  return { text, x, y, width, height: 7, fontSize: 7 };
}

function line(text: string, x: number, y: number, width = text.length * 4): LayoutLine {
  return { text, x, y, width, height: 7, fontSize: 7 };
}

/** Week labels centred in their columns above the rows. */
function weekHeader(labels: readonly string[] = WEEKS, at = (i: number) => GRID_LEFT + i * PITCH + PITCH / 2) {
  return labels.map((text, i) => {
    const width = text.length * 4;
    return span(text, at(i) - width / 2, 88, width);
  });
}

/** Task rows, each with a bar covering weeks [first, last] (Monday to Friday of the last). */
function schedule(weeks: Array<[number, number, string]>) {
  // The timescale header is text across the bars' area, as on the page.
  const lines: LayoutLine[] = [line(WEEKS.join(' '), GRID_LEFT, 88, WEEKS.length * PITCH)];
  const bars = weeks.map(([first, last, fill], i) => {
    const y = ROW_TOP + i * ROW_H;
    lines.push(line(`Task ${i + 1}`, 40, y + 5.5), line('10/30/26', 150, y + 5.5));
    const x = GRID_LEFT + first * PITCH + 1;
    return filledRect(x, y + 4, GRID_LEFT + last * PITCH + (PITCH * 5) / 7 - x, 10, fill);
  });
  return { lines, bars };
}

const ROWS: Array<[number, number, string]> = [
  [0, 1, GREEN],
  [1, 3, GREEN],
  [2, 6, RED],
  [4, 5, GREEN],
  [6, 7, GREEN],
];

describe('readRowBars', () => {
  it('reads each bar against the week columns, with its colour and legend name', () => {
    const { lines, bars } = schedule(ROWS);
    const legend = [filledRect(60, 230, 22, 8, GREEN), filledRect(160, 230, 22, 8, RED)];
    const spans = [...weekHeader(), span('On track', 86, 230), span('Late', 186, 230)];
    const [group] = readRowBars(lines, spans, shapeSet([...bars, ...legend]), 612);
    expect(group.bars.map(({ row, start, end, colour, legend: name }) => [row, start, end, colour, name])).toEqual([
      ['Task 1 · 10/30/26', '9/7', '9/14', GREEN, 'On track'],
      ['Task 2 · 10/30/26', '9/14', '9/28', GREEN, 'On track'],
      ['Task 3 · 10/30/26', '9/21', '10/19', RED, 'Late'],
      ['Task 4 · 10/30/26', '10/5', '10/12', GREEN, 'On track'],
      ['Task 5 · 10/30/26', '10/19', '10/26', GREEN, 'On track'],
    ]);
  });

  it('reports only row and colour when the axis labels are unevenly spaced, numeric, or missing', () => {
    const { lines, bars } = schedule(ROWS);
    // Phase names centred over phases of unequal length.
    const uneven = weekHeader(['Plan', 'Build', 'Test', 'Ship'], (i) => GRID_LEFT + [1, 3.5, 6, 7.5][i] * PITCH);
    const numeric = weekHeader(['0', '10', '20', '30', '40', '50', '60', '70']);
    for (const header of [uneven, numeric, []]) {
      const [group] = readRowBars(lines, header, shapeSet(bars), 612);
      expect(group.bars).toHaveLength(5);
      expect(group.bars.every((bar) => bar.start === undefined && bar.end === undefined)).toBe(true);
      expect(group.bars.every((bar) => bar.legend === undefined)).toBe(true);
    }
  });

  it('does not read a legend whose names step evenly under the bars as their axis', () => {
    const { lines, bars } = schedule(ROWS);
    const names = ['Done', 'Active', 'Late', 'Held'];
    const legend = names.map((_, i) => filledRect(GRID_LEFT + i * 60, 200, 8, 8, i === 2 ? RED : '#4a6fa5'));
    const spans = names.map((name, i) => span(name, GRID_LEFT + i * 60 + 12, 200));
    const [group] = readRowBars(lines, spans, shapeSet([...bars, ...legend]), 612);
    expect(group.bars.every((bar) => bar.start === undefined)).toBe(true);
    expect(group.bars[2].legend).toBe('Late');
  });

  it('names no legend for a colour keyed twice under different names', () => {
    const { lines, bars } = schedule(ROWS);
    const legend = [filledRect(60, 230, 22, 8, RED), filledRect(160, 230, 22, 8, RED)];
    const spans = [...weekHeader(), span('Late', 86, 230), span('Blocked', 186, 230)];
    const [group] = readRowBars(lines, spans, shapeSet([...bars, ...legend]), 612);
    expect(group.bars.some((bar) => bar.legend !== undefined)).toBe(false);
  });

  it('reads nothing when the page’s shapes were truncated or no run of bars is found', () => {
    const { lines, bars } = schedule(ROWS);
    expect(readRowBars(lines, weekHeader(), shapeSet(bars, true), 612)).toEqual([]);
    expect(readRowBars(lines, weekHeader(), shapeSet(bars.slice(0, 3)), 612)).toEqual([]);
  });
});
