const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createApp, data, read } = require('./helpers/app-harness.cjs');

test('全线标识使用实际站数，取消和撤销均同步更新', async () => {
    const ids = data['./data/lines.json'][0].stationIds;
    const app = await createApp({storage:{guangzhouMetroVisited:JSON.stringify(ids)}});
    const badge = () => app.get('line-statistics').querySelector('.line-complete');
    assert.equal(badge().textContent, '✓ 全线完成');
    await app.group(ids[0]).click();
    await app.get('cancel-visit').click();
    assert.equal(badge(), null);
    await app.get('history-undo').click();
    assert.ok(badge());
});

const root = 'https://example.test/';
function worker() {
    const events = {}, files = new Map();
    const cache = {put: (url,r) => files.set(url,r), match:url=>files.get(url)?.clone()};
    const env = {
        self: {registration:{scope:root},addEventListener:(name,cb)=>events[name]=cb,clients:{claim(){}}},
        caches:{open:async()=>cache,keys:async()=>[]}, URL,
        fetch:async url=>{
            const path = url.slice(root.length) || 'index.html';
            return new Response(fs.readFileSync(require('node:path').join(__dirname,'..',path)),
                {headers:{'Content-Type':path.endsWith('.png')?'image/png':'text/plain'}});
        }
    };
    vm.runInNewContext(read('sw.js'),env);
    return {env, files, install:()=>events.install({waitUntil:p=>p}),
        load:(file,method='GET')=>{
            let result;
            events.fetch({request:{url:root+file,method},respondWith:p=>{result=p;}});
            return result;
        }};
}

test('离线可重新打开地图和数据，不拦截登录、提交或带参数的链接',async()=>{
    const w=worker();
    await w.install();
    w.env.fetch=async()=>{throw new Error('offline');};
    assert.match(await (await w.load('#map')).text(), /id="metro-map"/);
    for(const path of Object.keys(data)) assert.deepEqual(await (await w.load(path.slice(2))).json(),data[path]);
    for(const path of ['style.css','app.js','index.html','manifest.webmanifest']) assert.ok((await w.load(path)).ok);
    assert.equal(w.load('login'),undefined);
    assert.equal(w.load('?code=private'),undefined);
    assert.equal(w.load('', 'POST'),undefined);
    w.env.fetch=async()=>new Response('unauthorized',{status:401});
    assert.equal((await w.load('')).status,401);
});

test('拒绝将登录页保存为地图，安装清单和图标尺寸匹配', async()=>{
    const w=worker();
    w.env.fetch=async()=>new Response('登录');
    await assert.rejects(w.install());
    assert.equal(w.files.size,0);
    const manifest=JSON.parse(read('manifest.webmanifest'));
    for(const icon of manifest.icons){
        const bytes=fs.readFileSync(require('node:path').join(__dirname,'..',icon.src));
        assert.equal(icon.sizes,bytes.readUInt32BE(16)+'x'+bytes.readUInt32BE(20));
    }
});

test('断网使用缓存的 HTML、脚本和线路数据启动，手机尺寸下打卡后重新打开仍保留',async()=>{
    const w=worker();
    await w.install();
    w.env.fetch=async()=>{throw new Error('offline');};
    const boot=async storage=>{
        const app=await createApp({storage,html:await (await w.load('')).text(),
            script:await (await w.load('app.js')).text(),fetch:url=>w.load(url.slice(2))});
        app.resizeViewport(390,844);
        return app;
    };
    const app=await boot({});
    const id=app.station('公园前').id;
    await app.group(id).click();
    await app.get('close-record').click();
    const reopened=await boot(Object.fromEntries(app.storage.values));
    assert.equal(reopened.group(id).getAttribute('aria-pressed'),'true');
    assert.equal(reopened.get('home-visited').textContent,1);
});
