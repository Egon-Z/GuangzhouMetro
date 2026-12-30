const { test } = require('node:test');
const assert = require('node:assert/strict');
const { data, read } = require('./helpers/app-harness.cjs');
const lines = data['./data/lines.json'];
const stations = data['./data/stations.json'];
const layouts = data['./data/layouts.json'];

test('换乘站的每条所属线路在全网和单线布局中都经过站心', () => {
    for (const station of stations.filter(s => s.lineIds.length > 1)) {
        for (const id of station.lineIds) {
            for (const layout of [layouts.all, layouts[id]]) {
                const { x, y } = layout.stations[station.id];
                const paths = layout.pathsByLine?.[id] ?? layout.paths;
                assert.ok(paths.flat().some(p => p.x === x && p.y === y), station.name + ' ' + id);
            }
        }
    }
});

test('全网包含19条线路；站点ID与名称不重复', () => {
    assert.equal(lines.length, 19);
    assert.equal(new Set(lines.map(l => l.id)).size, lines.length);
    assert.equal(new Set(stations.map(s => s.id)).size, stations.length);
    assert.equal(new Set(stations.map(s => s.name)).size, stations.length);
});
test('线路引用、站点所属线路和两种布局完整对应', () => {
    for (const line of lines) {
        assert.equal(new Set(line.stationIds).size, line.stationIds.length, line.id);
        for (const id of line.stationIds) {
            assert.ok(stations.find(s => s.id === id)?.lineIds.includes(line.id), `${line.id}/${id}`);
            assert.ok(layouts[line.id].stations[id], `${line.id}/${id} single layout`);
            assert.ok(layouts.all.stations[id], `${id} network layout`);
        }
    }
    for (const station of stations) for (const id of station.lineIds)
        assert.ok(lines.find(l => l.id === id)?.stationIds.includes(station.id), `${station.id}/${id}`);
});
test('所有线路路径和画布尺寸均为有效数字，站点不共用坐标', () => {
    assert.equal(new Set(Object.values(layouts.all.stations).map(p => `${p.x},${p.y}`)).size, stations.length);
    for (const [id, layout] of Object.entries(layouts)) {
        const box = layout.viewBox.split(/\s+/).map(Number);
        assert.equal(box.length, 4, id);
        assert.ok(box.every(Number.isFinite) && box[2] > 0 && box[3] > 0, id);
        const paths = id === 'all' ? Object.values(layout.pathsByLine).flat() : layout.paths;
        for (const points of paths) {
            assert.ok(points.length >= 2, id);
            assert.ok(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), id);
        }
    }
});
test('主支线覆盖全部站点，11号线闭合，12号线全线贯通', () => {
    for (const line of lines) if (line.segments) {
        assert.deepEqual([...new Set(line.segments.flat())].sort(), [...line.stationIds].sort(), line.id);
        assert.equal(layouts[line.id].paths.length, line.segments.length, line.id);
    }
    const ring = lines.find(l => l.id === 'line_11').segments[0];
    assert.equal(ring[0], ring.at(-1));
    const path = layouts.line_11.paths[0];
    assert.deepEqual(path[0], path.at(-1));
    assert.equal(lines.find(l => l.id === 'line_12').stationIds.length, 25);
    assert.equal(layouts.line_12.paths.length, 1);
    assert.equal(lines.find(l => l.id === 'line_13').stationIds.length, 34);
    assert.equal(lines.find(l => l.id === 'line_4').stationIds.length, 24);
});
test('app.js引用的页面ID确实存在，且HTML没有重复ID', () => {
    const ids = [...read('index.html').matchAll(/id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const m of read('app.js').matchAll(/getElementById\("([^"]+)"\)/g)) assert.ok(ids.includes(m[1]), m[1]);
});
