const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createApp, data, read } = require('./helpers/app-harness.cjs');
const VISITED = 'guangzhouMetroVisited';
const RECORDS = 'guangzhouMetroRecords';

test('首页卡片联动日期修改、收藏和撤销，不受日历翻月影响', async () => {
    const app = await createApp(), g = app.get, id = app.station('体育西路').id;
    const total = Number(g('home-total').textContent);
    assert.equal(Number(g('home-remaining').textContent), total);
    await app.group(id).click();
    await g('favorite-record').click();
    assert.equal(Number(g('home-month').textContent), 1);
    assert.equal(Number(g('home-stars').textContent), 1);
    assert.equal(Number(g('home-remaining').textContent), total-1);
    await g('prev-month').click();
    assert.equal(Number(g('home-month').textContent), 1);
    g('record-date').value = '2001-01-01';
    await g('save-record').click();
    assert.equal(Number(g('home-month').textContent), 0);
    await g('map-undo').click();
    assert.equal(Number(g('home-stars').textContent), 1);
    assert.equal(Number(g('home-remaining').textContent), total);
});

test('首页卡片直达本月日历、我的收藏、未打卡筛选', async () => {
    const app = await createApp(), g = app.get;
    await g('prev-month').click();
    const go = hash => app.evaluate("globalThis.location = {hash:'#"+hash+"'}; switchView()");
    go('this-month');
    assert.equal(app.evaluate('month'),app.evaluate('getLocalDate().slice(0,7)'));
    assert.ok(g('calendar-panel').scrolledIntoView);
    go('my-stars');
    assert.ok(g('favorites-panel').scrolledIntoView);
    go('remaining');
    assert.equal(g('station-filter').value, 'unvisited');
    assert.equal(g('nav-map').getAttribute('aria-current'), 'page');
    assert.ok(g('view-map').classList.contains('arriving'));
    assert.deepEqual(saved(app), []);
});

test('默认跟随系统，明确指定的明暗偏好覆盖系统设置', async () => {
    const app = await createApp(), g = app.get;
    const dark = () => g('page').classList.contains('dark');
    assert.equal(g('theme-auto').getAttribute('aria-pressed'),'true');
    app.evaluate('applyTheme(true)');
    assert.ok(dark());
    await g('theme-light').click();
    app.evaluate('applyTheme(true)');
    assert.ok(!dark());
    await g('theme').click();
    app.evaluate('applyTheme(false)');
    assert.ok(dark());
    await g('theme-auto').click();
    assert.equal(app.storage.getItem('metroTheme'),'system');
    assert.ok(!dark());
    assert.notEqual(app.evaluate('nightColor("#0C1335")'),'#0C1335');
    assert.equal(app.evaluate('nightColor("#FCD600")'),'#FCD600');
});

test('独立入口整线批量打卡，撤销只移除本批新增站点并保留收藏', async () => {
    const app = await createApp(), g = app.get, id = app.station('坑口').id;
    await app.importBackup({...backup([id],{[id]:{date:'2026-01-10',note:'保留'}}),favorites:[id]});
    await g('bulk-toggle').click();
    g('bulk-mode').value = 'line';
    await g('bulk-mode').fire('change');
    g('bulk-line').value = 'line_1';
    await g('bulk-line').fire('change');
    assert.equal(g('batch-list').children.length,16);
    await g('batch-confirm').click();
    assert.equal(saved(app).length,16);
    app.storage.failNextKey = RECORDS;
    await g('map-undo').click();
    assert.equal(saved(app).length,16);
    await g('history-undo').click();
    assert.deepEqual(saved(app),[id]);
    assert.equal(record(app)[id].note,'保留');
    assert.ok(app.group(id).classList.contains('starred'));
    assert.equal(g('map-undo').hidden,true);
});

test('手动多选默认不选中，跨搜索保留选择，单站撤销和取消后恢复备注', async () => {
    const app = await createApp(), g = app.get;
    await g('bulk-toggle').click();
    g('bulk-mode').value = 'manual';
    await g('bulk-mode').fire('change');
    assert.ok(g('batch-confirm').disabled);
    for (const name of ['广州南站','芳村']) {
        g('bulk-search').value = name;
        await g('bulk-search').fire('input');
        const row = g('batch-list').children.find(r=> !r.hidden && r.children[1].textContent === name);
        row.children[0].checked = true;
        await row.children[0].fire('change');
    }
    await g('batch-confirm').click();
    assert.equal(saved(app).length,2);
    const id = app.station('坑口').id;
    await app.group(id).click();
    await g('close-record').click();
    await g('map-undo').click();
    assert.ok(!saved(app).includes(id));
    const old = app.station('芳村').id;
    await app.group(old).click();
    g('record-note').value = '测试';
    await g('save-record').click();
    await app.group(old).click();
    await g('cancel-visit').click();
    await g('map-undo').click();
    assert.equal(record(app)[old].note,'测试');
});

test('右键快捷菜单设置起终点和收藏，筛选与高亮不改变打卡', async () => {
    const app = await createApp(), g = app.get;
    const a = app.group(app.station('坑口').id), b = app.group(app.station('广州南站').id);
    await a.fire('contextmenu');
    assert.ok(g('station-actions').open);
    await g('action-star').click();
    assert.ok(a.classList.contains('starred'));
    g('station-filter').value = 'favorite';
    await g('station-filter').fire('change');
    assert.ok(!a.classList.contains('filtered-out'));
    assert.ok(b.classList.contains('filtered-out'));
    await g('filter-clear').click();
    await g('map-line-legend').children[0].click();
    assert.ok(b.classList.contains('dimmed'));
    assert.ok(!a.classList.contains('dimmed'));
    await g('highlight-clear').click();
    assert.ok(!b.classList.contains('dimmed'));
    await a.fire('contextmenu');
    await g('action-start').click();
    await b.fire('contextmenu');
    await g('action-end').click();
    assert.equal(g('origin').value,'坑口');
    assert.equal(g('destination').value,'广州南站');
    assert.deepEqual(saved(app),[]);
});

test('站点长按只开快捷菜单，拖动或松手后不误触，线路点击与拖动区分', async () => {
    const app = await createApp(), svg = app.get('metro-map'), menu = app.get('station-actions');
    app.evaluate('let later; setTimeout = fn => { later = fn; }');
    const touch = {target:app.group(app.station('坑口').id), pointerId:5, pointerType:'touch', clientX:100,clientY:80};
    await svg.fire('pointerdown',touch);
    await svg.fire('pointermove',{...touch,clientX:140});
    app.evaluate('later()');
    assert.ok(!menu.open);
    await svg.fire('pointerup',touch);
    await svg.fire('pointerdown',touch);
    await svg.fire('pointerup',touch);
    app.evaluate('later()');
    assert.ok(!menu.open);
    await svg.fire('pointerdown',touch);
    app.evaluate('later()');
    assert.ok(menu.open);
    await svg.fire('pointerup',touch);
    await app.get('action-close').click();
    await touch.target.fire('click',{detail:1});
    assert.deepEqual(saved(app),[]);
    const path = svg.querySelector('.metro-line');
    const mouse = {target:path, button:0,pointerId:9,pointerType:'mouse',clientX:60,clientY:40};
    const release = () => svg.fire('pointerup',{...mouse,type:'pointerup'});
    await svg.fire('pointerdown',mouse);
    await svg.fire('pointermove',{...mouse,clientX:110});
    await release();
    assert.ok(app.get('highlight-clear').hidden);
    await svg.fire('pointerdown',mouse);
    await release();
    assert.ok(path.classList.contains('emphasized'));
    await svg.fire('pointerdown',mouse);
    await release();
    assert.ok(!path.classList.contains('emphasized'));
});

test('默认单选，点击重叠段选中两线，双色并排，切回独立路段只选一条', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const tap = async target => {
        const mouse = {target, button:0, pointerType:'mouse', pointerId:3, clientX:45, clientY:80};
        await svg.fire('pointerdown', mouse);
        await svg.fire('pointerup', {...mouse,type:'pointerup'});
    };
    const runs = svg.querySelectorAll('.shared-hit');
    assert.deepEqual(runs.map(r=>r.getAttribute('data-track')).sort(),
        ['line_1,line_3','line_3,line_22','line_8,line_gf']);
    for (const run of runs) {
        await tap(run);
        const ids = run.getAttribute('data-track').split(',');
        assert.equal(app.get('picked-lines').children.length,2);
        const lanes = svg.querySelectorAll('.shared-lane').slice(1);
        assert.deepEqual(lanes.map(l=>l.getAttribute('stroke')), ids.map(id =>
            data['./data/lines.json'].find(line => line.id === id).color));
        assert.notEqual(lanes[0].getAttribute('y1'),lanes[1].getAttribute('y1'));
        await tap(svg.querySelectorAll('.metro-line').find(p=>p.getAttribute('data-track')===ids[0]));
        assert.equal(app.get('picked-lines').children.length,1);
        assert.equal(svg.querySelectorAll('.shared-lane').length,0);
        await tap(svg);
        assert.ok(app.get('picked-bar').hidden);
    }
});

test('多选可追加共线段、标签移除、切换单选和清除全部，不限制线路数', async () => {
    const app = await createApp(), g = app.get;
    const legend = g('map-line-legend').children, chips = g('picked-lines');
    await g('pick-many').click();
    await g('lines-toggle').click();
    await legend[4].click();
    assert.equal(g('lines-panel').hidden,false);
    app.evaluate('highlightLine("line_1,line_3")');
    app.evaluate('highlightLine("line_1,line_3")');
    assert.equal(chips.children.length,3);
    await chips.children[1].click();
    assert.equal(chips.children.length,2);
    assert.equal(legend[0].getAttribute('aria-pressed'),'false');
    await legend[4].click();
    assert.equal(chips.children.length,1);
    await g('highlight-clear').click();
    for (const line of legend) await line.click();
    assert.equal(chips.children.length,19);
    await g('pick-one').click();
    assert.equal(chips.children.length,1);
    assert.equal(legend.at(-1).getAttribute('aria-pressed'),'true');
    await g('highlight-clear').click();
    assert.ok(g('picked-bar').hidden);
    assert.deepEqual(saved(app),[]);
});

test('重叠识别区分普通交点、共用端点和三线局部重合', async () => {
    const app = await createApp();
    const result = app.evaluate(`findSharedRuns([
        {id:'a',points:[{x:0,y:0},{x:160,y:0}]},
        {id:'b',points:[{x:140,y:0},{x:20,y:0}]},
        {id:'c',points:[{x:60,y:0},{x:100,y:0}]},
        {id:'d',points:[{x:80,y:-60},{x:80,y:60}]},
        {id:'e',points:[{x:160,y:0},{x:220,y:0}]}
    ]).map(r=>r.ids.join()).join('|')`);
    assert.equal(result, 'a,b|a,b,c|a,b');
});

test('共线段高亮在所有描边上方、站点下方，切换线路和清除后不残留', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const layer = svg.querySelector('.map-layer');
    const top = layer.querySelector('.highlight-layer');
    const tracks = layer.querySelectorAll('.metro-line');
    const rank = node => layer.children.indexOf(node);
    assert.equal(top.getAttribute('pointer-events'), 'none');
    for (const selector of ['.metro-line', '.metro-line-separation', '.progress-section']) {
        assert.ok(layer.querySelectorAll(selector).every(item => rank(item) < rank(top)));
    }
    assert.ok(rank(top) < rank(layer.querySelector('.station-group')));
    const lines = app.evaluate('allLines');
    const legend = app.get('map-line-legend');
    for (const [index, line] of lines.entries()) {
        await legend.children[index].click();
        const paths = tracks.filter(p => p.getAttribute('data-track') === line.id);
        assert.ok(paths.length);
        assert.deepEqual(top.children.map(p => p.getAttribute('d')), paths.map(p => p.getAttribute('d')));
        assert.ok(top.children.every(p => p.getAttribute('stroke') === line.color));
        if (['line_1','line_3'].includes(line.id)) {
            // 体育西路以东的重叠段，两条线都必须用自己的颜色完整绘制。
            assert.ok(top.children.some(p => p.getAttribute('d').includes('4668 2529')));
        }
    }
    await app.get('highlight-clear').click();
    assert.equal(top.children.length, 0);
    assert.equal(layer.querySelectorAll('.metro-line').length, tracks.length);
});

test('点击画布或轻触居中留白取消高亮，保留筛选和规划路线', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const path = svg.querySelector('.metro-line');
    const filter = app.get('station-filter');
    filter.value = 'unvisited';
    await filter.fire('change');
    const mouse = {button:0, pointerId:1, pointerType:'mouse', clientX:30, clientY:50};
    const tap = async (target, event) => {
        await target.fire('pointerdown', event);
        await target.fire('pointerup', {...event, type:'pointerup'});
    };
    for (const surface of [svg, svg.parentElement]) {
        await tap(svg, {...mouse, target:path});
        assert.ok(path.classList.contains('emphasized'));
        await tap(surface, {...mouse, pointerType:surface === svg ? 'mouse' : 'touch'});
        assert.ok(!path.classList.contains('emphasized'));
        assert.ok(app.get('highlight-clear').hidden);
        assert.equal(filter.value, 'unvisited');
    }
    await planBatch(app, '坑口', '黄沙');
    await tap(svg, mouse);
    assert.equal(app.get('clear-route').hidden, false);
    assert.ok(app.get('itinerary').children.length);
});

test('拖动、双指缩放、取消手势和点击站点均不清除线路高亮', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    await app.get('map-line-legend').children[0].click();
    const touch = {button:0,pointerId:1,pointerType:'touch',clientX:20,clientY:20};
    const second = {...touch, pointerId:2,clientX:70,isPrimary:false};
    const up = e => svg.fire('pointerup',{...e,type:'pointerup'});
    await svg.fire('pointerdown',touch);
    await svg.fire('pointermove',{...touch,clientX:42});
    await up(touch);
    await svg.fire('pointerdown',touch);
    await svg.fire('pointerdown',second);
    await svg.fire('pointermove',{...second,clientX:90});
    await up(second);
    await up(touch);
    await svg.fire('pointerdown',touch);
    await svg.fire('pointercancel',{...touch,type:'pointercancel'});
    const station = {...touch, target:app.group(app.station('坑口').id),pointerType:'mouse'};
    await svg.fire('pointerdown',station);
    await up(station);
    assert.equal(app.get('highlight-clear').hidden,false);
});

test('鼠标悬停只预览站点信息，移开或缩放后关闭，触屏不弹出', async () => {
    const app = await createApp(), g = app.get, station = app.station('体育西路');
    const group = app.group(station.id), tip = g('station-tip');
    const mouse = {pointerType:'mouse', clientX:880,clientY:580};
    await group.fire('pointerenter', mouse);
    assert.equal(tip.hidden, false);
    assert.equal(g('tip-name').textContent, station.name);
    assert.equal(g('tip-lines').children.length, station.lineIds.length);
    assert.match(g('tip-state').textContent, /未打卡/);
    assert.deepEqual(saved(app), []);
    await group.fire('pointerleave');
    await group.fire('pointerenter', {pointerType:'touch'});
    assert.equal(tip.hidden, true);
    await app.importBackup({...backup([station.id],{[station.id]:{date:'2026-11-12',note:''}}),favorites:[station.id]});
    await group.fire('pointerenter', mouse);
    assert.match(g('tip-state').textContent, /已打卡.*2026-11-12.*已收藏/);
    await g('map-zoom-in').click();
    assert.equal(tip.hidden,true);
});

test('双击站点定位保留高亮和筛选，单击只打卡一次，右键取消待执行的单击', async () => {
    const app = await createApp(), g = app.get, svg = g('metro-map');
    const station = app.station('坑口'), group = app.group(station.id);
    app.evaluate('let jobs = []; setTimeout = fn => jobs.push(fn)');
    const flush = () => app.evaluate('jobs.splice(0).forEach(fn => fn())');
    await g('map-line-legend').children[0].click();
    g('station-filter').value = 'unvisited';
    await g('station-filter').fire('change');
    await group.fire('click',{detail:1});
    assert.deepEqual(saved(app), []);
    await svg.fire('pointerdown',{target:group, pointerType:'mouse',button:0});
    flush();
    await group.fire('click',{detail:2});
    flush();
    assert.ok(group.focused && group.classList.contains('search-highlight'));
    assert.ok(!g('station-record-dialog').open);
    assert.deepEqual(saved(app), []);
    assert.equal(g('station-filter').value,'unvisited');
    assert.equal(g('picked-lines').children.length,1);
    await group.fire('click',{detail:1});
    await group.fire('contextmenu');
    flush();
    assert.deepEqual(saved(app), []);
    await g('action-close').click();
    app.evaluate('suppressTapUntil = 0');
    await group.fire('click',{detail:1});
    flush();
    assert.deepEqual(saved(app), [station.id]);
    assert.ok(g('station-record-dialog').open);
});

test('地图双击按点击位置放大，距离过远不触发，达到上限后停止', async () => {
    const app = await createApp(), svg = app.get('metro-map'), box = svg.parentElement;
    const clickAt = x => box.fire('click',{target:svg, detail:1, clientX:x, clientY:360});
    const width = () => svg.getBoundingClientRect().width;
    const initial = width();
    await clickAt(20);
    await clickAt(610);
    assert.equal(width(),initial);
    await clickAt(610);
    assert.equal(width(),initial*2);
    assert.ok(box.scrollLeft > 0);
    for (let i=0;i<16;i++) await clickAt(610);
    assert.equal(width(),app.evaluate('getMapZoomLimits().maximum'));
    await app.get('fullscreen').click();
    assert.equal(app.get('fullscreen').getAttribute('aria-label'),'退出全屏');
    await app.get('fullscreen').click();
    assert.equal(app.get('fullscreen').getAttribute('aria-label'),'全屏');
});

async function planBatch(app, from, to) {
    app.get('origin').value = from;
    app.get('destination').value = to;
    await app.get('journey').fire('submit');
    return app.get('batch-list').children.map(row => row.children[0]);
}

test('批量打卡可排除沿途站，保留原备注和日期，改路线后清空选择', async () => {
    const app = await createApp(), id = app.station('坑口').id;
    const old = { date: '2026-01-12', note: '保留' };
    await app.importBackup(backup([id], {[id]:old}));
    const boxes = await planBatch(app, '坑口', '黄沙');
    assert.equal(boxes.length, 4);
    assert.ok(boxes[0].disabled);
    boxes[1].checked = false;
    await boxes[1].fire('change');
    assert.match(app.get('batch-confirm').textContent, /2 站/);
    app.get('batch-date').value = '2026-06-08';
    await app.get('batch-confirm').click();
    assert.deepEqual(record(app)[id], old);
    assert.equal(record(app)[app.station('芳村').id].date, '2026-06-08');
    assert.ok(!saved(app).includes(app.station('花地湾').id));
    assert.equal(saved(app).length, 3);
    assert.equal(app.get('day-count').textContent, '2 天 · 3 站');
    assert.deepEqual(app.get('station-record-list').children.map(row =>
        row.querySelector('.station-record-name').textContent), ['芳村','黄沙','坑口']);
    await app.get('journey').fire('input');
    assert.ok(app.get('batch').hidden);
});

test('停用站不打卡，写入失败可重试，重复确认不重复计数', async () => {
    const app = await createApp();
    assert.equal((await planBatch(app, '机场北', '高增')).length, 2);
    app.storage.failNextKey = RECORDS;
    await app.get('batch-confirm').click();
    assert.deepEqual(saved(app), []);
    assert.match(app.get('batch-status').textContent, /未保存/);
    await app.get('batch-confirm').click();
    await app.get('batch-confirm').click();
    assert.deepEqual(saved(app), ['机场北','高增'].map(name => app.station(name).id));
});

test('地图搜索收藏不打卡，备份合并收藏，取消收藏不影响记录', async () => {
    const app = await createApp(), id = app.station('芳村').id;
    await app.search('芳村');
    await app.get('favorite-map').click();
    assert.deepEqual(saved(app), []);
    await app.get('export-records').click();
    const data = JSON.parse(await app.blobs[0].text());
    assert.deepEqual(data.favorites, [id]);
    const other = await createApp();
    await other.importBackup(data);
    await other.importBackup(backup([id]));
    assert.equal(other.get('favorites').children.length, 1);
    await other.get('favorites').children[0].children[1].click();
    assert.equal(other.get('favorites').children.length, 0);
    assert.deepEqual(saved(other), [id]);
});

test('时间轴按日期倒序，默认五天，展开和收起，修改日期重新分组', async () => {
    const app = await createApp();
    const ids = ['西塱','坑口','花地湾','芳村','黄沙','长寿路'].map(name => app.station(name).id);
    await app.importBackup(backup(ids, Object.fromEntries(ids.map((id,i) => [id,{date:'2026-06-0'+(i+1),note:''}]))));
    const list = app.get('station-record-list');
    assert.equal(list.children.length, 5);
    await app.get('more-days').click();
    assert.equal(list.children.length, 6);
    await app.get('more-days').click();
    assert.equal(list.children.length, 5);
    await list.children[0].click();
    assert.equal(app.get('record-date').value, '2026-06-06');
    app.get('record-date').value = '2026-06-05';
    await app.get('save-record').click();
    assert.equal(app.get('day-count').textContent, '5 天 · 6 站');
    assert.ok(app.get('more-days').hidden);
});

test('路线偏好和高亮同步，退出恢复足迹，不写入打卡', async () => {
    const app = await createApp();
    app.get('origin').value = '公园前';
    app.get('destination').value = '广州南站';
    const lit = () => app.get('metro-map').querySelectorAll('.progress-section')
        .filter(p => p.getAttribute('display') === 'inline').length;
    await app.get('journey').fire('submit');
    assert.match(app.get('itinerary').children[0].textContent, /12 站 · 直达/);
    assert.equal(lit(), 12);
    app.get('preference').value = 'stops';
    await app.get('journey').fire('submit');
    assert.match(app.get('itinerary').children[0].textContent, /10 站 · 换乘 1 次/);
    assert.equal(lit(), 10);
    await app.get('clear-route').click();
    assert.equal(lit(), 0);
    assert.equal(app.storage.values.has(VISITED), false);
});

test('环线可过首尾，12号线贯通，支线标明衔接，停用站不可选', async () => {
    const app = await createApp();
    const plan = async (a,b) => {
        app.get('origin').value = a;
        app.get('destination').value = b;
        await app.get('journey').fire('submit');
        return app.get('itinerary').children[0]?.textContent || app.get('itinerary').textContent;
    };
    assert.match(await plan('大塘','龙潭'), /1 站 · 直达/);
    assert.match(await plan('广州体育馆','二沙岛'), /8 站 · 直达/);
    assert.match(await plan('纪念堂','冼村'), /6 站 · 直达/);
    assert.match(await plan('新造','石碁'), /2 站 · 直达/);
    assert.match(await plan('淘金','建设六马路'), /0 站 · 站内步行/);
    assert.match(await plan('建设六马路','淘金'), /0 站 · 站内步行/);
    assert.match(await plan('太平','红卫'), /换乘 1 次/);
    assert.match(await plan('机场南','机场北'), /停用/);
    assert.match(await plan('机场北','高增'), /1 站 · 直达/);
});

test('双指张合与按钮共用缩放边界，结束手势不误触打卡，全屏可退出', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const touch = (type, pointerId, clientX) => svg.fire(type,{pointerType:'touch',pointerId,clientX,clientY:200});
    await app.get('fullscreen').click();
    const width = svg.getBoundingClientRect().width;
    await touch('pointerdown',1,200);
    await touch('pointerdown',2,300);
    await touch('pointermove',2,400);
    assert.equal(svg.getBoundingClientRect().width,width * 2);
    await touch('pointermove',2,260);
    assert.equal(svg.getBoundingClientRect().width,width);
    await touch('pointerup',1,200);
    await touch('pointercancel',2,260);
    await app.group('xilang').fire('click',{detail:1});
    assert.ok(!app.get('station-record-dialog').open);
    await app.get('fullscreen').click();
    assert.equal(app.get('fullscreen').getAttribute('aria-pressed'),'false');
});

test('日历按日期去重统计换乘站，支持闰日、跨年和修改记录日期', async () => {
    const app = await createApp({storage:{
        [VISITED]: JSON.stringify(['xilang','kengkou']),
        [RECORDS]: JSON.stringify({xilang:{date:'2024-02-29',note:''},kengkou:{date:'2024-02-29',note:''}})
    }});
    await app.get('months').children[0].click();
    assert.equal(app.get('calendar').children.length, 29);
    await app.get('calendar').children[28].click();
    assert.match(app.get('day-info').textContent,/2 站.*西塱、坑口/);
    await app.group('xilang').click();
    app.get('record-date').value = '2023-12-31';
    await app.get('save-record').click();
    assert.match(app.get('month-title').textContent,/新增 1 站/);
    assert.doesNotMatch(app.get('day-info').textContent,/西塱/);
    await app.get('prev-month').click();
    await app.get('prev-month').click();
    assert.match(app.get('month-title').textContent,/2023 年 12 月 · 新增 1 站/);
});

test('排名按比例排序，可恢复原顺序，深色偏好重载后保留', async () => {
    const app = await createApp({storage:{[VISITED]:JSON.stringify(['xilang'])}});
    const first = () => app.get('line-statistics').children[0].children[0].children[0].textContent;
    assert.match(first(), /22号线/);
    assert.equal(app.get('completion-rate').textContent, '0.3%');
    await app.get('rank-order').click();
    assert.equal(first(), '1号线');
    await app.get('theme').click();
    const again = await createApp({storage:Object.fromEntries(app.storage.values)});
    assert.ok(again.get('page').classList.contains('dark'));
});

test('隔站不点亮，补齐中间站亮两段，切换足迹和取消打卡即时更新', async () => {
    const app = await createApp();
    const lit = () => app.get('metro-map').querySelectorAll('.progress-section')
        .filter(p => p.getAttribute('display') === 'inline').length;
    for (const name of ['西塱','花地湾','坑口']) {
        await app.group(app.station(name).id).click();
        await app.get('close-record').click();
        assert.equal(lit(), name === '坑口' ? 2 : 0);
    }
    await app.get('route-progress').click();
    assert.equal(lit(), 0);
    await app.get('route-progress').click();
    assert.equal(lit(), 2);
    await app.group(app.station('坑口').id).click();
    await app.get('cancel-visit').click();
    assert.equal(lit(), 0);
});

test('全量打卡覆盖所有区间，环线闭合且12号线全线贯通', async () => {
    const ids = data['./data/stations.json'].map(s => s.id);
    const app = await createApp({storage:{[VISITED]:JSON.stringify(ids)}});
    assert.match(app.get('route-summary').textContent, /408 \/ 408/);
    await app.single('line_11');
    assert.match(app.get('route-summary').textContent, /30 \/ 30/);
    await app.single('line_12');
    assert.match(app.get('route-summary').textContent, /24 \/ 24/);
});
const backup = (visited = [], records = {}) => ({ format: 'guangzhou-metro-backup', version: 1, visited, records });

test('全图分级显示编号和换乘站，搜索后恢复详细标注，单线路不残留编号', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const badges = () => svg.querySelectorAll('.route-number');
    assert.ok(badges().length > 0);
    assert.ok(svg.querySelectorAll('.hub-name').length > 0);
    await app.search('体育西路');
    assert.equal(badges().length, 0);
    assert.equal(svg.classList.contains('compact-map'), false);
    await app.get('map-fit').click();
    assert.ok(badges().length > 0);
    await app.single('line_3');
    assert.equal(badges().length, 0);
});

test('线路图例完整显示19条线路并采用对应颜色，切换模式不重复生成', async () => {
    const app = await createApp();
    const lines = app.evaluate('allLines');
    const legend = app.get('map-line-legend');
    assert.equal(legend.children.length, lines.length);
    lines.forEach((line, index) => {
        assert.equal(legend.children[index].style['--legend-color'], line.color);
        assert.equal(legend.children[index].children[1].textContent, line.name);
    });
    await app.single('line_3');
    assert.equal(legend.children.length, 19);
});

test('总览使用细线，清晰站名加粗且交叉间隔窄于旧版，恢复全图后同步还原', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const overview = parseFloat(svg.style['--route-width']);
    const separation = parseFloat(svg.style['--route-separation-width']);
    assert.ok(overview >= 1.35 && overview < 2);
    assert.ok(separation > overview && separation < 3);
    await app.get('map-readable').click();
    assert.equal(parseFloat(svg.style['--route-width']), 4);
    assert.ok(parseFloat(svg.style['--route-separation-width']) < 8);
    await app.get('map-fit').click();
    assert.equal(parseFloat(svg.style['--route-width']), overview);
    assert.equal(parseFloat(svg.style['--route-separation-width']), separation);
});
const saved = app => JSON.parse(app.storage.getItem(VISITED) || '[]');
const record = app => JSON.parse(app.storage.getItem(RECORDS) || '{}');
const status = app => app.get('backup-status').textContent;

test('默认总览每个换乘站只绘制一次，总数统计去重', async () => {
    const app = await createApp();
    assert.equal(app.get('metro-map').querySelectorAll('.station-group').length, data['./data/stations.json'].length);
    assert.equal(Number(app.get('total-count').textContent), data['./data/stations.json'].filter(s => s.status !== 'temporarily_closed').length);
    assert.equal(app.get('current-line-title').textContent, '全部线路');
    assert.equal(app.get('line-select').disabled, true);
    const box = app.get('metro-map').viewBox.baseVal;
    const width = parseFloat(app.get('metro-map').style.width);
    assert.ok(width <= 876 && width * box.height / box.width <= 576.001, 'initial whole map fits both dimensions');
});
test('默认显示5条进度，展开全部，更新后保持状态，再收起', async () => {
    const app = await createApp();
    const list = app.get('line-statistics'), toggle = app.get('toggle-line-statistics');
    assert.equal(list.children.length, 5);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await toggle.click();
    assert.equal(list.children.length, 19);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    await app.group(app.station('西塱').id).click();
    assert.equal(list.children.length, 19);
    await toggle.click();
    assert.equal(list.children.length, 5);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});
test('19条单线均可绘制，标题和总站数跟随切换', async () => {
    const app = await createApp();
    for (const line of data['./data/lines.json']) {
        await app.single(line.id);
        assert.equal(app.get('current-line-title').textContent, line.name);
        assert.equal(Number(app.get('total-count').textContent), line.stationIds.filter(id => data['./data/stations.json'].find(s => s.id === id).status !== 'temporarily_closed').length);
        assert.equal(app.get('metro-map').querySelectorAll('.station-group').length, line.stationIds.length);
    }
});
test('点击未打卡站点会保存记录、更新标记并打开弹窗', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    await app.group(id).click();
    assert.deepEqual(saved(app), [id]);
    assert.match(record(app)[id].date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(app.group(id).getAttribute('aria-pressed'), 'true');
    assert.ok(app.group(id).querySelector('.station-marker').classList.contains('visited'));
    assert.equal(app.get('station-record-dialog').open, true);
    assert.equal(Number(app.get('visited-count').textContent), 1);
});
test('再次点击已打卡站点不会重复计数', async () => {
    const app = await createApp(), id = app.station('公园前').id;
    await app.group(id).click(); await app.get('close-record').click(); await app.group(id).click();
    assert.deepEqual(saved(app), [id]);
    assert.equal(Number(app.get('visited-count').textContent), 1);
});
test('保存日期和备注会去除两端空白，并在重新加载时恢复', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    await app.group(id).click();
    app.get('record-date').value = '2026-12-13'; app.get('record-note').value = '  第一次到访  ';
    await app.get('save-record').click();
    assert.deepEqual(record(app)[id], { date: '2026-12-13', note: '第一次到访' });
    assert.equal(app.get('station-record-dialog').open, false);
    const reloaded = await createApp({ storage: Object.fromEntries(app.storage.values) });
    assert.equal(reloaded.group(id).getAttribute('aria-pressed'), 'true');
    await reloaded.group(id).click();
    assert.equal(reloaded.get('record-note').value, '第一次到访');
});
test('空日期不能保存', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    await app.group(id).click(); app.get('record-date').value = '';
    await app.get('save-record').click();
    assert.equal(app.alerts.length, 1);
    assert.equal(app.get('station-record-dialog').open, true);
});
test('从历史记录取消打卡同步恢复地图标记和统计', async () => {
    const app = await createApp(), id = app.station('公园前').id;
    await app.group(id).click(); await app.get('close-record').click();
    await app.get('station-record-list').children[0].click();
    await app.get('cancel-visit').click();
    assert.deepEqual(saved(app), []);
    assert.equal(record(app)[id], undefined);
    assert.equal(app.group(id).getAttribute('aria-pressed'), 'false');
    assert.equal(app.group(id).querySelector('.station-marker').classList.contains('visited'), false);
    assert.equal(Number(app.get('visited-count').textContent), 0);
});
test('键盘Enter可打卡', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    await app.group(id).fire('keydown', { key: 'Enter' });
    assert.deepEqual(saved(app), [id]);
});
test('搜索完整站名定位、高亮，但不自动打卡', async () => {
    const app = await createApp(), id = app.station('体育西路').id;
    await app.search('体育西路');
    assert.equal(app.get('search-results').children.length, 1);
    assert.ok(app.group(id).classList.contains('search-highlight'));
    assert.equal(app.group(id).focused, true);
    assert.deepEqual(saved(app), []);
});
test('点击候选站后站心居中，键盘收起后重新居中，手动操作取消追踪', async () => {
    const app = await createApp(), g = app.get, svg = g('metro-map'), box = svg.parentElement;
    box.clientHeight = 310;
    app.resizeViewport(390, 540);
    for (const [query, name] of [['体育西路站','体育西路'],['广州 南站','广州南站'],['沙河','沙河'],['机场北','机场北']]) {
        g('search-query').value = query;
        await g('search-query').fire('input');
        await g('search-results').children[0].click();
        const group = app.group(app.station(name).id);
        assert.ok(group.classList.contains('search-highlight') && g('search-results').hidden);
        const marker = group.querySelector('.station-marker');
        for (const height of [310,550]) {
            box.clientHeight = height;
            app.resizeViewport(390, height + 230);
            const rect = svg.getBoundingClientRect(), view = svg.viewBox.baseVal;
            assert.ok(Math.abs(rect.left + (marker.getAttribute('cx') - view.x)*rect.width/view.width - 195) < 1);
            assert.ok(Math.abs(rect.top + (marker.getAttribute('cy') - view.y)*rect.height/view.height - height/2) < 1);
        }
    }
    await box.fire('pointerdown');
    assert.equal(app.evaluate('pendingCenter'), null);
    await app.search('十八号线');
    assert.ok(app.evaluate('highlighted.has("line_18")'));
    assert.ok(g('favorite-map').hidden);
});
test('片段搜索显示多个结果，点击结果定位', async () => {
    const app = await createApp();
    await app.search('公园');
    assert.ok(app.get('search-results').children.length > 1);
    await app.get('search-results').children[0].click();
    assert.equal(app.get('metro-map').querySelectorAll('.search-highlight').length, 1);
});
test('搜索其他线路站点自动切换到正确线路', async () => {
    const app = await createApp(); await app.single('line_1');
    await app.search('万顷沙');
    assert.equal(app.get('line-select').value, 'line_18');
    assert.ok(app.group(app.station('万顷沙').id).classList.contains('search-highlight'));
});
test('空搜索和无匹配搜索显示提示且没有残留结果', async () => {
    const app = await createApp(); await app.search('公园'); await app.search(' ');
    assert.equal(app.get('search-results').children.length, 0);
    assert.match(app.get('search-results').textContent, /请输入/);
    await app.search('不存在的测试站');
    assert.match(app.get('search-results').textContent, /没有找到/);
});
test('备份导出包含已保存日期、备注和站点，可再次导入', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    await app.group(id).click(); app.get('record-date').value = '2026-12-13'; app.get('record-note').value = '测试备份';
    await app.get('save-record').click(); await app.get('export-records').click();
    const payload = JSON.parse(await app.blobs[0].text());
    assert.equal(payload.format, 'guangzhou-metro-backup');
    assert.deepEqual(payload.visited, [id]);
    assert.equal(payload.records[id].note, '测试备份');
    assert.ok(app.links.some(link => link.clicked && link.download?.endsWith('.json')));
    const restored = await createApp(); await restored.importBackup(payload);
    assert.deepEqual(saved(restored), [id]); assert.deepEqual(record(restored), payload.records);
});
test('项目自带示例备份可导入，换乘站不重复计数', async () => {
    const app = await createApp();
    const example = JSON.parse(read('tests/fixtures/sample-backup.json'));
    await app.importBackup(example);
    assert.equal(Number(app.get('visited-count').textContent), 2);
    assert.deepEqual(saved(app).sort(), [...example.visited].sort());
    assert.deepEqual(record(app), example.records);
    assert.equal(app.group('gongyuanqian').getAttribute('aria-pressed'), 'true');
});
test('合并导入保留已有记录并添加新站点', async () => {
    const app = await createApp(), a = app.station('西塱').id, b = app.station('公园前').id;
    await app.group(a).click();
    const before = record(app)[a];
    await app.importBackup(backup([a, b], {
        [a]: { date: '2020-01-01', note: '不能覆盖' }, [b]: { date: '2026-12-13', note: '新记录' }
    }));
    assert.deepEqual(record(app)[a], before); assert.equal(record(app)[b].note, '新记录');
    assert.equal(saved(app).length, 2); assert.match(status(app), /1 个新打卡/);
});
test('重复导入不会重复计数，未知站点跳过并提示', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    const payload = backup([id, id, 'not-a-real-station']);
    await app.importBackup(payload); await app.importBackup(payload);
    assert.deepEqual(saved(app), [id]); assert.match(status(app), /0 个新打卡/); assert.match(status(app), /1 个未收录/);
});
test('导入记录中的HTML按文本保存，不创建HTML元素', async () => {
    const app = await createApp(), id = app.station('西塱').id;
    const note = '<img src=x onerror=alert(1)>';
    await app.importBackup(backup([id], { [id]: { date: '2026-12-13', note } }));
    assert.equal(record(app)[id].note, note);
    const noteNode = app.get('station-record-list').children[0].querySelector('.station-record-note');
    assert.equal(noteNode.textContent, note); assert.equal(noteNode.children.length, 0);
});
for (const [name, payload] of [
    ['错误JSON', '{invalid'], ['错误文件类型', {}], ['未来备份版本', { ...backup(), version: 99 }],
    ['错误站点类型', backup([42])],
    ['不存在的日期', backup(['xilang'], { xilang: { date: '2026-02-30', note: '' } })],
    ['缺少备注字段', backup(['xilang'], { xilang: { date: '2026-12-13' } })],
    ['超长备注', backup(['xilang'], { xilang: { date: '2026-12-13', note: 'a'.repeat(10001) } })]
]) test(`拒绝${name}，不修改已有记录`, async () => {
    const app = await createApp(); await app.group(app.station('西塱').id).click();
    const before = Object.fromEntries(app.storage.values);
    await app.importBackup(payload);
    assert.match(status(app), /导入失败/);
    assert.deepEqual(Object.fromEntries(app.storage.values), before);
    assert.equal(app.get('backup-file').value, '');
});
test('超过5MB的备份不读取、不写入', async () => {
    const app = await createApp(); await app.importBackup(backup(), 5 * 1024 * 1024 + 1);
    assert.match(status(app), /超过 5 MB/); assert.equal(app.storage.values.size, 0);
});
test('导入第二次写入失败时回滚存储和内存状态', async () => {
    const app = await createApp(), a = app.station('西塱').id, b = app.station('公园前').id;
    await app.group(a).click(); const before = Object.fromEntries(app.storage.values);
    app.storage.failNextKey = RECORDS;
    await app.importBackup(backup([b]));
    assert.match(status(app), /导入失败/);
    assert.deepEqual(Object.fromEntries(app.storage.values), before);
    assert.equal(app.group(b).getAttribute('aria-pressed'), 'false');
    assert.equal(Number(app.get('visited-count').textContent), 1);
});
test('本地存储JSON损坏时以空记录启动', async () => {
    const app = await createApp({ storage: { [VISITED]: '{', [RECORDS]: '{' }, allowErrors: true });
    assert.equal(Number(app.get('visited-count').textContent), 0);
    assert.equal(app.get('metro-map').querySelectorAll('.station-group').length, data['./data/stations.json'].length);
});
test('恢复全图、清晰站名和缩放按钮修改画布尺寸', async () => {
    const app = await createApp(); await app.get('map-fit').click();
    const fit = parseFloat(app.get('metro-map').style.width);
    const box = app.get('metro-map').viewBox.baseVal;
    assert.equal(fit, Math.min(876, 576 * box.width / box.height));
    assert.ok(fit <= 876);
    assert.ok(fit * box.height / box.width <= 576.001);
    await app.get('map-zoom-in').click(); assert.ok(parseFloat(app.get('metro-map').style.width) > fit);
    await app.get('map-zoom-out').click(); assert.equal(parseFloat(app.get('metro-map').style.width), fit);
    await app.get('map-readable').click();
    assert.equal(parseFloat(app.get('metro-map').style.width), app.get('metro-map').viewBox.baseVal.width);
});
test('普通滚轮滚动页面，Ctrl滚轮才阻止默认行为并缩放地图', async () => {
    const app = await createApp();
    const before = app.get('metro-map').getBoundingClientRect().width;
    const normal = await app.get('metro-map').fire('wheel', { deltaY: -100, ctrlKey: false });
    assert.equal(normal.defaultPrevented, undefined);
    const modified = await app.get('metro-map').fire('wheel', { deltaY: -100, ctrlKey: true, clientX: 300, clientY: 200 });
    assert.equal(modified.defaultPrevented, true);
    assert.equal(app.get('metro-map').getBoundingClientRect().width, before * 1.25);
    assert.match(app.get('metro-map').querySelector('.map-layer').getAttribute('transform'), /scale\(1\)/);
});

test('滚轮超过原来3倍限制仍可继续放大，随后按钮可连续衔接', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const initial = svg.getBoundingClientRect().width;
    for (let i = 0; i < 7; i++) await svg.fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 450, clientY: 300 });
    const wheelWidth = svg.getBoundingClientRect().width;
    assert.ok(wheelWidth > initial * 3);
    await app.get('map-zoom-in').click();
    assert.equal(svg.getBoundingClientRect().width, wheelWidth * 1.25);
    await svg.fire('wheel', { ctrlKey: true, deltaY: 100, clientX: 450, clientY: 300 });
    assert.ok(Math.abs(svg.getBoundingClientRect().width - wheelWidth) < 0.00001);
});

test('按钮与滚轮共用上下限，达到上限后两者均可立即反向缩放', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const minimum = svg.getBoundingClientRect().width;
    const maximum = svg.viewBox.baseVal.width * 3;
    for (let i = 0; i < 60; i++) await svg.fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 450, clientY: 300 });
    assert.equal(svg.getBoundingClientRect().width, maximum);
    await app.get('map-zoom-in').click();
    assert.equal(svg.getBoundingClientRect().width, maximum);
    await app.get('map-zoom-out').click();
    assert.equal(svg.getBoundingClientRect().width, maximum / 1.25);
    for (let i = 0; i < 60; i++) await app.get('map-zoom-out').click();
    assert.equal(svg.getBoundingClientRect().width, minimum);
    await svg.fire('wheel', { ctrlKey: true, deltaY: 100, clientX: 450, clientY: 300 });
    assert.equal(svg.getBoundingClientRect().width, minimum);
    await svg.fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 450, clientY: 300 });
    assert.equal(svg.getBoundingClientRect().width, minimum * 1.25);
});

test('滚轮缩放保持鼠标下的地图点，按钮缩放保持视口中心', async () => {
    const app = await createApp(), svg = app.get('metro-map'), container = svg.parentElement;
    await app.get('map-readable').click();
    container.scrollLeft = 300; container.scrollTop = 400;
    const point = (x, y) => {
        const rect = svg.getBoundingClientRect();
        return [(x - rect.left) / rect.width, (y - rect.top) / rect.height];
    };
    const before = point(250, 350);
    await svg.fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 250, clientY: 350 });
    point(250, 350).forEach((v, i) => assert.ok(Math.abs(v - before[i]) < 1e-8));
    const center = point(container.clientWidth / 2, container.clientHeight / 2);
    await app.get('map-zoom-in').click();
    point(container.clientWidth / 2, container.clientHeight / 2)
        .forEach((v, i) => assert.ok(Math.abs(v - center[i]) < 1e-8));
});

test('零垂直滚轮量不触发缩放，恢复全图后滚轮和按钮仍可继续使用', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const initial = svg.getBoundingClientRect().width;
    await svg.fire('wheel', { ctrlKey: true, deltaY: 0, clientX: 200, clientY: 200 });
    assert.equal(svg.getBoundingClientRect().width, initial);
    await app.get('map-readable').click(); await app.get('map-fit').click();
    assert.equal(svg.getBoundingClientRect().width, initial);
    assert.equal(svg.parentElement.scrollLeft, 0);
    assert.equal(svg.parentElement.scrollTop, 0);
    await app.get('map-zoom-in').click();
    await svg.fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 450, clientY: 300 });
    assert.ok(Math.abs(svg.getBoundingClientRect().width - initial * 1.25 * 1.25) < 1e-8);
});

test('首页只展示最近三站，单线地图不改变首页全网统计', async () => {
    const app = await createApp();
    for (const name of ['西塱','坑口','花地湾','芳村']) {
        await app.group(app.station(name).id).click();
        await app.get('close-record').click();
    }
    await app.single('line_2');
    assert.equal(Number(app.get('home-visited').textContent), 4);
    assert.equal(Number(app.get('visited-count').textContent), 0);
    assert.equal(app.get('recent').children.length, 3);
    await app.get('recent').children[0].click();
    assert.ok(app.get('station-record-dialog').open);
});

test('桌面切换窄屏和横竖屏后，全图自动适配宽高', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    for (const [width, height] of [[400, 800], [800, 400], [900, 960]]) {
        svg.parentElement.clientHeight = height - 160;
        app.resizeViewport(width, height);
        const rect = svg.getBoundingClientRect();
        const availableHeight = svg.parentElement.clientHeight - 24;
        assert.ok(rect.width <= width - 24 + 0.001);
        assert.ok(rect.height <= availableHeight + 0.001);
        assert.equal(svg.parentElement.scrollLeft, 0);
        assert.equal(svg.parentElement.scrollTop, 0);
    }
});

test('已放大时切换窄屏保留相对倍数，随后缩放仍可正常使用', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const originalFit = svg.getBoundingClientRect().width;
    await app.get('map-zoom-in').click(); await app.get('map-zoom-in').click();
    const relativeZoom = svg.getBoundingClientRect().width / originalFit;
    app.resizeViewport(400, 800);
    const box = svg.viewBox.baseVal;
    const newFit = Math.min(376, 496 * box.width / box.height);
    assert.ok(Math.abs(svg.getBoundingClientRect().width / newFit - relativeZoom) < 1e-8);
    await app.get('map-zoom-out').click(); await app.get('map-fit').click();
    assert.ok(Math.abs(svg.getBoundingClientRect().width - newFit) < 1e-8);
});

test('缩放百分比以全图为100%，随按钮、滚轮与恢复全图同步更新', async () => {
    const app = await createApp();
    assert.equal(app.get('map-zoom-level').textContent, '缩放 100%');
    await app.get('map-zoom-in').click();
    assert.equal(app.get('map-zoom-level').textContent, '缩放 125%');
    await app.get('metro-map').fire('wheel', { ctrlKey: true, deltaY: -100, clientX: 300, clientY: 200 });
    assert.equal(app.get('map-zoom-level').textContent, '缩放 156%');
    await app.get('map-fit').click();
    assert.equal(app.get('map-zoom-level').textContent, '缩放 100%');
});

test('最小和最大边界禁用对应按钮并提示，反向缩放立即恢复', async () => {
    const app = await createApp();
    assert.equal(app.get('map-zoom-out').disabled, true);
    assert.equal(app.get('map-zoom-in').disabled, false);
    assert.match(app.get('map-zoom-status').textContent, /无法继续缩小/);
    for (let i = 0; i < 60; i++) await app.get('map-zoom-in').click();
    assert.equal(app.get('map-zoom-in').disabled, true);
    assert.equal(app.get('map-zoom-out').disabled, false);
    assert.match(app.get('map-zoom-status').textContent, /最大放大比例/);
    assert.match(app.get('map-zoom-in').title, /最大/);
    await app.get('map-zoom-out').click();
    assert.equal(app.get('map-zoom-in').disabled, false);
    assert.doesNotMatch(app.get('map-zoom-status').textContent, /无法继续/);
});

test('加减键、主键盘等号和小键盘共用缩放逻辑', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const initial = svg.getBoundingClientRect().width;
    assert.equal(app.keyDown('+').defaultPrevented, true);
    assert.equal(svg.getBoundingClientRect().width, initial * 1.25);
    app.keyDown('-');
    assert.equal(svg.getBoundingClientRect().width, initial);
    app.keyDown('='); app.keyDown('Subtract');
    assert.equal(svg.getBoundingClientRect().width, initial);
    app.keyDown('Add'); app.keyDown('_');
    assert.equal(svg.getBoundingClientRect().width, initial);
});

test('在搜索框、日期、备注和线路选择中输入时不拦截加减键', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const before = svg.getBoundingClientRect().width;
    for (const id of ['search-query', 'record-date', 'record-note', 'line-select']) {
        const event = app.keyDown('+', { target: app.get(id) });
        assert.equal(event.defaultPrevented, undefined, id);
        assert.equal(svg.getBoundingClientRect().width, before, id);
    }
    const editable = { tagName: 'DIV', isContentEditable: true };
    assert.equal(app.keyDown('+', { target: editable }).defaultPrevented, undefined);
});

test('不拦截浏览器快捷键、输入法组合和已处理事件，弹窗打开时也不缩放', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    const before = svg.getBoundingClientRect().width;
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { defaultPrevented: true }]) {
        app.keyDown('+', options);
        assert.equal(svg.getBoundingClientRect().width, before);
    }
    assert.equal(app.keyDown('a').defaultPrevented, undefined);
    app.get('station-record-dialog').showModal(); app.keyDown('+');
    assert.equal(svg.getBoundingClientRect().width, before);
});

test('键盘到达边界后提示与按钮一致，搜索和横竖屏变化后状态准确', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    app.keyDown('-');
    assert.equal(app.get('map-zoom-out').disabled, true);
    for (let i = 0; i < 60; i++) app.keyDown('+');
    assert.equal(app.get('map-zoom-in').disabled, true);
    app.keyDown('-');
    assert.equal(app.get('map-zoom-in').disabled, false);
    await app.get('map-fit').click(); await app.get('map-zoom-in').click();
    app.resizeViewport(400, 800);
    assert.equal(app.get('map-zoom-level').textContent, '缩放 125%');
    await app.search('体育西路');
    const expected = Math.round(svg.getBoundingClientRect().width / app.evaluate('getFitMapWidth()') * 100);
    assert.equal(app.get('map-zoom-level').textContent, `缩放 ${expected}%`);
    assert.equal(app.get('map-zoom-out').disabled, false);
});

test('站点与线路搜索历史去重、重载、复选、逐条删除及清空', async () => {
    const app = await createApp(), key = 'metroSearchHistory';
    await app.search('公园');
    await app.search('没有这个站');
    assert.equal(app.storage.getItem(key), null);
    await app.search('体育西路');
    await app.search('3');
    await app.search('3号线');
    assert.equal(app.evaluate('highlighted.size'), 1);
    await app.search('体育西路');
    const id = app.station('体育西路').id;
    const next = await createApp({storage: { [key]: app.storage.getItem(key), [VISITED]: JSON.stringify([id]) }});
    const input = next.get('search-query'), results = next.get('search-results');
    await input.fire('focus');
    assert.equal(results.children.length, 3);
    assert.equal(results.children[1].children[0].textContent, '体育西路');
    assert.match(results.children[2].children[0].textContent, /^3号线/);
    await results.children[2].children[0].click();
    assert.equal(next.evaluate('highlighted.size'), 1);
    await input.fire('click');
    await results.children[1].children[1].click();
    assert.deepEqual(JSON.parse(next.storage.getItem(key)), ['station:' + id]);
    await results.children[0].children[1].click();
    assert.equal(results.hidden, true);
    assert.equal(next.storage.getItem(key), '[]');
    assert.equal(next.storage.getItem(VISITED), JSON.stringify([id]));
});

test('搜索历史最多八条，支持数字精确匹配、APM、广佛及写入失败', async () => {
    const key = 'metroSearchHistory', app = await createApp({storage: {[key]: 'bad json'}});
    for (const query of ['广佛', 'apm', '2', '3', '4', '5', '6', '7', '1']) await app.search(query);
    const saved = JSON.parse(app.storage.getItem(key));
    assert.equal(saved.length, 8);
    assert.equal(saved[0], 'line:' + data['./data/lines.json'][0].id);
    app.storage.failNextKey = key;
    await app.search('广佛');
    await app.get('search-query').fire('focus');
    assert.equal(app.get('search-results').children[1].children[0].textContent, '广佛线');
});

test('输入首字母实时建议，选中才记历史，站名拼音索引完整', async () => {
    const app = await createApp(), g = app.get;
    assert.equal(app.evaluate('allStations.every(s => /^[a-z]+$/.test(stationInitials(s.name)))'), true);
    g('search-query').value = 'TYXL';
    await g('search-query').fire('input');
    const result = g('search-results').children[0];
    assert.match(result.textContent, /^体育西路/);
    assert.equal(app.storage.getItem('metroSearchHistory'), null);
    await result.click();
    assert.ok(app.group(app.station('体育西路').id).classList.contains('search-highlight'));
    await app.search('gzdt'); // 无匹配也不改变上一次定位
    await app.search('gyq');
    assert.ok(app.group(app.station('公园前').id).classList.contains('search-highlight'));
});

test('关闭记录后播放打卡反馈，倒计时结束仍可从历史撤销', async () => {
    const app = await createApp(), g = app.get, id = app.station('体育西路').id;
    app.evaluate('let jobs = []; setTimeout = (fn,ms) => jobs.push({fn, ms})');
    let pulses = 0;
    app.group(id).querySelector('.station-marker').animate = () => pulses++;
    await app.group(id).click();
    assert.equal(g('map-undo').hidden, true);
    await g('close-record').click();
    await g('station-record-dialog').fire('close');
    assert.equal(pulses, 1);
    assert.equal(g('map-undo').hidden, false);
    assert.match(g('map-undo').textContent, /体育西路 已打卡/);
    app.evaluate('jobs.find(j => j.ms === 5000).fn()');
    assert.equal(g('map-undo').hidden, true);
    await g('history-undo').click();
    assert.deepEqual(saved(app), []);
});

test('切页期间地图容器变化后保持相对缩放和中心', async () => {
    const app = await createApp(), svg = app.get('metro-map'), box = svg.parentElement;
    const go = hash => app.evaluate("globalThis.location = {hash:'#"+hash+"'}; switchView()");
    go('map');
    app.evaluate('zoomMap(4)');
    box.scrollLeft = 480;
    box.scrollTop = 550;
    const position = () => {
        const rect = svg.getBoundingClientRect();
        return [rect.width / app.evaluate('getFitMapWidth()'), (box.clientWidth/2-rect.left)/rect.width,
            (box.clientHeight/2-rect.top)/rect.height];
    };
    const before = position();
    go('home');
    app.resizeViewport(720, 840);
    box.scrollLeft = box.scrollTop = 0;
    go('map');
    position().forEach((v,i) => assert.ok(Math.abs(v-before[i]) < 0.001));
});

test('站点详情显示线路色标，切换普通站清除旧换乘信息', async () => {
    const app = await createApp(), lines = app.get('record-lines');
    await app.group(app.station('体育西路').id).click();
    assert.equal(lines.children[0].style['--line'], '#FCD600');
    assert.equal(lines.children[1].textContent, '3号线（含支线）');
    assert.equal(lines.children.at(-1).textContent, '2 线换乘');
    await app.get('close-record').click();
    await app.group(app.station('坑口').id).click();
    assert.equal(lines.children.length, 1);
    assert.equal(lines.children[0].textContent, '1号线');
});

test('五档总览逐步显示普通站，站名与编号留出间距', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    let prior = 0;
    for (const scale of [.10, .18, .26, .36, .53]) {
        app.evaluate('updateOverview(' + scale + ')');
        const stops = svg.querySelectorAll('.stop-name');
        assert.ok(stops.length > prior);
        prior = stops.length;
        const boxes = svg.querySelector('.overview-labels').querySelectorAll('text').map(el => {
            const badge = el.classList.contains('route-number');
            return {x: +el.getAttribute('x'), y: +el.getAttribute('y'),
                w: badge ? Math.max(18, el.textContent.length*8+6) : el.textContent.length*12+2,
                h: badge ? 16 : 14};
        });
        boxes.forEach((a,i) => {
            for (const b of boxes.slice(i+1)) {
                assert.ok(Math.abs(a.x-b.x) >= (a.w+b.w)/2+3.9 || Math.abs(a.y-b.y) >= (a.h+b.h)/2+2.9);
            }
        });
    }
});

test('暂停站保留历史记录，不影响在营站点、线路完成和最近目标', async () => {
    const line = data['./data/lines.json'].find(l => l.id === 'line_3');
    const ids = line.stationIds.filter(id => id !== 'line_3_02');
    const app = await createApp({storage:{[VISITED]:JSON.stringify(ids.slice(0,-1))}}), g = app.get;
    assert.equal(app.station('机场南').id, 'line_3_02');
    assert.match(g('closest-line').textContent,/3号线.*还差 1 站/);
    assert.equal(g('home-total').textContent,335);
    await app.group(ids.at(-1)).click();
    assert.equal(g('complete-count').textContent, '1 / 19 条已完成');
    assert.ok(g('line-statistics').querySelector('.line-complete'));
    await g('close-record').click();
    await app.group('line_3_02').click();
    assert.ok(saved(app).includes('line_3_02'));
    assert.equal(g('home-visited').textContent,33);
    assert.equal(g('home-remaining').textContent,302);
    await app.single('line_3');
    assert.equal(g('completion-rate').textContent,'100%');
});
test('滚动条出现后恢复全图保持相同宽度和 100%',async()=>{
    const app=await createApp(), svg=app.get('metro-map'), box=svg.parentElement;
    box.offsetWidth=box.clientWidth;
    box.offsetHeight=box.clientHeight;
    const before=svg.style.width;
    await app.get('map-readable').click();
    box.clientWidth-=17; box.clientHeight-=17;
    await app.get('map-fit').click();
    box.clientWidth+=17; box.clientHeight+=17;
    app.evaluate('updateZoomStatus()');
    assert.equal(svg.style.width,before);
    assert.equal(app.get('map-zoom-level').textContent,'缩放 100%');
});

test('点线路编号及色块切换单线，空白清除，多选模式保留已选线路', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    async function tap(target) {
        const e = {target, button:0, pointerId:1, pointerType:'touch', clientX:80, clientY:80};
        await svg.fire('pointerdown', e);
        await svg.fire('pointerup', {...e, type:'pointerup'});
    }
    const numbers = () => svg.querySelectorAll('.route-number');
    const [first, second] = numbers().map(n => n.getAttribute('data-track'));
    assert.ok(first && second && first !== second);
    const picked = () => Array.from(app.evaluate('highlighted'));
    const viewport = () => [svg.style.width, svg.parentElement.scrollLeft, svg.parentElement.scrollTop];
    const before = viewport();
    await tap(numbers()[0]);
    assert.deepEqual(viewport(), before);
    assert.deepEqual(picked(), [first]);
    await tap(svg.querySelectorAll('.route-badge').find(n => n.getAttribute('data-track') === second));
    assert.deepEqual(picked(), [second]);
    await app.get('pick-many').click();
    await tap(numbers()[0]);
    assert.deepEqual(picked(), [second, first]);
    await tap(svg);
    assert.deepEqual(picked(), []);
    assert.deepEqual(viewport(), before);
});

test('面板外点击保留打卡，面板内点击或从里面拖出不关闭', async () => {
    const app = await createApp(), d = app.get('station-record-dialog');
    await app.group('xilang').click();
    d.getBoundingClientRect = () => ({left:20, top:200, right:360, bottom:700});
    const inside = {button:0,clientX:100,clientY:240}, outside = {...inside,clientY:80};
    app.get('record-note').value = '草稿';
    for (const end of [inside, outside]) {
        await d.fire('pointerdown', inside);
        await d.fire('click', end);
        assert.ok(d.open);
    }
    await d.fire('pointerdown', outside);
    await d.fire('click', outside);
    assert.equal(d.open, false);
    assert.equal(app.evaluate('editingStation'), null);
    assert.ok(app.evaluate('visitedStations.has("xilang")'));
    assert.equal(app.evaluate('stationRecords.xilang.note'), '');
});

test('同一帧的双指移动合并预览，松手时提交最新比例并清理动画', async () => {
    const app = await createApp(), svg = app.get('metro-map');
    app.evaluate('let frames = [], layouts = 0; globalThis.requestAnimationFrame = fn => frames.push(fn); globalThis.cancelAnimationFrame = id => frames[id-1] = null; const layout = updateOverview; updateOverview = s => { layouts++; layout(s); }');
    const touch = (type,pointerId,clientX) => svg.fire(type,{pointerType:'touch',pointerId,clientX,clientY:200});
    const width = svg.getBoundingClientRect().width;
    await touch('pointerdown',1,200);
    await touch('pointerdown',2,300);
    await touch('pointermove',2,350);
    await touch('pointermove',2,400);
    assert.equal(app.evaluate('frames.length'),1);
    app.evaluate('frames[0]()');
    assert.match(svg.style.transform,/scale\(2\)/);
    await touch('pointermove',2,450);
    assert.equal(app.evaluate('layouts'),0);
    await touch('pointerup',2,450);
    assert.equal(app.evaluate('frames[1]'),null);
    assert.equal(svg.style.transform,'');
    assert.equal(svg.getBoundingClientRect().width,width*2.5);
    assert.equal(app.evaluate('layouts'),1);
    await touch('pointercancel',1,200);
});

test('更新版本按数字比较，拒绝降级、预发布标记和异常标签', async () => {
    const app = await createApp();
    for (const [tag, expected] of [['v3.10.0',true],['v3.2.1',true],['v4.0.0',true],
        ['v3.2.0',false],['v2.9.9',false],['v4.0.0-rc',false],['v4.0.0/path',false],['v03.2.1',false]]) {
        assert.equal(app.evaluate('newerMetroVersion(' + JSON.stringify(tag) + ', "3.2.0")'), expected);
    }
    const version = app.evaluate('metroVersion');
    assert.ok(read('index.html').includes('name="metro-version" content="' + version + '"'));
    assert.ok(read('index.html').indexOf('id="update-dialog"') < read('index.html').indexOf('src="app.js"'));
    assert.ok(read('packaging/AndroidManifest.xml').includes('versionName="' + version + '"'));
    assert.ok(read('packaging/Metro.cs').includes('AssemblyVersion("' + version + '.0")'));
    for (const file of ['app.js','sw.js']) assert.ok(read(file).includes('gzmetro-shell-v' + version));
});

async function mockClient(storage = {}) {
    const app = await createApp({storage});
    app.evaluate('let sent=[]; globalThis.MetroUpdates={send:a=>sent.push(a)}; setupUpdates()');
    return app;
}

test('签名更新准备好后只有点击立即生效才加载，保留打卡记录', async () => {
    const app = await mockClient({[VISITED]:'["xilang"]'}), g = app.get;
    assert.equal(await app.evaluate('mapReady'), true);
    app.evaluate('metroUpdateResult({tag:"v99.0.0",hot:true,notes:"地图更新"})');
    assert.equal(g('update-now').textContent,'立即生效');
    assert.equal(app.evaluate('sent.join()'),'check');
    await g('update-now').click();
    assert.equal(app.evaluate('sent.join()'),'check,apply');
    assert.equal(app.storage.getItem(VISITED),'["xilang"]');
});
test('启动仅检查，跳过版本后允许手动复查，确认前不下载', async () => {
    const app = await mockClient(), g = app.get;
    const release = 'metroUpdateResult({tag:"v99.1.0",notes:"<img>测试"})';
    app.evaluate(release);
    assert.ok(g('update-dialog').open);
    assert.equal(g('update-notes').querySelector('p').textContent,'<img>测试');
    assert.equal(g('update-notes').querySelector('img'),null);
    await g('update-skip').click();
    assert.equal(app.evaluate('sent.join()'),'check');
    const next = await mockClient(Object.fromEntries(app.storage.values));
    next.evaluate(release);
    assert.ok(!next.get('update-dialog').open);
    await next.get('check-update').click();
    next.evaluate(release);
    assert.ok(next.get('update-dialog').open);
    await next.get('update-now').click();
    assert.equal(next.evaluate('sent.join()'),'check,check,install');
    assert.ok(next.get('check-update').disabled);
    next.evaluate('metroUpdateResult({install:true,error:"校验失败"})');
    assert.equal(next.get('check-update').disabled,false);
    assert.deepEqual(next.alerts,['校验失败']);
});

test('关闭自动检查、延后更新和检查失败不改变打卡或收藏', async () => {
    const app = await mockClient({metroAutoUpdate:'off',[VISITED]:'["xilang"]'}), g = app.get;
    assert.equal(app.evaluate('sent.length'),0);
    await g('check-update').click();
    app.evaluate('metroUpdateResult({tag:"v99.1.0"})');
    await g('update-later').click();
    assert.ok(!g('update-dialog').open);
    await g('check-update').click();
    app.evaluate('metroUpdateResult({error:"断网"})');
    assert.equal(g('update-status').textContent,'断网');
    assert.equal(app.evaluate('sent.join()'),'check,check');
    assert.equal(app.storage.getItem(VISITED),'["xilang"]');
    assert.equal(app.storage.getItem('metroSkipVersion'),null);
    g('auto-update').checked = true;
    await g('auto-update').fire('change');
    assert.equal(app.storage.getItem('metroAutoUpdate'),'on');
});

test('网站仅在同站点可用新版本时提示刷新，离线单文件打开 GitHub 下载页', async () => {
    for (const standalone of [true,false]) {
        const app = await createApp({storage:{metroAutoUpdate:'off'}});
        app.evaluate(`globalThis.AbortController=class{abort(){}}; globalThis.clearTimeout=()=>{};
            let dest='', source='';
            globalThis.window={open:url=>dest=url};
            globalThis.location={protocol:'${standalone?'file:':'https:'}',href:'https://example.org/map/#home',reload:()=>dest='reload'};
            globalThis.fetch=async url=>{source=url;return {ok:true,json:async()=>({tag_name:'v99.1.0'}),text:async()=>'<meta name="metro-version" content="99.1.0">'}}; setupUpdates()`);
        await app.get('check-update').click();
        assert.ok(app.get('update-dialog').open);
        assert.equal(app.evaluate('source'),standalone?'https://api.github.com/repos/Egon-Z/GuangzhouMetro/releases/latest':'https://example.org/map/');
        await app.get('update-now').click();
        assert.equal(app.evaluate('dest'),standalone?'https://github.com/Egon-Z/GuangzhouMetro/releases':'reload');
        await app.get('release-log').click();
        assert.equal(app.evaluate('dest'),'https://github.com/Egon-Z/GuangzhouMetro/blob/main/CHANGELOG.md');
    }
});

test('保存换乘行程不打卡，重复保存与导入去重，删除不影响打卡', async () => {
    const app = await createApp(), g = app.get;
    g('preference').value = 'stops';
    await planBatch(app,'公园前','广州南站');
    g('trip-date').value = '2026-12-18';
    await g('save-trip').click();
    await g('save-trip').click();
    assert.equal(g('trip-list').children.length,1);
    assert.equal(g('trip-list').querySelectorAll('p').length,2);
    assert.equal(app.storage.getItem(VISITED),null);
    await g('clear-route').click();
    assert.ok(g('trip-save').hidden);
    await g('export-records').click();
    const data = JSON.parse(await app.blobs[0].text());
    assert.equal(data.trips[0].date,'2026-12-18');
    const other = await createApp();
    await other.importBackup(data);
    await other.importBackup(data);
    const restored = await createApp({storage:Object.fromEntries(other.storage.values)});
    assert.equal(restored.get('trip-list').children.length,1);
    assert.match(restored.get('trip-list').querySelector('summary').textContent,/公园前 → 广州南站/);
    await restored.group('xilang').click();
    restored.evaluate('globalThis.confirm=()=>true');
    await restored.get('trip-list').querySelector('button').click();
    assert.equal(restored.get('trip-list').children.length,0);
    assert.deepEqual(saved(restored),['xilang']);
});

test('全屏闲置隐藏，轻触唤回，退出全屏清除计时器', async () => {
    const app = await createApp(), stage = app.get('map-stage');
    app.evaluate('let timer; globalThis.setTimeout = (fn,ms)=>{if(ms===3000)timer=fn;return 1};globalThis.clearTimeout = ()=>timer=null');
    await app.get('fullscreen').click();
    app.evaluate('timer()');
    assert.ok(stage.classList.contains('immersive'));
    await stage.fire('pointerdown');
    assert.ok(!stage.classList.contains('immersive'));
    await app.get('fullscreen').click();
    assert.equal(app.evaluate('timer'),null);
    assert.ok(!stage.classList.contains('expanded'));
});

async function photoApp() {
    const app = await createApp();
    app.evaluate(`let db=new Map(), serial=0; globalThis.confirm=()=>true;
        albums=async (op,values)=>values.map(v=>{
            if (op==='add') {db.set(++serial,v.slice());return serial;}
            return op==='get'?db.get(v)?.slice():db.delete(v);
        });
        compressPhoto=async()=> 'data:image/jpeg;base64,/9j/2Q=='`);
    return app;
}
test('站点照片和备注保存、预览、丢弃草稿、撤销取消打卡、导入和移除', async () => {
    const app = await photoApp(), g = app.get;
    await app.group('xilang').click();
    g('photo-file').files = [{},{}];
    await g('photo-file').fire('change');
    assert.equal(g('photo-grid').children.length,2);
    await g('close-record').click();
    assert.equal(app.evaluate('db.size'),0);
    await app.group('xilang').click();
    await g('photo-file').fire('change');
    g('record-note').value = '雨天';
    await g('save-record').click();
    assert.equal(app.evaluate('db.size'),1);
    await app.group('xilang').click();
    await g('photo-grid').querySelector('button').click();
    assert.ok(g('photo-viewer').open);
    await g('close-photo').click();
    await g('cancel-visit').click();
    await g('history-undo').click();
    await g('export-records').click();
    const payload = JSON.parse(await app.blobs[0].text());
    assert.equal(payload.photos.xilang.length,2);
    assert.equal(payload.records.xilang.album,undefined);
    const other = await photoApp();
    await other.importBackup(payload);
    await other.importBackup(payload);
    assert.equal(other.evaluate('db.size'),1);
    await other.group('xilang').click();
    assert.equal(other.get('record-note').value,'雨天');
    const grid = other.get('photo-grid');
    for (let i=0;i<2;i++) await grid.querySelectorAll('button')[1].click();
    await other.get('save-record').click();
    assert.equal(other.evaluate('db.size'),0);
    assert.equal(record(other).xilang.album,undefined);
});

test('照片超限、写入失败、导入外部地址均保留已有记录', async () => {
    const app = await photoApp(), g = app.get;
    await app.group('xilang').click();
    g('photo-file').files = [{},{},{},{}];
    await g('photo-file').fire('change');
    assert.match(g('photo-status').textContent,/最多/);
    g('photo-file').files = [{}];
    await g('photo-file').fire('change');
    app.storage.failNextKey = RECORDS;
    await g('save-record').click();
    assert.ok(g('station-record-dialog').open);
    assert.equal(app.evaluate('db.size'),0);
    assert.equal(record(app).xilang.album,undefined);
    await app.importBackup({...backup(['xilang']),version:2,trips:[],photos:{xilang:['https://example.org/a.jpg']}});
    assert.match(status(app),/照片格式错误/);
});

test('更新弹窗把 v3.2.0 发布说明排成标题、列表和段落', async () => {
    const app = await mockClient(), box = app.get('update-notes');
    const notes = "## 本次更新\n- 每站可保存最多 3 张照片和备注。照片在本机压缩，可随备份导出。\n- 查询路线后可按日期保存行程，在「我的」回看途经站和换乘线路。\n- 全屏闲置 3 秒后隐藏工具栏，轻触地图或移动鼠标可唤回。\n- 支持点线路编号高亮、双指缩放预览、点击打卡面板外关闭，以及在「我的」检查更新。\n\n## 下载与升级\n- Android 8.0 及以上可下载 GuangzhouMetro.apk 覆盖安装，请勿先卸载。\n- Windows x64 可运行 GuangzhouMetro.exe，需要 WebView2。分发包 GuangzhouMetro-Windows-x64.zip 含许可说明。\n- 用浏览器打开 GuangzhouMetro-Offline.html 即可离线使用。部署网站请下载 GuangzhouMetro-Web.zip。\n\n升级前建议导出备份。v3.0.x 需手动升级。新备份包含私人照片，请用 v3.2.0 或更新版本恢复。";
    app.evaluate('metroUpdateResult(' + JSON.stringify({tag:'v99.0.0',notes}) + ')');
    assert.deepEqual(box.querySelectorAll('h4').map(n=>n.textContent),['本次更新','下载与升级']);
    assert.deepEqual(box.querySelectorAll('ul').map(n=>n.children.length),[4,3]);
    assert.match(box.querySelector('li').textContent,/^每站可保存/);
    assert.match(box.querySelector('p').textContent,/^升级前/);
});

test('更新说明安全渲染粗体、斜体、行内代码、引用和编号，重开时清除旧内容', async () => {
    const app = await mockClient(), box = app.get('update-notes');
    const render = value => app.evaluate('renderUpdateNotes('+JSON.stringify(value)+')');
    render('### **重要**\r\n1. 支持 *斜体* 与 **加粗**\n2. `x_y` 和 ~~旧版~~\n> [详情](https://example.org)\n<img src=x>\n```js\nconst a = 1;\n```');
    assert.equal(box.querySelector('h4').querySelector('strong').textContent,'重要');
    assert.equal(box.querySelector('ol').children.length,2);
    assert.equal(box.querySelector('ol').querySelector('strong').textContent,'加粗');
    assert.equal(box.querySelector('em').textContent,'斜体');
    assert.equal(box.querySelector('code').textContent,'x_y');
    assert.equal(box.querySelector('del').textContent,'旧版');
    assert.equal(box.querySelector('blockquote').querySelector('span').textContent,'详情');
    assert.equal(box.querySelector('pre').textContent.trim(),'const a = 1;');
    assert.equal(box.querySelector('img'),null);
    assert.equal(box.querySelector('a'),null);
    box.scrollTop = 60;
    render('   ');
    assert.equal(box.scrollTop,0);
    assert.equal(box.children.length,1);
    assert.equal(box.querySelector('p').textContent,'查看更新日志了解详情。');
});

test('新线独立步行换乘可保存、导出、恢复，原站点记录不变', async () => {
    const original = {date:'2024-01-01',note:'原有记录'};
    const app = await createApp({storage:{[VISITED]:JSON.stringify(['line_5_08']),[RECORDS]:JSON.stringify({line_5_08:original})}}), g=app.get;
    await planBatch(app,'淘金','建设六马路');
    assert.match(g('itinerary').children[0].textContent,/0 站 · 站内步行/);
    assert.equal(app.get('metro-map').querySelectorAll('.walk-connector').length,1);
    g('trip-date').value='2026-12-30'; await g('save-trip').click();
    const trip=JSON.parse(app.storage.getItem('guangzhouMetroTrips'))[0];
    assert.deepEqual(trip.legs,[{line:'walk_transfer',ids:['line_5_08','jianshe_liumalu']}]);
    assert.deepEqual(saved(app),['line_5_08']);
    assert.deepEqual(JSON.parse(app.storage.getItem(RECORDS)).line_5_08,original);
    await g('export-records').click(); const exported=JSON.parse(await app.blobs[0].text());
    const other=await createApp(); await other.importBackup(exported);
    const restored=await createApp({storage:Object.fromEntries(other.storage.values)});
    assert.match(restored.get('trip-list').querySelector('p').textContent,/站内步行换乘.*淘金 → 建设六马路/);
    assert.deepEqual(saved(restored),['line_5_08']);
    assert.deepEqual(JSON.parse(restored.storage.getItem(RECORDS)).line_5_08,original);
});
