// 出生时刻换算的回归测试：node --test tests/
// 历法库取 www/index.html 引用的同一个文件，保证测的就是线上用的版本。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const www = new URL('../www/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, www), 'utf8');
const libraryUrl = /src="(https:[^"]+\/lunar\.js)"/.exec(read('index.html'))[1];
const library = await (await fetch(libraryUrl)).text();

function load() {
  const window = {}, module = { exports: {} };
  const context = vm.createContext({ window, module, exports: module.exports, Intl, console });
  vm.runInContext(library, context);
  Object.assign(context, module.exports);
  vm.runInContext(read('js/core.js'), context);
  return window.DaoCore;
}
const core = load();
const birth = (date, time, place = {}) => {
  const [year, month, day] = date.split('-').map(Number), [hour, minute] = time.split(':').map(Number);
  return { gender: '乾造', isLunar: false, year, month, day, hour, minute, ...place };
};
const pillars = input => core.computeBazi(input).pillars.map(p => p.gz).join(' ');
const wallClock = ms => new Date(ms).toISOString().slice(11, 16);
const NEW_YORK = { timeZone: 'America/New_York', longitude: -74.006 };
const SINGAPORE = { timeZone: 'Asia/Singapore', longitude: 103.82 };

if (process.env.PRINT_CHART) {
  console.log(JSON.stringify([NEW_YORK, SINGAPORE].map(p => pillars(birth('1990-06-15', '10:30', { ...p, solarTime: true })))));
} else {
  test('the device time zone never changes a chart', () => {
    const charts = ['America/New_York', 'Asia/Singapore', 'Europe/London'].map(TZ =>
      execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ, PRINT_CHART: '1' } }).toString());
    assert.equal(new Set(charts).size, 1);
    assert.deepEqual(JSON.parse(charts[0]), ['庚午 壬午 辛亥 癸巳', '庚午 壬午 辛亥 癸巳']);
  });

  // 太阳中天的钟点取自美国海军天文台 https://aa.usno.navy.mil/api/rstt/oneday ，那一刻真太阳时应为 12:00。
  test('true solar time is noon when the sun crosses the meridian', () => {
    for (const [date, time, timeZone, longitude] of [
      ['1990-06-15', '13:05', 'Asia/Singapore', 103.82],
      ['1988-07-01', '12:58', 'Asia/Shanghai', 121.47],
      ['2026-11-03', '11:40', 'America/New_York', -74.01],
      ['2026-02-11', '12:14', 'Europe/London', 0],
      ['1950-09-01', '12:35', 'Asia/Singapore', 103.82],
    ]) {
      const { local } = core.birthMoment(birth(date, time, { timeZone, longitude, solarTime: true }));
      const noon = Math.floor(local / 864e5) * 864e5 + 432e5;
      assert.ok(Math.abs(local - noon) < 6e4, `${date} ${timeZone}: ${wallClock(local)}`);
    }
  });

  test('historical offsets and daylight saving are applied', () => {
    const offset = (date, timeZone) => core.birthMoment(birth(date, '12:00', { timeZone })).offset / 36e5;
    assert.equal(offset('1988-07-01', 'Asia/Shanghai'), 9);
    assert.equal(offset('1992-07-01', 'Asia/Shanghai'), 8);
    assert.equal(offset('1981-06-01', 'Asia/Singapore'), 7.5);
    assert.equal(offset('1982-06-01', 'Asia/Singapore'), 8);
  });

  test('clock times that repeat or do not exist are reported', () => {
    assert.equal(core.birthMoment(birth('2024-11-03', '01:30', NEW_YORK)).repeated, true);
    assert.equal(core.birthMoment(birth('2024-03-10', '02:30', NEW_YORK)).skipped, true);
  });

  // 立春 2026-02-04 04:02（北京）就是纽约的 02-03 15:02。
  test('year and month pillars change at the instant of the solar term', () => {
    assert.equal(pillars(birth('2026-02-03', '15:01', NEW_YORK)), '乙巳 己丑 戊申 庚申');
    assert.equal(pillars(birth('2026-02-03', '15:03', NEW_YORK)), '丙午 庚寅 戊申 庚申');
    assert.equal(core.computeBaZhai(birth('2026-02-03', '15:03', NEW_YORK)).fengshuiYear, 2026);
  });

  test('births close to a boundary list the other chart', () => {
    const kinds = input => core.birthEdges(input).map(e => e.kind).join();
    assert.equal(kinds(birth('1990-06-15', '10:30')), '');
    assert.equal(kinds(birth('1990-06-15', '10:52')), 'hour');
    assert.equal(kinds(birth('1990-06-15', '23:55')), 'day');
    assert.equal(kinds(birth('2026-02-03', '14:50', NEW_YORK)), 'hour,term');
    assert.equal(kinds(birth('2026-02-03', '14:20')), 'place');
  });

  test('converting twice is the same as converting once', () => {
    const input = birth('1990-06-15', '10:30', { ...NEW_YORK, solarTime: true });
    const once = core.solarAdjustInput(input);
    assert.deepEqual(core.solarAdjustInput(once), once);
    assert.equal(pillars(once), pillars(input));
  });

  test('the almanac dates solar terms by the local calendar', () => {
    const day = new Date(2026, 1, 3, 12), hour = 36e5;
    assert.equal(core.dailyAlmanac(day, -5 * hour).jieQiToday, '立春');
    assert.equal(core.dailyAlmanac(day, 8 * hour).jieQiToday, '');
    assert.equal(core.dailyAlmanac(day, 8 * hour).nextJieQiDate, '2月4日');
  });
}
