// Minimal DOM/storage adapter for running the unmodified app.js in Node.
// SVG text measurement is approximate: these tests do not replace browser visual QA.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = Object.fromEntries(['lines', 'stations', 'layouts'].map(name =>
    [`./data/${name}.json`, JSON.parse(read(`data/${name}.json`))]));

class Element {
    constructor(tag = 'div') {
        this.tagName = tag; this.children = []; this.attrs = {}; this.style = { setProperty(k, v) { this[k] = v; } };
        this.listeners = {}; this.value = ''; this.textContent = ''; this.files = [];
        this.scrollLeft = 0; this.scrollTop = 0; this.clientWidth = 900; this.clientHeight = 600;
        this.viewBox = { baseVal: { x: 0, y: 0, width: 1000, height: 500 } };
        this.classes = new Set();
        this.classList = {
            add: (...names) => names.forEach(n => this.classes.add(n)),
            remove: (...names) => names.forEach(n => this.classes.delete(n)),
            contains: name => this.classes.has(name),
            toggle: (name, force) => {
                const active = force === undefined ? !this.classes.has(name) : force;
                if (active) this.classes.add(name); else this.classes.delete(name);
                return active;
            }
        };
    }
    set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get className() { return [...this.classes].join(' '); }
    setAttribute(k, v) {
        this.attrs[k] = String(v);
        if (k === 'class') this.className = v;
        if (k === 'viewBox') {
            const [x, y, width, height] = String(v).split(/\s+/).map(Number);
            this.viewBox.baseVal = { x, y, width, height };
        }
    }
    getAttribute(k) { return k === 'class' ? this.className : this.attrs[k] ?? null; }
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
    append(...children) { children.forEach(c => this.appendChild(c)); }
    insertBefore(child, ref) { child.parentElement = this; this.children.splice(this.children.indexOf(ref), 0, child); }
    replaceChildren(...children) { this.children = []; this.textContent = ''; this.append(...children); }
    matches(selector) {
        if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
        const attr = /^\[([^=]+)="([^"]+)"\]$/.exec(selector);
        return attr ? this.getAttribute(attr[1]) === attr[2] : this.tagName === selector;
    }
    querySelectorAll(selector) {
        return this.children.flatMap(c => [...(c.matches(selector) ? [c] : []), ...c.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector); }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    async fire(type, event = {}) {
        const e = { target: this, preventDefault() { this.defaultPrevented = true; }, ...event };
        for (const handler of this.listeners[type] || []) await handler(e);
        return e;
    }
    click() { if (this.disabled) return; this.clicked = true; return this.fire('click'); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() { this.focused = true; }
    scrollIntoView() { this.scrolledIntoView = true; }
    scrollTo(x, y) { this.scrollLeft = x; this.scrollTop = y; }
    setPointerCapture() {}
    getBoundingClientRect() {
        if (this.tagName !== 'svg') return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
        const container = this.parentElement;
        const width = parseFloat(this.style.width) || 900;
        return {
            left: 12 + Math.max(0, (container.clientWidth - 24 - width) / 2) - container.scrollLeft,
            top: 12 - container.scrollTop,
            width,
            height: width * this.viewBox.baseVal.height / this.viewBox.baseVal.width
        };
    }
    getBBox() {
        const width = [...this.textContent].length * 15;
        const anchor = this.getAttribute('text-anchor');
        const x = Number(this.getAttribute('x')) - (anchor === 'end' ? width : anchor === 'middle' ? width / 2 : 0);
        return { x, y: Number(this.getAttribute('y')) - 13, width, height: 16 };
    }
    createSVGPoint() { return { x: 0, y: 0, matrixTransform() { return { x: this.x, y: this.y }; } }; }
    getScreenCTM() { return { inverse: () => ({}) }; }
}

async function createApp(options = {}) {
    const elements = new Map([...(options.html ?? read('index.html')).matchAll(/<([a-z][\w-]*)\b[^>]*\bid="([^"]+)"/gi)]
        .map(m => [m[2], new Element(m[1].toLowerCase())]));
    const get = id => {
        if (!elements.has(id)) throw new Error(`Missing real HTML element: ${id}`);
        return elements.get(id);
    };
    get('display-mode').value = 'all';
    get('metro-map').tagName = 'svg';
    new Element().appendChild(get('metro-map'));
    const values = new Map(Object.entries(options.storage || {}));
    const storage = {
        values, failNextKey: null,
        getItem: key => values.get(key) ?? null,
        setItem(key, value) {
            if (storage.failNextKey === key) { storage.failNextKey = null; throw new Error('QuotaExceededError'); }
            values.set(key, value);
        },
        removeItem: key => values.delete(key)
    };
    const alerts = [], errors = [], blobs = [], links = [];
    const documentListeners = {};
    const document = {
        addEventListener: (name, handler) => { documentListeners[name] = handler; },
        getElementById: get,
        createElement: tag => { const e = new Element(tag); if (tag === 'a') links.push(e); return e; },
        createTextNode: text => Object.assign(new Element("#text"), {textContent:text}),
        createElementNS: (_, tag) => new Element(tag)
    };
    const viewportListeners = {};
    const context = vm.createContext({ document, localStorage: storage,
        innerHeight: 960,
        addEventListener: (name, handler) => { viewportListeners[name] = handler; },
        fetch: options.fetch ?? (async url => ({ ok: true, text: async () => JSON.stringify(data[url]) })),
        console: { error: (...args) => errors.push(args), warn() {}, log() {} },
        alert: message => alerts.push(message), Blob,
        URL: { createObjectURL: blob => { blobs.push(blob); return 'blob:test'; }, revokeObjectURL() {} },
        clearTimeout() {}, setTimeout: fn => { fn(); return 0; }
    });
    vm.runInContext(options.script ?? read('app.js'), context, { filename: 'app.js' });
    await new Promise(resolve => setImmediate(resolve));
    if (errors.length && !options.allowErrors) throw new Error(`App startup failed: ${errors[0]}`);
    return { get, storage, alerts, errors, blobs, links,
        keyDown(key, options = {}) {
            const event = { key, target: new Element('body'),
                preventDefault() { this.defaultPrevented = true; }, ...options };
            documentListeners.keydown?.(event);
            return event;
        },
        resizeViewport(width, height) {
            get('metro-map').parentElement.clientWidth = width;
            context.innerHeight = height;
            viewportListeners.resize?.();
        },
        evaluate: code => vm.runInContext(code, context),
        station: name => data['./data/stations.json'].find(s => s.name === name),
        group(id) { return get('metro-map').querySelector(`[data-station-id="${id}"]`); },
        async search(query) { get('search-query').value = query; await get('station-search').fire('submit'); },
        async importBackup(value, size = 100) {
            get('backup-file').files = [{ size, text: async () => typeof value === 'string' ? value : JSON.stringify(value) }];
            await get('backup-file').fire('change');
        },
        async single(id) {
            get('display-mode').value = 'single'; await get('display-mode').fire('change');
            get('line-select').value = id; await get('line-select').fire('change');
        }
    };
}

module.exports = { createApp, read, data, Element };
