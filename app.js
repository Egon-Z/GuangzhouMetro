
const STORAGE_KEY = "guangzhouMetroVisited";
const RECORD_STORAGE_KEY = "guangzhouMetroRecords";


const displayModeSelect = document.getElementById("display-mode");
const metroMap = document.getElementById("metro-map");
const lineSelect = document.getElementById("line-select");
const stationList = document.getElementById("station-list");
const visitedCount = document.getElementById("visited-count");
const totalCount = document.getElementById("total-count");
const currentLineTitle = document.getElementById("current-line-title");
// 站点记录窗口元素
const recordDialog = document.getElementById("station-record-dialog");
const recordStationName = document.getElementById("record-station-name");
const recordDate = document.getElementById("record-date");
const recordNote = document.getElementById("record-note");
const saveRecordButton = document.getElementById("save-record");
const cancelVisitButton = document.getElementById("cancel-visit");
const closeRecordButton = document.getElementById("close-record");

const completionRate = document.getElementById("completion-rate");
const lineStatistics = document.getElementById("line-statistics");
const stationRecordList = document.getElementById("station-record-list");



let visitedStations = loadVisitedStations();
let stationRecords = loadStationRecords();
let currentStations = [];
let currentLineId = "line_1";
let displayMode = "all";
let allLines = [];
let allStations = [];
let allLayouts = {};
let lineStatisticsExpanded = false;
let editingStation = null;
let mapLayer = null;// 地图缩放图层
// 地图缩放状态
let mapScale = 1;
let mapTranslateX = 0;
let mapTranslateY = 0;

const ZOOM_FACTOR = 1.25;
const MAX_READABLE_ZOOM = 3;
let lastFitMapWidth = 0;

// 读取站点详细记录
function loadStationRecords() {
    try {
        const saved = localStorage.getItem(RECORD_STORAGE_KEY);
        return saved ? JSON.parse(saved) : {};
    } catch (error) {
        console.error("读取站点记录失败：", error);
        return {};
    }
}

// 读取本地打卡记录
function loadVisitedStations() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return new Set(saved ? JSON.parse(saved) : []);
    } catch (error) {
        console.error("读取打卡记录失败：", error);
        return new Set();
    }
}



// 更新统计
const progressButton = document.getElementById("route-progress");
progressButton.setAttribute("aria-pressed", "true");
let sections = [];
let journeyEdges = null;
let journeyPoints = [];
// 官桥北是城际站；仅下列两座地铁站构成独立的站内步行换乘边。
const walkingLine = {id:"walk_transfer", name:"站内步行换乘", color:"#74818c"};
const walkingPairs = [["line_5_08", "jianshe_liumalu"]];
const isWalkPair = (a,b) => walkingPairs.some(([x,y]) => (a===x && b===y) || (a===y && b===x));
const routeLine = id => id===walkingLine.id ? walkingLine : allLines.find(l => l.id===id);
progressButton.addEventListener("click", () => {
    progressButton.setAttribute("aria-pressed", String(progressButton.getAttribute("aria-pressed") !== "true"));
    refreshSections();
});

function refreshSections() {
    metroMap.classList.toggle("planning", !!journeyEdges);
    const enabled = progressButton.getAttribute("aria-pressed") === "true";
    let count = 0;
    for (const {from, to, path, lineId, startId, endId} of sections) {
        const complete = visitedStations.has(startId) && visitedStations.has(endId);
        if (complete) count++;
        const lit = journeyEdges ? journeyEdges.has([lineId,from,to].join(":")) : enabled && complete;
        path.setAttribute("display", lit ? "inline" : "none");
    }
    for (const path of metroMap.querySelectorAll(".walk-connector")) {
        const [a,b] = path.getAttribute("data-walk").split(":");
        path.setAttribute("stroke", journeyEdges?.has([walkingLine.id,a,b].join(":")) ? "#f39c12" : "#74818c");
    }
    metroMap.classList.toggle("show-progress", !!journeyEdges || enabled && count > 0);
    document.getElementById("route-summary").textContent = journeyEdges ? "正在显示规划路线" :
        `已点亮 ${count} / ${sections.length} 段 · 相邻在营站均打卡即点亮`;
}

const dashboard = id => document.getElementById(id);
const systemTheme = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
const themeButtons = {system:"theme-auto", light:"theme-light", dark:"theme"};
let themeMode = "system";
try {
    const saved = localStorage.getItem("metroTheme");
    if (Object.hasOwn(themeButtons, saved)) themeMode = saved;
} catch { /* 未开放存储时跟随系统 */ }
function applyTheme(prefersDark = !!systemTheme?.matches) {
    const dark = themeMode === "dark" || (themeMode === "system" && prefersDark);
    dashboard("page").classList.toggle("dark", dark);
    for (const [mode,id] of Object.entries(themeButtons))
        dashboard(id).setAttribute("aria-pressed", String(mode === themeMode));
    if (mapLayer) updateZoomStatus();
}
applyTheme();
systemTheme?.addEventListener?.("change", event => {
    if (themeMode === "system") applyTheme(event.matches);
});
for (const [mode,id] of Object.entries(themeButtons)) {
    dashboard(id).addEventListener("click", () => {
        themeMode = mode;
        applyTheme();
        try { localStorage.setItem("metroTheme", mode); }
        catch { /* 存储不可用时仍可切换当前页面 */ }
    });
}

let ranked = true;
dashboard("rank-order").addEventListener("click", () => {
    ranked = !ranked;
    dashboard("rank-order").setAttribute("aria-pressed", String(ranked));
    updateStatistics();
});

let month = getLocalDate().slice(0, 7);
let selectedDay = "";
function showMonth(value) {
    month = value;
    selectedDay = "";
    renderCalendar();
}
function shiftMonth(delta) {
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + delta);
    if (date.getUTCFullYear() > 0 && date.getUTCFullYear() < 10000)
        showMonth(date.toISOString().slice(0, 7));
}
dashboard("prev-month").addEventListener("click", () => shiftMonth(-1));
dashboard("next-month").addEventListener("click", () => shiftMonth(1));
dashboard("today").addEventListener("click", () => showMonth(getLocalDate().slice(0,7)));

function renderCalendar() {
    const days = new Map(), months = new Map();
    for (const {id, name} of allStations) {
        const date = stationRecords[id]?.date;
        if (!visitedStations.has(id) || !date) continue;
        if (!days.has(date)) days.set(date, []);
        days.get(date).push(name);
        const key = date.slice(0,7);
        months.set(key, (months.get(key) || 0) + 1);
    }
    const grid = dashboard("calendar");
    grid.replaceChildren();
    const first = new Date(month + "-01T00:00:00Z");
    const start = (first.getUTCDay() + 6) % 7 + 1;
    first.setUTCMonth(first.getUTCMonth() + 1, 0);
    const today = getLocalDate();
    dashboard("home-month").textContent = months.get(today.slice(0,7)) || 0;
    dashboard("month-title").textContent = month.replace("-", " 年 ") + " 月 · 新增 " + (months.get(month) || 0) + " 站";
    const info = dashboard("day-info");
    info.textContent = months.has(month) ? "选择有颜色的日期查看站名" : "本月暂无打卡记录";
    for (let day = 1; day <= first.getUTCDate(); day++) {
        const date = month + "-" + String(day).padStart(2, "0");
        const names = days.get(date);
        const cell = document.createElement(names ? "button" : "span");
        cell.textContent = day;
        if (day === 1) cell.style.gridColumnStart = start;
        if (date === today) cell.setAttribute("aria-current", "date");
        if (names) {
            cell.setAttribute("aria-label", date + " 打卡 " + names.length + " 站");
            cell.setAttribute("aria-pressed", String(selectedDay === date));
            const detail = day + " 日 · " + names.length + " 站　" + names.join("、");
            if (selectedDay === date) info.textContent = detail;
            cell.addEventListener("click", () => {
                selectedDay = date;
                for (const button of grid.children) {
                    if (button.tagName.toLowerCase() === "button") button.setAttribute("aria-pressed", String(button === cell));
                }
                info.textContent = detail;
            });
        }
        grid.appendChild(cell);
    }
    const list = dashboard("months");
    list.replaceChildren();
    const max = Math.max(1, ...months.values());
    for (const key of [...months.keys()].sort().reverse()) {
        const row = document.createElement("button");
        row.textContent = key + "　" + months.get(key) + " 站";
        row.style.setProperty("--share", months.get(key) / max * 100 + "%");
        row.addEventListener("click", () => showMonth(key));
        list.appendChild(row);
    }
    if (!months.size) list.textContent = "打卡后可查看各月新增站数";
}

function inService(station) {
    return station && station.status !== "temporarily_closed";
}
function updateStatistics() {
    const active = allStations.filter(inService);
    const done = active.filter(s => visitedStations.has(s.id)).length;
    const percent = active.length ? Math.round(done * 1000 / active.length) / 10 : 0;
    dashboard("home-visited").textContent = done;
    dashboard("home-total").textContent = active.length;
    dashboard("home-remaining").textContent = active.length - done;
    dashboard("home-rate").textContent = percent + "%";
    dashboard("home-fill").style.width = percent + "%";
    refreshSections();
    renderCalendar();
    dashboard("progress-heading").textContent = displayMode === "all" ? "全网打卡进度" : currentLineTitle.textContent + "打卡进度";

    // 统计当前显示范围内的打卡数量
    const operating = currentStations.filter(inService);
    const total = operating.length;
    const visited = operating.filter(
        station => visitedStations.has(station.id)
    ).length;

    const rate = total === 0
        ? 0
        : Math.round((visited / total) * 1000) / 10;

    visitedCount.textContent = visited;
    totalCount.textContent = total;
    completionRate.textContent = `${rate}%`;

    // 分别统计每条线路
    lineStatistics.replaceChildren();

    const totals = new Map(), counts = new Map();
    for (const line of allLines) {
        const ids = line.stationIds.filter(id => inService(stopIndex.get(id)));
        totals.set(line, ids.length);
        counts.set(line, ids.filter(id => visitedStations.has(id)).length);
    }
    const ratio = line => counts.get(line) / (totals.get(line) || 1);
    const remaining = line => totals.get(line) - counts.get(line);
    const completed = allLines.filter(line => totals.get(line) && !remaining(line)).length;
    const closest = allLines.filter(line => remaining(line) && counts.get(line))
        .sort((a,b) => remaining(a) - remaining(b) || ratio(b) - ratio(a))[0];
    dashboard("complete-count").textContent = completed + " / " + allLines.length + " 条已完成";
    const next = dashboard("closest-line");
    next.hidden = !closest;
    if (closest) {
        next.textContent = closest.name + " · 还差 " + remaining(closest) + " 站";
        next.style.setProperty("--line", closest.color);
    }
    dashboard("excluded-stops").textContent = allStations.length === active.length ? "" :
        allStations.filter(s => !inService(s)).map(s => s.name).join("、") + "暂停服务，保留历史记录，不计入完成率。";
    const ordered = ranked ? [...allLines].sort((a,b) => ratio(b) - ratio(a)) : allLines;
    ordered.slice(0, lineStatisticsExpanded ? ordered.length : 5).forEach((line, index) => {

        const lineTotal = totals.get(line);

        const lineVisited = counts.get(line);

        const lineRate = lineTotal === 0
            ? 0
            : Math.round((lineVisited / lineTotal) * 100);


        const row = document.createElement("div");
        row.className = "line-stat-row";

        // 线路名称和完成率
        const info = document.createElement("div");
        info.className = "line-stat-info";

        const name = document.createElement("span");
        name.textContent = (ranked ? String(index + 1).padStart(2, "0") + "　" : "") + line.name;
        name.style.setProperty("--line", line.color);

        const progressText = document.createElement("span");
        progressText.textContent =
            `${lineVisited}/${lineTotal} 站 · ${lineRate}%`;

        if (lineTotal && lineVisited === lineTotal) {
            const badge = document.createElement("small");
            badge.className = "line-complete";
            badge.textContent = "✓ 全线完成";
            name.appendChild(badge);
        }
        info.append(name, progressText);

        // 进度条
        const progressBar = document.createElement("div");
        progressBar.className = "line-progress-bar";

        const progressFill = document.createElement("div");
        progressFill.className = "line-progress-fill";
        progressFill.style.width = `${lineRate}%`;
        progressFill.style.backgroundColor = line.color;
        progressFill.style.setProperty("--night-line", nightColor(line.color));

        progressBar.appendChild(progressFill);

        row.append(info, progressBar);
        lineStatistics.appendChild(row);

    });
    const toggle = document.getElementById("toggle-line-statistics");
    toggle.hidden = allLines.length <= 5;
    toggle.setAttribute("aria-expanded", String(lineStatisticsExpanded));
    toggle.textContent = lineStatisticsExpanded
        ? "收起（显示前 5 条）"
        : `展开全部 ${allLines.length} 条线路`;
}

document.getElementById("toggle-line-statistics").addEventListener("click", () => {
    lineStatisticsExpanded = !lineStatisticsExpanded;
    updateStatistics();
});


// 同一换乘站可能在“全部线路”中出现多次，状态要一起更新。
function syncStationMarkers(stationId) {
    if (!mapLayer) return;

    mapLayer.querySelectorAll(".station-group").forEach(group => {
        const id = group.getAttribute("data-station-id");
        if (stationId && id !== stationId) return;

        const visited = visitedStations.has(id);
        group.querySelector(".station-marker")?.classList.toggle("visited", visited);
        group.setAttribute("aria-pressed", String(visited));
    });
}

// 点击站点时切换打卡状态
function toggleStation(station, marker, group) {
    if (visitedStations.has(station.id)) {
        // 已打卡：打开编辑窗口
        openStationRecord(station, marker, group);
    } else {
        // 未打卡：添加打卡记录
        const visited = new Set(visitedStations).add(station.id);
        const records = {...stationRecords, [station.id]: {date: getLocalDate(), note: ""}};
        try { commitRecords(visited, records, favorites, "打卡 " + station.name, station); }
        catch (error) { alert(error.message); return; }

        // 自动打开编辑窗口
        openStationRecord(station, marker, group);
    }
}

// 创建 SVG 元素
// 提亮对深色底图反差不足的线路，保持亮黄、橙色等原色。
const nightPalette = {
    "#0065B3":"#459FE8", "#018237":"#39B772", "#C5003E":"#F75478",
    "#741D51":"#CC69A2", "#008187":"#2DB6B6", "#0F4524":"#70AA88",
    "#818530":"#B8BA57", "#871C2A":"#E87572", "#2249A3":"#7196FA",
    "#0C1335":"#939AD2", "#B35A1F":"#DB894F"
};
function nightColor(color) {
    return nightPalette[color] || color;
}
function createSvgElement(tag, attributes = {}) {
    const element = document.createElementNS(
        "http://www.w3.org/2000/svg",
        tag
    );

    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, value);
    }
    if (typeof attributes.stroke === "string" && attributes.stroke.startsWith("#"))
        element.style.setProperty("--night-line", nightColor(attributes.stroke));

    return element;
}

// 依次寻找不与已放置站名相交的位置，并同步调整引导线。
function placeStationLabels() {
    if (!mapLayer) return;

    const groups = [...mapLayer.querySelectorAll(".station-group")];
    const placed = [];
    const markers = groups.map(group => {
        const marker = group.querySelector(".station-marker");
        return {
            group,
            x: Number(marker.getAttribute("cx")) - 9,
            y: Number(marker.getAttribute("cy")) - 9,
            width: 18,
            height: 18
        };
    });
    const directions = ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"];
    const distances = [36, 44, 52, 64, 80, 104, 136, 176, 232, 304, 400];
    const gap = 6;

    function overlaps(a, b) {
        return a.x < b.x + b.width + gap &&
            a.x + a.width + gap > b.x &&
            a.y < b.y + b.height + gap &&
            a.y + a.height + gap > b.y;
    }

    groups.forEach(group => {
        const marker = group.querySelector(".station-marker");
        const label = group.querySelector(".station-label");
        const connector = group.querySelector(".station-connector");
        const x = Number(marker.getAttribute("cx"));
        const y = Number(marker.getAttribute("cy"));
        const preferred = group.getAttribute("data-label-position");
        const choices = [preferred, ...directions.filter(item => item !== preferred)];
        let found = false;

        for (const distance of distances) {
            for (const direction of choices) {
                let labelX = x;
                let labelY = y;
                let anchor = "middle";
                let lineX1 = x;
                let lineY1 = y;
                let lineX2 = x;
                let lineY2 = y;

                if (direction.includes("-")) {
                    const left = direction.endsWith("left");
                    const above = direction.startsWith("top");
                    labelX = x + (left ? -distance : distance);
                    labelY = y + (above ? -distance : distance + 5);
                    anchor = left ? "end" : "start";
                    lineX1 = x + (left ? -8 : 8);
                    lineY1 = y + (above ? -8 : 8);
                    lineX2 = labelX + (left ? 5 : -5);
                    lineY2 = labelY + (above ? 7 : -17);
                } else if (direction === "top") {
                    labelY = y - distance;
                    lineY1 = y - 10;
                    lineY2 = labelY + 7;
                } else if (direction === "bottom") {
                    labelY = y + distance + 5;
                    lineY1 = y + 10;
                    lineY2 = labelY - 17;
                } else if (direction === "left") {
                    labelX = x - distance;
                    labelY = y + 5;
                    anchor = "end";
                    lineX1 = x - 10;
                    lineX2 = labelX + 5;
                } else {
                    labelX = x + distance;
                    labelY = y + 5;
                    anchor = "start";
                    lineX1 = x + 10;
                    lineX2 = labelX - 5;
                }

                label.setAttribute("x", labelX);
                label.setAttribute("y", labelY);
                label.setAttribute("text-anchor", anchor);
                const box = label.getBBox();
                if (placed.some(other => overlaps(box, other))) continue;
                if (markers.some(other => other.group !== group && overlaps(box, other))) continue;

                connector.setAttribute("x1", lineX1);
                connector.setAttribute("y1", lineY1);
                connector.setAttribute("x2", lineX2);
                connector.setAttribute("y2", lineY2);
                placed.push(box);
                found = true;
                break;
            }
            if (found) break;
        }

        if (!found) {
            // 预设位置都放不下时，扩展画布右侧，仍保证站名不会相互覆盖。
            const viewBoxRight = metroMap.viewBox.baseVal.x + metroMap.viewBox.baseVal.width;
            const rightmostLabel = Math.max(
                viewBoxRight,
                ...placed.map(box => box.x + box.width)
            );
            const labelX = rightmostLabel + gap + 24;
            label.setAttribute("x", labelX);
            label.setAttribute("y", y + 5);
            label.setAttribute("text-anchor", "start");
            connector.setAttribute("x1", x + 10);
            connector.setAttribute("y1", y);
            connector.setAttribute("x2", labelX - 5);
            connector.setAttribute("y2", y);
            placed.push(label.getBBox());
        }
    });

    // 极端密集区域的站名如果超出原画布，扩大画布以免文字被裁切。
    const viewBox = metroMap.viewBox.baseVal;
    const left = Math.min(viewBox.x, ...placed.map(box => box.x - gap));
    const top = Math.min(viewBox.y, ...placed.map(box => box.y - gap));
    const right = Math.max(viewBox.x + viewBox.width, ...placed.map(box => box.x + box.width + gap));
    const bottom = Math.max(viewBox.y + viewBox.height, ...placed.map(box => box.y + box.height + gap));
    metroMap.setAttribute("viewBox", `${left} ${top} ${right - left} ${bottom - top}`);
}

//绘制线路图

function renderMetroMap(stations, layout, line, append = false, drawnStations = new Set()) {
    if (!append) {
        metroMap.replaceChildren();

        mapLayer = createSvgElement("g", {
            class: "map-layer"
        });

        metroMap.appendChild(mapLayer);
        updateMapTransform();
    }
    // 根据当前线路设置颜色，供 CSS 中的线路和站点使用
    metroMap.style.setProperty(
        "--current-line-color",
        line.color
    );

    if (stations.length === 0) {
        return;
    }

    // 从布局数据中按站点 ID 获取坐标
    const positions = stations.map(station => {
        const position = layout.stations[station.id];

        if (!position) {
            throw new Error(
                `布局文件缺少站点：${station.name}（${station.id}）`
            );
        }

        return position;
    });



    // 绘制线路：圆角转弯 + 站点周围留白
    const points = positions.map(position => ({
        x: position.x,
        y: position.y
    }));

    const stationGap = 10;
    const radius = 12;

    let pathData = layout.pathPoints?.length > 1
        ? roundedRoute(layout.pathPoints, stations.flatMap((s, i) => s.lineIds.length > 1 ? [positions[i]] : []))
        : "";

    if (points.length >= 2 && !layout.pathPoints) {
        // 每个转弯点的进入点和离开点
        const corners = points.map((current, i) => {
            if (i === 0 || i === points.length - 1) {
                return { start: current, end: current };
            }

            const previous = points[i - 1];
            const next = points[i + 1];

            const dx1 = current.x - previous.x;
            const dy1 = current.y - previous.y;
            const dx2 = next.x - current.x;
            const dy2 = next.y - current.y;

            const len1 = Math.hypot(dx1, dy1);
            const len2 = Math.hypot(dx2, dy2);

            if (len1 === 0 || len2 === 0) {
                return { start: current, end: current };
            }

            const cut = Math.min(radius, len1 / 2, len2 / 2);

            return {
                start: {
                    x: current.x - dx1 / len1 * cut,
                    y: current.y - dy1 / len1 * cut
                },
                end: {
                    x: current.x + dx2 / len2 * cut,
                    y: current.y + dy2 / len2 * cut
                }
            };
        });

        // 首站从圆圈边缘开始
        const first = points[0];
        const second = points[1];
        const firstLength = Math.hypot(second.x - first.x, second.y - first.y);

        const firstStart = {
            x: first.x + (second.x - first.x) / firstLength * stationGap,
            y: first.y + (second.y - first.y) / firstLength * stationGap
        };

        pathData = `M ${firstStart.x} ${firstStart.y}`;

        for (let i = 1; i < points.length - 1; i++) {
            const corner = corners[i];

            pathData += ` L ${corner.start.x} ${corner.start.y}`;
            pathData += ` Q ${points[i].x} ${points[i].y} ${corner.end.x} ${corner.end.y}`;
        }

        // 末站也在圆圈边缘结束
        const last = points[points.length - 1];
        const previous = points[points.length - 2];
        const lastLength = Math.hypot(last.x - previous.x, last.y - previous.y);

        const lastEnd = {
            x: last.x - (last.x - previous.x) / lastLength * stationGap,
            y: last.y - (last.y - previous.y) / lastLength * stationGap
        };

        pathData += ` L ${lastEnd.x} ${lastEnd.y}`;
    }

    const path = createSvgElement("path", {
        d: pathData,
        class: "metro-line route-stroke",
        stroke: line.color
    });

    path.setAttribute("data-track", line.id);
    const separation = createSvgElement("path", {
        d: pathData,
        class: "metro-line-separation",
        fill: "none",
        stroke: "white",
        "vector-effect": "non-scaling-stroke",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "pointer-events": "none"
    });

    // 让所有线路都处于站点图形下方
    const firstStation = mapLayer.querySelector(".station-group");

    if (firstStation) {
        mapLayer.insertBefore(separation, firstStation);
        mapLayer.insertBefore(path, firstStation);
    } else {
        mapLayer.appendChild(separation);
        mapLayer.appendChild(path);
    }



    // 绘制站点
    stations.forEach((station, index) => {
        // 同一线路的主线与支线共用换乘站图形。
        if (drawnStations.has(station.id)) return;
        drawnStations.add(station.id);
        const position = positions[index];
        const { x, y } = position;
        const displayName = station.status === "temporarily_closed"
            ? `${station.name}（暂停服务）`
            : station.name;

        // 布局数据支持站名放在站点的上、下、左、右四侧。
        const labelPosition = position.labelPosition || "top";
        const sideLabel = labelPosition === "left" || labelPosition === "right";
        const labelAbove = labelPosition === "top";
        const labelX = sideLabel
            ? x + (labelPosition === "left" ? -24 : 24)
            : x;
        const labelY = sideLabel ? y + 5 : (labelAbove ? y - 25 : y + 30);
        const labelAnchor = labelPosition === "left"
            ? "end"
            : (labelPosition === "right" ? "start" : "middle");

        const group = createSvgElement("g", {
            "data-station-id": station.id,
            "data-label-position": labelPosition,
            class: "station-group",
            tabindex: "0",
            role: "button",
            "aria-label": displayName,
            "aria-pressed": String(visitedStations.has(station.id))
        });
        group.style.setProperty("--current-line-color", line.color);
        group.style.setProperty("--night-line", nightColor(line.color));
        group.classList.toggle("interchange", station.lineIds.length > 1);

        const connector = createSvgElement("line", {
            x1: sideLabel ? x + (labelPosition === "left" ? -9 : 9) : x,
            y1: sideLabel ? y : (labelAbove ? y - 9 : y + 9),
            x2: sideLabel ? x + (labelPosition === "left" ? -17 : 17) : x,
            y2: sideLabel ? y : (labelAbove ? labelY + 7 : labelY - 17),
            class: "station-connector"
        });

        // 白色遮罩：盖住下方穿过站点的线路
        const halo = createSvgElement("circle", {
            cx: x,
            cy: y,
            r: 11,
            fill: "#ffffff",
            stroke: "none",
            "pointer-events": "none"
        });

        const marker = createSvgElement("circle", {
            cx: x,
            cy: y,
            r: 8,
            class: "station-marker"
        });

        marker.classList.toggle(
            "visited",
            visitedStations.has(station.id)
        );

        const label = createSvgElement("text", {
            x: labelX,
            y: labelY,
            class: "station-label",
            "text-anchor": labelAnchor
        });

        label.textContent = displayName;

        group.appendChild(connector);
        group.appendChild(halo);
        if (station.lineIds.length > 1) {
            group.appendChild(createSvgElement("circle", {
                cx: x, cy: y, r: 12, fill: "white", stroke: "#263238",
                "stroke-width": 2, "pointer-events": "none"
            }));
        }
        group.appendChild(marker);
        const star = createSvgElement("text", {x, y, class:"map-star", "aria-hidden":"true","text-anchor":"middle","dy":".35em"});
        star.textContent = "★";
        group.appendChild(star);
        group.appendChild(createSvgElement("circle", {
            cx:x, cy:y, r:18, fill:"transparent", class:"station-hit"
        }));
        group.appendChild(label);

        group.addEventListener("pointerenter", event => {
            if (event.pointerType === "mouse" && !event.buttons && !isDraggingMap)
                showStationTip(station, event);
        });
        group.addEventListener("pointerleave", hideStationTip);
        group.addEventListener("pointercancel", cancelStationTap);
        group.addEventListener("contextmenu", event => {
            event.preventDefault();
            if (fingers.size > 1) return;
            showStationActions(station);
        });
        group.addEventListener("click", event => {
            if (actionDialog.open || recordDialog.open) return;
            if (event.detail && Date.now() < suppressTapUntil) return;
            handleStationTap(event, station, marker, group);
        });

        group.addEventListener("keydown", event => {
            if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault();
                return showStationActions(station);
            }
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleStation(station, marker, group);
            }
        });

        mapLayer.appendChild(group);
    });

}



// 读取线路和车站数据


// 图节点区分到达线路及支线，避免提前丢弃后续无需换乘的走法。
const stopIndex = new Map();
const network = new Map();
const originInput = dashboard("origin");
const destinationInput = dashboard("destination");
const itinerary = dashboard("itinerary");

function buildNetwork() {
    for (const station of allStations) {
        stopIndex.set(station.id, station);
        network.set(station.id, []);
        if (station.status === "temporarily_closed") continue;
        const option = document.createElement("option");
        option.value = station.name;
        dashboard("stops").appendChild(option);
    }
    for (const line of allLines) {
        for (const segment of line.segments || [line.stationIds]) {
            for (let i = 1; i < segment.length; i++) {
                const a = segment[i-1], b = segment[i];
                network.get(a).push({to:b, line, segment});
                network.get(b).push({to:a, line, segment});
            }
        }
    }
    for (const segment of walkingPairs) {
        const [a,b] = segment;
        if (!network.has(a) || !network.has(b)) continue;
        network.get(a).push({to:b,line:walkingLine,segment});
        network.get(b).push({to:a,line:walkingLine,segment});
    }
}

function findJourney(start, end, fewStops) {
    const queue = [{id:start, changes:0, stops:0, walks:0, previous:null}];
    const seen = new Set();
    const compare = (a,b) => fewStops
        ? a.stops - b.stops || a.changes - b.changes || a.walks-b.walks
        : a.changes - b.changes || a.stops - b.stops || a.walks-b.walks;
    while (queue.length) {
        queue.sort(compare);
        const node = queue.shift();
        const key = node.id + ":" + node.line?.id + ":" + node.segment?.[0];
        if (seen.has(key)) continue;
        seen.add(key);
        if (node.id === end) return node;
        for (const {to, line, segment} of network.get(node.id)) {
            const change = node.segment && node.segment !== segment && node.line !== walkingLine;
            const walking = line === walkingLine;
            if (change && stopIndex.get(node.id).status === "temporarily_closed") continue;
            queue.push({id:to, line, segment, previous:node,
                changes:node.changes + (change ? 1 : 0),
                stops:node.stops + (walking || stopIndex.get(to).status === "temporarily_closed" ? 0 : 1),
                walks:node.walks + (walking ? 1 : 0)});
        }
    }
    return null;
}

const actionDialog = dashboard("station-actions");
let actionStation;
const highlighted = new Set();
let multiPick = false;
let sharedRuns = [];
let pressedTrack = null;
const filterLabels = {all:"全部站点",visited:"已打卡",unvisited:"未打卡",favorite:"仅收藏"};
function matchesFilter(id) {
    switch (dashboard("station-filter").value) {
        case "visited": return visitedStations.has(id);
        case "unvisited": return inService(stopIndex.get(id)) && !visitedStations.has(id);
        case "favorite": return favorites.has(id);
        default: return true;
    }
}
function refreshMapOptions() {
    if (!mapLayer) return;
    const mode = dashboard("station-filter").value || "all";
    const active = highlighted.size > 0;
    renderPickedLines();
    let count = 0;
    for (const group of mapLayer.querySelectorAll(".station-group")) {
        const id = group.getAttribute("data-station-id");
        const match = matchesFilter(id);
        if (match) count++;
        group.classList.toggle("filtered-out", !match);
        group.classList.toggle("starred", favorites.has(id));
        group.classList.toggle("dimmed", active && !stopIndex.get(id)?.lineIds.some(line => highlighted.has(line)));
    }
    dashboard("filter-clear").hidden = mode === "all";
    dashboard("filter-clear").textContent = filterLabels[mode] + " " + count + " 站 ×";
    // 后绘制线路的白色描边会遮住共线段。把选中线路重绘在轨道之上、站点之下。
    const foreground = mapLayer.querySelector(".highlight-layer");
    foreground?.replaceChildren();
    for (const path of mapLayer.querySelectorAll(".metro-line")) {
        const selected = highlighted.has(path.getAttribute("data-track"));
        path.classList.toggle("dimmed", active && !selected);
        path.classList.toggle("emphasized", selected);
        if (selected) {
            foreground.appendChild(createSvgElement("path", {
                class: "highlight-track emphasized route-stroke", d: path.getAttribute("d"), stroke: path.getAttribute("stroke")
            }));
        }
    }
    for (const {path,lineId} of sections)
        path.classList.toggle("dimmed", active && !highlighted.has(lineId));
    for (const item of dashboard("map-line-legend").children)
        item.setAttribute("aria-pressed", String(highlighted.has(item.getAttribute("data-track"))));
    updateZoomStatus();
}
function renderPickedLines() {
    const bar = dashboard("picked-bar");
    const list = dashboard("picked-lines");
    bar.hidden = dashboard("highlight-clear").hidden = !highlighted.size;
    dashboard("pick-one").setAttribute("aria-pressed", String(!multiPick));
    dashboard("pick-many").setAttribute("aria-pressed", String(multiPick));
    const key = [...highlighted].join(",");
    if (list.getAttribute("data-selection") !== key) {
        list.setAttribute("data-selection", key);
        list.replaceChildren();
        for (const id of highlighted) {
            const line = allLines.find(l => l.id === id);
            const button = document.createElement("button");
            button.textContent = line.name + " ×";
            button.style.setProperty("--line", line.color);
            button.setAttribute("aria-label", "取消高亮" + line.name);
            button.addEventListener("click", () => {
                highlighted.delete(id);
                refreshMapOptions();
            });
            list.appendChild(button);
        }
        list.scrollLeft = list.scrollWidth || 0;
    }
}
function setPickMode(multiple) {
    multiPick = multiple;
    if (!multiple && highlighted.size > 1) {
        const last = [...highlighted].at(-1);
        highlighted.clear();
        highlighted.add(last);
    }
    refreshMapOptions();
}
dashboard("pick-one").addEventListener("click", () => setPickMode(false));
dashboard("pick-many").addEventListener("click", () => setPickMode(true));

function highlightLine(track, fromLegend = false) {
    if (displayMode !== "all") {
        displayModeSelect.value = "all";
        displayModeSelect.dispatchEvent(new Event("change"));
    }
    if (journeyEdges) clearJourney();
    const ids = track ? track.split(",") : [];
    const remove = ids.length === 1 && highlighted.has(track) && (multiPick || highlighted.size === 1);
    if (!multiPick || !track) highlighted.clear();
    if (remove) highlighted.delete(track);
    else for (const id of ids) highlighted.add(id);
    if (!multiPick || !fromLegend) openDrawer(null);
    refreshMapOptions();
}
dashboard("highlight-clear").addEventListener("click", () => highlightLine(""));
dashboard("station-filter").addEventListener("change", () => {
    refreshMapOptions();
    openDrawer(null);
});
dashboard("filter-clear").addEventListener("click", () => {
    dashboard("station-filter").value = "all";
    refreshMapOptions();
});
function showStationActions(station) {
    cancelStationTap();
    if (actionDialog.open) return;
    actionStation = station;
    suppressTapUntil = Date.now() + 600;
    dashboard("action-title").textContent = station.name;
    dashboard("action-lines").textContent = allLines.filter(l => station.lineIds.includes(l.id)).map(l => l.name).join(" · ");
    const closed = station.status === "temporarily_closed";
    dashboard("action-visit").textContent = visitedStations.has(station.id) ? "编辑日期与备注" : "打卡并写备注";
    dashboard("action-visit").disabled = closed && !visitedStations.has(station.id);
    dashboard("action-star").textContent = favorites.has(station.id) ? "★ 取消收藏" : "☆ 收藏站点";
    dashboard("action-start").disabled = dashboard("action-end").disabled = closed;
    actionDialog.showModal();
}
dashboard("action-close").addEventListener("click", () => actionDialog.close());
dashboard("action-visit").addEventListener("click", () => {
    actionDialog.close();
    toggleStation(actionStation, null, null);
});
dashboard("action-star").addEventListener("click", () => {
    actionDialog.close();
    setFavorite(actionStation, !favorites.has(actionStation.id));
});
for (const [key, input] of [["action-start", originInput], ["action-end", destinationInput]]) {
    dashboard(key).addEventListener("click", () => {
        actionDialog.close();
        if (expandedMap) toggleMapStage();
        clearJourney();
        openDrawer("plan");
        input.value = actionStation.name;
        (input === originInput ? destinationInput : originInput).focus();
    });
}

const favoriteKey = "guangzhouMetroFavorites";
let favorites = new Set();
try {
    const ids = JSON.parse(localStorage.getItem(favoriteKey));
    if (Array.isArray(ids)) favorites = new Set(ids.filter(id => typeof id === "string"));
} catch { /* 未启用本地存储时仍可浏览地图 */ }
let focusedStation = null;
let visibleDays = 5;
let routeIds = [];
let batchChoices = [];

function updateStars() {
    for (const [key, station] of [["favorite-map", focusedStation], ["favorite-record", editingStation?.station]]) {
        const star = dashboard(key);
        star.hidden = !station;
        if (!station) continue;
        const saved = favorites.has(station.id);
        star.textContent = (saved ? "已收藏" : "收藏") + (key === "favorite-map" ? " " + station.name : "站点");
        const icon = createSvgElement("svg", {viewBox:"0 0 24 24", "aria-hidden":"true", class:"ui-icon"});
        icon.appendChild(createSvgElement("path", {d:"M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.7-4.6 6.5-.9Z"}));
        star.appendChild(icon);
        star.setAttribute("aria-pressed", String(saved));
    }
}

function setFavorite(station, add) {
    if (!station) return;
    const next = new Set(favorites);
    if (add) next.add(station.id);
    else next.delete(station.id);
    try { localStorage.setItem(favoriteKey, JSON.stringify([...next])); }
    catch { alert("无法保存收藏，请检查浏览器存储空间。"); return; }
    favorites = next;
    dashboard("favorite-status").textContent = station.name + (add ? " 已收藏" : " 已取消收藏");
    renderFavorites();
}
function renderFavorites() {
    updateStars();
    refreshMapOptions();
    const list = dashboard("favorites");
    list.replaceChildren();
    const stations = [...favorites].reverse().map(id => stopIndex.get(id)).filter(Boolean);
    dashboard("favorite-count").textContent = stations.length + " 站";
    dashboard("home-stars").textContent = stations.length;
    if (!stations.length) list.textContent = "收藏不会计入打卡进度。也可以在地图搜索站点后收藏。";
    for (const station of stations) {
        const row = document.createElement("div");
        const locate = document.createElement("button");
        locate.textContent = station.name + (visitedStations.has(station.id) ? " · 已打卡" : " · 想去");
        locate.title = "在地图中查看";
        locate.addEventListener("click", () => {
            globalThis.location.hash = "map";
            switchView();
            focusStation(station.id);
        });
        const remove = document.createElement("button");
        remove.textContent = "取消收藏";
        remove.setAttribute("aria-label", "取消收藏" + station.name);
        remove.addEventListener("click", () => setFavorite(station, false));
        row.append(locate, remove);
        list.appendChild(row);
    }
}
dashboard("favorite-form").addEventListener("submit", event => {
    event.preventDefault();
    const input = dashboard("favorite-input");
    const station = allStations.find(s => s.name === input.value.trim());
    if (!station) return dashboard("favorite-status").textContent = "请输入完整站名。";
    setFavorite(station, true);
    input.value = "";
});
for (const key of ["favorite-map", "favorite-record"]) {
    dashboard(key).addEventListener("click", () => {
        const station = key === "favorite-map" ? focusedStation : editingStation?.station;
        if (station) setFavorite(station, !favorites.has(station.id));
    });
}

// 批量打卡和导入共用写入逻辑，写入失败时恢复之前的值。
let lastVisitChange = null;
function showUndo(change) {
    lastVisitChange = change;
    const history = dashboard("history-undo");
    history.hidden = !change;
    history.textContent = change ? "↶ 撤销" + change.label : "";
    const toast = dashboard("map-undo");
    toast.hidden = true;
    if (!change) return;
    const added = change.addedStation;
    const reveal = () => {
        if (lastVisitChange !== change) return;
        toast.textContent = (added ? added.name + " 已打卡" : change.label) + "　↶ 撤销";
        toast.hidden = false;
        setTimeout(() => {
            if (lastVisitChange === change) toast.hidden = true;
        }, 5000);
        if (!added || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        const group = mapLayer?.querySelector('[data-station-id="' + added.id + '"]');
        group?.querySelector(".station-marker")?.animate?.([
            { stroke: "#22c55e", strokeWidth: "2px", strokeOpacity: 1 },
            { stroke: "#22c55e", strokeWidth: "24px", strokeOpacity: 0 }
        ], {duration: 540, easing: "ease-out"});
    };
    if (added || recordDialog.open) recordDialog.addEventListener("close", reveal, {once: true});
    else reveal();
}
function undoVisit() {
    if (!lastVisitChange) return;
    const {prior, removed} = lastVisitChange;
    const visited = new Set(visitedStations);
    const records = {...stationRecords};
    for (const id of removed) {
        visited.delete(id);
        delete records[id];
    }
    for (const [id, record] of prior) {
        visited.add(id);
        if (record) records[id] = record;
    }
    try {
        commitRecords(visited, records);
        dashboard("batch-status").textContent = "已撤销";
    } catch (error) { alert(error.message); }
}
dashboard("map-undo").addEventListener("click", undoVisit);
dashboard("history-undo").addEventListener("click", undoVisit);

function commitRecords(visited, records, stars = favorites, label = "", addedStation = null, nextTrips = trips) {
    const writes = [[STORAGE_KEY, [...visited]], [RECORD_STORAGE_KEY, records]];
    if (stars !== favorites) writes.push([favoriteKey, [...stars]]);
    if (nextTrips !== trips) writes.push([tripKey, nextTrips]);
    const pending = label ? Object.entries(stationRecords)
        .filter(([id,r]) => r.album && !records[id]).map(([,r]) => r.album) : [];
    if (pending.length || lastVisitChange?.prior.some(([,r]) => r?.album))
        writes.push(["metroUndoAlbums",pending]);
    const undo = [];
    try {
        for (const [key, value] of writes) {
            const previous = localStorage.getItem(key);
            localStorage.setItem(key, JSON.stringify(value));
            undo.push([key, previous]);
        }
    } catch {
        for (const [key, previous] of undo.reverse()) {
            if (previous === null) localStorage.removeItem(key);
            else localStorage.setItem(key, previous);
        }
        throw new Error("浏览器存储空间不足，未保存。请先导出备份。");
    }
    // 取消打卡时保留上一份相册供撤销，下一次记录变动后释放。
    const expired = (lastVisitChange?.prior || []).map(([,rec]) => rec?.album).filter(Boolean);
    if (!label) for (const [id,rec] of Object.entries(stationRecords))
        if (rec.album && !records[id]) expired.push(rec.album);
    discardAlbums(expired.filter(key => !Object.values(records).some(r => r.album === key)));
    showUndo(label ? {
        label, addedStation,
        removed: [...visited].filter(id => !visitedStations.has(id)),
        prior: [...visitedStations].filter(id => !visited.has(id)).map(id => [id, stationRecords[id]])
    } : null);
    visitedStations = visited;
    stationRecords = records;
    favorites = stars;
    if (nextTrips !== trips) { trips = nextTrips; renderTrips(); }
    syncStationMarkers();
    renderStationRecords();
    updateStatistics();
}

let bulkMode = "route";
let bulkOpen = false;
function configureBulk(mode) {
    bulkMode = mode;
    dashboard("bulk-mode").value = mode;
    dashboard("journey").hidden = mode !== "route";
    dashboard("bulk-line").hidden = mode !== "line";
    dashboard("bulk-search").hidden = mode !== "manual";
    dashboard("bulk-selected").hidden = mode !== "manual";
    dashboard("batch-all-row").hidden = mode === "manual";
    dashboard("batch-title").textContent = mode === "route" ? "沿途批量打卡" : "选择打卡站点";
    dashboard("batch-hint").textContent = (mode === "route" ? "含起点和终点。" :
        mode === "line" ? "默认选中全线未打卡站点，可按需取消。" : "跨线路搜索并勾选站点。") + "已有记录不会被覆盖。";
    if (mode === "route") {
        if (!journeyEdges) clearJourney();
        if (bulkOpen) dashboard("batch").open = true;
        return;
    }
    clearJourney();
    const line = allLines.find(l => l.id === dashboard("bulk-line").value) || allLines[0];
    const ids = mode === "line" ? line.stationIds : allStations.map(s => s.id);
    routeIds = [...new Set(ids)].filter(id => stopIndex.get(id)?.status !== "temporarily_closed");
    dashboard("bulk-search").value = "";
    dashboard("batch-date").value = getLocalDate();
    dashboard("batch").hidden = false;
    dashboard("batch").open = true;
    renderBatch();
}
dashboard("bulk-mode").addEventListener("change", e => configureBulk(e.target.value));
dashboard("bulk-line").addEventListener("change", () => configureBulk("line"));
dashboard("bulk-toggle").addEventListener("click", () => {
    if (bulkOpen) return openDrawer(null);
    openDrawer("bulk");
});
function filterBatch() {
    const query = dashboard("bulk-search").value.trim();
    for (const {id, input} of batchChoices)
        input.parentElement.hidden = bulkMode === "manual" && !stopIndex.get(id).name.includes(query);
}
dashboard("bulk-search").addEventListener("input", filterBatch);

function updateBatchCount() {
    const available = batchChoices.filter(c => !c.input.disabled);
    const count = available.filter(c => c.input.checked).length;
    if (bulkMode === "manual") dashboard("bulk-selected").textContent =
        available.filter(c => c.input.checked).map(c => stopIndex.get(c.id).name).join(" · ") || "尚未选择站点";
    const all = dashboard("batch-all");
    all.checked = !!count && count === available.length;
    all.indeterminate = !!count && count < available.length;
    all.disabled = !available.length;
    dashboard("batch-confirm").disabled = !count;
    dashboard("batch-confirm").textContent = available.length ? "确认打卡 " + count + " 站" : "沿途站点已全部打卡";
}
function renderBatch() {
    const list = dashboard("batch-list");
    list.replaceChildren();
    const previous = new Map(batchChoices.map(c => [c.id, c.input.checked]));
    batchChoices = routeIds.map(id => {
        const input = document.createElement("input");
        input.type = "checkbox";
        input.disabled = visitedStations.has(id);
        input.checked = !input.disabled && (previous.get(id) ?? (bulkMode !== "manual"));
        input.addEventListener("change", updateBatchCount);
        const label = document.createElement("label");
        const name = document.createElement("span");
        name.textContent = stopIndex.get(id).name + (input.disabled ? " · 已打卡" : "");
        label.append(input, name);
        list.appendChild(label);
        return {id, input};
    });
    filterBatch();
    updateBatchCount();
}
dashboard("batch-all").addEventListener("change", event => {
    for (const {input} of batchChoices) if (!input.disabled) input.checked = event.target.checked;
    updateBatchCount();
});
dashboard("batch-confirm").addEventListener("click", () => {
    const date = dashboard("batch-date").value;
    const status = dashboard("batch-status");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return status.textContent = "请选择打卡日期。";
    const visited = new Set(visitedStations);
    const records = {...stationRecords};
    for (const {id, input} of batchChoices) {
        if (!input.checked || visited.has(id)) continue;
        visited.add(id);
        records[id] = {date, note: ""};
    }
    const count = visited.size - visitedStations.size;
    if (!count) return;
    try {
        commitRecords(visited, records, favorites, "打卡 " + count + " 站");
        status.textContent = "已新增 " + count + " 站";
    } catch (error) { status.textContent = error.message; }
});

const tripKey = "guangzhouMetroTrips";
let trips = [];
let plannedLegs = [];
function realDay(day) {
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
}
function cleanTrip(trip) {
    if (!realDay(trip?.date) || !Array.isArray(trip.legs) || !trip.legs.length || trip.legs.length > 100)
        throw new Error("行程格式不正确。");
    const legs = trip.legs.map((leg, i) => {
        const line = routeLine(leg?.line);
        if (!line || !Array.isArray(leg.ids) || leg.ids.length < 2 || leg.ids.length > 500 ||
            !(line === walkingLine ? leg.ids.length === 2 && isWalkPair(...leg.ids) : leg.ids.every(id => stopIndex.get(id)?.lineIds.includes(line.id))) ||
            (i && trip.legs[i-1].ids.at(-1) !== leg.ids[0])) throw new Error("行程站点不正确。");
        return {line:line.id, ids:leg.ids};
    });
    return {date:trip.date, legs};
}
function loadTrips() {
    try { trips = JSON.parse(localStorage.getItem(tripKey) || "[]").map(cleanTrip); }
    catch { dashboard("trip-list").textContent = "无法读取行程，请检查备份。"; return; }
    renderTrips();
}
function storeTrips(next) {
    localStorage.setItem(tripKey, JSON.stringify(next));
    trips = next;
    renderTrips();
}
function renderTrips() {
    dashboard("trip-count").textContent = trips.length + " 段";
    const list = dashboard("trip-list");
    list.replaceChildren();
    if (!trips.length) list.textContent = "在地图查询路线后，点击「保存行程」即可在这里回看。";
    const name = id => stopIndex.get(id).name;
    for (const trip of [...trips].reverse().sort((a,b) => b.date.localeCompare(a.date))) {
        const row = document.createElement("details");
        const title = document.createElement("summary");
        const legs = trip.legs;
        title.textContent = trip.date + "　" + name(legs[0].ids[0]) + " → " + name(legs.at(-1).ids.at(-1));
        row.appendChild(title);
        for (const leg of legs) {
            const line = routeLine(leg.line);
            const text = document.createElement("p");
            text.style.setProperty("--line", line.color);
            text.textContent = line.name + " · " + leg.ids.map(name).join(" → ");
            row.appendChild(text);
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "删除行程";
        remove.addEventListener("click", () => {
            if (!confirm("删除这段行程？站点打卡记录会保留。")) return;
            try { storeTrips(trips.filter(t => t !== trip)); }
            catch { alert("未能删除行程，请重试。"); }
        });
        row.appendChild(remove);
        list.appendChild(row);
    }
}
dashboard("save-trip").addEventListener("click", () => {
    const status = dashboard("trip-status");
    const date = dashboard("trip-date").value;
    if (!realDay(date)) return status.textContent = "请选择出行日期。";
    if (!plannedLegs.length) return;
    const trip = {date, legs:plannedLegs};
    if (trips.some(t => JSON.stringify(t) === JSON.stringify(trip)))
        return status.textContent = "当天已保存这段行程。";
    try {
        storeTrips([...trips, trip]);
        status.textContent = "已保存到「我的 → 我的行程」。";
    } catch { status.textContent = "保存失败，请检查存储空间。"; }
});

function clearJourney() {
    plannedLegs = [];
    dashboard("trip-save").hidden = true;
    routeIds = [];
    batchChoices = [];
    dashboard("batch").hidden = true;
    dashboard("batch").open = false;
    dashboard("batch-status").textContent = "";
    journeyEdges = null;
    journeyPoints = [];
    itinerary.replaceChildren();
    dashboard("clear-route").hidden = true;
    progressButton.disabled = false;
    refreshSections();
}
dashboard("clear-route").addEventListener("click", clearJourney);
dashboard("swap").addEventListener("click", () => {
    [originInput.value, destinationInput.value] = [destinationInput.value, originInput.value];
    clearJourney();
});
dashboard("journey").addEventListener("input", clearJourney);

function planJourney(event) {
    event.preventDefault();
    clearJourney();
    const readStop = input => allStations.find(s => s.name === input.value.trim());
    const start = readStop(originInput), end = readStop(destinationInput);
    if (!start || !end) return itinerary.textContent = "请从候选列表选择完整站名。";
    if (start === end) return itinerary.textContent = "起点和终点相同，请更换一站。";
    if ([start,end].some(s => s.status === "temporarily_closed"))
        return itinerary.textContent = "暂时停用的站点不能作为起点或终点。";
    const result = findJourney(start.id, end.id, dashboard("preference").value === "stops");
    if (!result) return itinerary.textContent = "当前线路数据中没有可达路线。";
    if (displayMode !== "all") {
        displayModeSelect.value = "all";
        displayModeSelect.dispatchEvent(new Event("change"));
    }
    const path = [];
    for (let n = result; n.previous; n = n.previous) path.unshift(n);
    highlighted.clear();
    dashboard("station-filter").value = "all";
    refreshMapOptions();
    journeyEdges = new Set();
    const legs = [];
    for (const n of path) {
        const from = n.previous.id;
        journeyEdges.add([n.line.id, from, n.id].join(":"));
        journeyEdges.add([n.line.id, n.id, from].join(":"));
        if (legs.at(-1)?.segment !== n.segment)
            legs.push({line:n.line,segment:n.segment, ids:[from], names:[stopIndex.get(from).name]});
        const station = stopIndex.get(n.id);
        if (station.status !== "temporarily_closed") {
            legs.at(-1).names.push(station.name);
            legs.at(-1).ids.push(n.id);
        }
    }
    const summary = document.createElement("strong");
    summary.textContent = start.name + " 至 " + end.name + "　" + result.stops + " 站 · " +
        (result.changes ? "换乘 " + result.changes + " 次" : result.walks ? "站内步行" : "直达") + (result.walks && result.changes ? " · 含站内步行" : "");
    itinerary.appendChild(summary);
    for (const [i, {line, names}] of legs.entries()) {
        const leg = document.createElement("details");
        leg.style.setProperty("--line", line.color);
        const heading = document.createElement("summary");
        const action = !i ? "乘坐" : legs[i-1].line === line ? "切换主支线" : "换乘";
        heading.textContent = line === walkingLine ? names[0] + " 站内步行至 " + names.at(-1) + " · 不计乘车站数" :
            names[0] + " " + action + " " + line.name + " 至 " + names.at(-1) + " · " + (names.length - 1) + " 站";
        const stops = document.createElement("p");
        stops.textContent = names.join(" · ");
        leg.append(heading, stops);
        itinerary.appendChild(leg);
    }
    plannedLegs = legs.map(leg => ({line:leg.line.id, ids:leg.ids}));
    dashboard("trip-date").value = getLocalDate();
    dashboard("trip-status").textContent = "只记录路线，不改变打卡进度。";
    dashboard("trip-save").hidden = false;
    routeIds = [...new Set([start.id, ...path.map(n => n.id)])]
        .filter(id => stopIndex.get(id).status !== "temporarily_closed");
    dashboard("batch-date").value = getLocalDate();
    dashboard("batch").hidden = false;
    dashboard("batch").open = bulkOpen;
    renderBatch();
    dashboard("clear-route").hidden = false;
    progressButton.disabled = true;
    refreshSections();
    // 站间弯道可能超出站点范围，取完整路径包围盒。
    journeyPoints = sections.filter(s => journeyEdges.has([s.lineId,s.from,s.to].join(":")))
        .flatMap(s => s.points);
    for (const [a,b] of walkingPairs) if (journeyEdges.has([walkingLine.id,a,b].join(":")))
        journeyPoints.push(allLayouts.all.stations[a], allLayouts.all.stations[b]);
    frameJourney();
}

function frameJourney() {
    fitMap();
    const box = metroMap.parentElement;
    const view = metroMap.viewBox.baseVal;
    const xs = journeyPoints.map(p => p.x), ys = journeyPoints.map(p => p.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
    const availableHeight = box.clientHeight;
    const scale = Math.min(1, (box.clientWidth - 96) / Math.max(1, width),
        (availableHeight - 96) / Math.max(1, height));
    resizeMap(view.width * scale);
    const actual = metroMap.getBoundingClientRect().width / view.width;
    box.scrollTo(Math.max(0, (left + width/2 - view.x) * actual + 12 - box.clientWidth/2),
        Math.max(0, (top + height/2 - view.y) * actual + 12 - box.clientHeight/2));
}
dashboard("journey").addEventListener("submit", planJourney);

async function initializeApp() {
    try {
        const [
            linesResponse,
            stationsResponse,
            layoutsResponse
        ] = await Promise.all([
            fetch("./data/lines.json"),
            fetch("./data/stations.json"),
            fetch("./data/layouts.json")
        ]);

        if (
            !linesResponse.ok ||
            !stationsResponse.ok ||
            !layoutsResponse.ok
        ) {
            throw new Error(
                "JSON 文件读取失败，请检查 data 文件夹中的文件。"
            );
        }

        async function readJson(response, filename) {
            const text = await response.text();

            try {
                return JSON.parse(text);
            } catch (error) {
                console.error(`${filename} 的内容：`, text);
                throw new Error(
                    `${filename} 解析失败：${error.message}`
                );
            }
        }

        allLines = await readJson(linesResponse, "lines.json");
        allStations = await readJson(stationsResponse, "stations.json");
        allLayouts = await readJson(layoutsResponse, "layouts.json");
        renderStationRecords();

        if (!Array.isArray(allLines) || allLines.length === 0) {
            throw new Error("lines.json 中没有有效的线路数据。");
        }

        const stationMap = new Map(
            allStations.map(station => [station.id, station])
        );

        buildNetwork();
        loadTrips();
        renderFavorites();
        // 优先显示 1 号线；如果不存在，则显示第一条线路
        if (!allLines.some(line => line.id === currentLineId)) {
            currentLineId = allLines[0].id;
        }
        // 根据线路数据自动生成菜单
        lineSelect.replaceChildren();

        allLines.forEach(line => {
            const option = document.createElement("option");
            option.value = line.id;
            option.textContent = line.name;
            lineSelect.appendChild(option);
        });

        lineSelect.value = currentLineId;
        const legend = document.getElementById("map-line-legend");
        legend.replaceChildren();
        allLines.forEach(line => {
            const option = document.createElement("option");
            option.value = line.id;
            option.textContent = line.name;
            dashboard("bulk-line").appendChild(option);
            const item = document.createElement("li");
            item.setAttribute("data-track", line.id);
            item.setAttribute("tabindex", "0");
            item.setAttribute("role", "button");
            item.addEventListener("click", () => highlightLine(line.id, true));
            item.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    highlightLine(line.id, true);
                }
            });
            item.style.setProperty("--legend-color", line.color);
            const swatch = document.createElement("span");
            swatch.className = "line-legend-swatch";
            swatch.setAttribute("aria-hidden", "true");
            const name = document.createElement("span");
            name.textContent = line.name;
            item.appendChild(swatch);
            item.appendChild(name);
            legend.appendChild(item);
        });
        // 根据显示模式决定是否显示线路选择器
        function updateDisplayMode() {
            displayMode = displayModeSelect.value;

            lineSelect.disabled = displayMode === "all";
            metroMap.parentElement.classList.toggle("overview-map", displayMode === "all");
            metroMap.style.width = "100%";
            metroMap.style.minWidth = displayMode === "all" ? `${allLayouts.all.viewBox.split(/\s+/)[2]}px` : "";
        }

        displayModeSelect.addEventListener("change", () => {
            if (journeyEdges) clearJourney();
            updateDisplayMode();
            mapScale = 1;
            mapTranslateX = 0;
            mapTranslateY = 0;

            if (displayMode === "all") {
                renderAllLines(stationMap);
            } else {
                renderSelectedLine(stationMap);
            }
        });

        // 初始化显示模式
        updateDisplayMode();
        // 选择其他线路时重新绘制
        lineSelect.addEventListener("change", () => {
            currentLineId = lineSelect.value;
            metroMap.style.width = "100%";
            mapScale = 1;
            mapTranslateX = 0;
            mapTranslateY = 0;
            try {
                renderSelectedLine(stationMap);
            } catch (error) {
                console.error("线路切换失败：", error);
            }
        });
        if (displayModeSelect.value === "all") {
            renderAllLines(stationMap);
        } else {
            renderSelectedLine(stationMap);
        }
        return !!mapLayer?.querySelector(".station-group");
    } catch (error) {
        console.error("网页初始化失败：", error);

        metroMap.replaceChildren();

        const message = createSvgElement("text", {
            x: 500,
            y: 180,
            "text-anchor": "middle"
        });

        message.textContent = error.message;
        metroMap.appendChild(message);

        stationList.textContent = error.message;
    }
}
// 获取本地日期，避免 UTC 时区导致日期偏差
function getLocalDate() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}


// 更新地图缩放和位置
function updateMapTransform() {
    if (!mapLayer) return;

    mapLayer.setAttribute(
        "transform",
        `translate(${mapTranslateX} ${mapTranslateY}) scale(${mapScale})`
    );
}// 将鼠标屏幕坐标转换为 SVG 坐标
function getSvgPoint(event) {
    const point = metroMap.createSVGPoint();

    point.x = event.clientX;
    point.y = event.clientY;

    return point.matrixTransform(
        metroMap.getScreenCTM().inverse()
    );
}

// 鼠标滚轮缩放
function handleMapWheel(event) {
    // 普通滚轮留给页面滚动；按住 Ctrl 时才缩放地图。
    if (!event.ctrlKey || !mapLayer || event.deltaY === 0) return;
    event.preventDefault();
    zoomMap(event.deltaY < 0 ? ZOOM_FACTOR : 1 / ZOOM_FACTOR,
        { x: event.clientX, y: event.clientY });
}
// 地图拖动状态
let isDraggingMap = false;
let dragStartX = 0;
let dragStartY = 0;
let dragOriginX = 0;
let dragOriginY = 0;

// 开始拖动地图
const fingers = new Map();
let pinch = null;

// 手势期间每帧只变换一次画布，抬手后再重排站名和共线轨道。
function previewPinch(before, after) {
    if (!pinch) {
        const rect = metroMap.getBoundingClientRect();
        pinch = {rect, start: before, width: rect.width, ...getMapZoomLimits()};
        metroMap.style.transformOrigin = "0 0";
        metroMap.style.willChange = "transform";
    }
    const p = pinch;
    p.end = after;
    if (before.distance > 4 && after.distance > 4)
        p.width = Math.min(p.maximum, Math.max(p.minimum, p.width * after.distance / before.distance));
    if (p.frame != null) return;
    p.frame = requestAnimationFrame(() => {
        p.frame = null;
        const scale = p.width / p.rect.width;
        const x = p.end.x - p.rect.left - (p.start.x - p.rect.left) * scale;
        const y = p.end.y - p.rect.top - (p.start.y - p.rect.top) * scale;
        metroMap.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")";
    });
}

function finishPinch() {
    if (!pinch) return;
    const p = pinch;
    pinch = null;
    if (p.frame != null) cancelAnimationFrame(p.frame);
    metroMap.style.transform = "";
    metroMap.style.transformOrigin = "";
    metroMap.style.willChange = "";
    resizeMap(p.width, p.start, p.end);
}
let suppressTapUntil = 0;
let expandedMap = false;
const stage = dashboard("map-stage");
const fullscreen = dashboard("fullscreen");

const stationTip = dashboard("station-tip");
function hideStationTip() {
    stationTip.hidden = true;
}
function fillLineBadges(lines, station) {
    lines.replaceChildren();
    for (const line of allLines) {
        if (!station.lineIds.includes(line.id)) continue;
        const badge = document.createElement("span");
        badge.style.setProperty("--line", line.color);
        badge.textContent = line.name;
        lines.appendChild(badge);
    }
}
function showStationTip(station, event) {
    if (recordDialog.open || actionDialog.open || pendingStationTap) return;
    dashboard("tip-name").textContent = station.name;
    fillLineBadges(dashboard("tip-lines"), station);
    const status = [visitedStations.has(station.id) ? "已打卡" : "未打卡"];

    if (stationRecords[station.id]?.date) status.push(stationRecords[station.id].date);
    if (favorites.has(station.id)) status.push("★ 已收藏");
    if (station.status === "temporarily_closed") status.push("暂时停用");
    dashboard("tip-state").textContent = status.join(" · ");
    stationTip.hidden = false;
    const bounds = stage.getBoundingClientRect();
    const card = stationTip.getBoundingClientRect();
    const place = (pos, size, limit) => {
        const start = pos + size + 22 <= limit ? pos + 14 : pos - size - 14;
        return Math.max(8, Math.min(start, limit - size - 8)) + "px";
    };
    stationTip.style.left = place(event.clientX - bounds.left, card.width, bounds.width);
    stationTip.style.top = place(event.clientY - bounds.top, card.height, bounds.height);
}

// 只延迟真实指针的单击。键盘和辅助技术触发的点击仍即时响应。
const DOUBLE_TAP_MS = 330;
let pendingStationTap = null;
let lastMapTap = null;
function cancelStationTap() {
    pendingStationTap = null;
    lastMapTap = null;
    hideStationTip();
}
function handleStationTap(event, station, marker, group) {
    const previous = pendingStationTap;
    cancelStationTap();
    if (!event.detail) return toggleStation(station, marker, group);
    if (previous?.group === group && (previous.secondPress || Date.now() - previous.time <= DOUBLE_TAP_MS)) {
        focusStation(station.id, true);
        return;
    }
    const tap = {group, time:Date.now()};
    pendingStationTap = tap;
    setTimeout(() => {
        if (pendingStationTap !== tap || tap.secondPress) return;
        pendingStationTap = null;
        if (!recordDialog.open && !actionDialog.open) toggleStation(station, marker, group);
    }, DOUBLE_TAP_MS);
}

function handleMapTap(event) {
    if (event.target?.closest?.(".overview-labels")) { lastMapTap = null; return; }
    if (!event.detail || event.target?.closest?.(".station-group") || Date.now() < suppressTapUntil) return;
    const now = Date.now();
    const x = event.clientX, y = event.clientY;
    if (lastMapTap && now - lastMapTap.time <= DOUBLE_TAP_MS &&
        Math.hypot(x - lastMapTap.x, y - lastMapTap.y) < 20) {
        lastMapTap = null;
        zoomMap(2, {x,y});
    } else lastMapTap = {time:now, x, y};
}


let idleTimer;
function showMapTools() {
    stage.classList.remove("immersive");
    if (idleTimer != null) clearTimeout(idleTimer);
    if (expandedMap) idleTimer = setTimeout(() => {
        idleTimer = null;
        if (expandedMap) stage.classList.add("immersive");
    }, 3000);
}
for (const type of ["pointerdown","focusin","keydown","wheel"])
    stage.addEventListener(type, () => { if (expandedMap) showMapTools(); });
stage.addEventListener("pointermove", event => {
    if (expandedMap && event.pointerType === "mouse" && !event.buttons) showMapTools();
});

function toggleMapStage() {
    if (!mapLayer) return;
    const relative = metroMap.getBoundingClientRect().width / getFitMapWidth();
    expandedMap = !expandedMap;
    stage.classList.toggle("expanded", expandedMap);
    showMapTools();
    dashboard("page").classList.toggle("map-open", expandedMap);
    fullscreen.title = expandedMap ? "退出全屏" : "全屏";
    fullscreen.setAttribute("aria-label", fullscreen.title);
    fullscreen.setAttribute("aria-pressed", String(expandedMap));
    if (journeyEdges) frameJourney();
    else if (relative < 1.01) fitMap();
    else resizeMap(relative * getFitMapWidth());
    fullscreen.focus({preventScroll:true});
}
fullscreen.addEventListener("click", toggleMapStage);
document.addEventListener("keyup", event => {
    if (event.key === "Escape" && expandedMap && !recordDialog.open && !actionDialog.open) toggleMapStage();
});

function gesture() {
    const [a,b] = fingers.values();
    if (!b) return {x:a.x, y:a.y, distance:0};
    return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.hypot(a.x-b.x,a.y-b.y)};
}
function moveFinger(event) {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    if (!finger.moved && Math.hypot(event.clientX-finger.x,event.clientY-finger.y) < 5) return;
    const before = gesture();
    Object.assign(finger, {x:event.clientX, y:event.clientY, moved:true});
    const after = gesture();
    if (fingers.size >= 2 && globalThis.requestAnimationFrame) return previewPinch(before, after);
    const box = metroMap.parentElement;
    if (before.distance > 4 && after.distance > 4) zoomMap(after.distance / before.distance, before);
    const dy = before.y - after.y;
    const oldTop = box.scrollTop;
    box.scrollLeft += before.x - after.x;
    box.scrollTop += dy;
    if (!expandedMap && fingers.size === 1 && box.scrollTop === oldTop) globalThis.scrollBy?.(0, dy);
}

function startMapDrag(event) {
    hideStationTip();
    const targetStation = event.target?.closest?.(".station-group");
    if (pendingStationTap) {
        if (pendingStationTap.group === targetStation && !fingers.size && event.button === 0 &&
            Date.now() - pendingStationTap.time <= DOUBLE_TAP_MS) {
            pendingStationTap.secondPress = true;
        } else cancelStationTap();
    }
    if (targetStation || fingers.size) lastMapTap = null;
    const track = event.target?.getAttribute?.("data-track");
    const blank = event.target === metroMap || event.target === metroMap.parentElement;
    const canTap = (track || (blank && highlighted.size)) && !fingers.size &&
        displayMode === "all" && event.button === 0 && event.isPrimary !== false;
    pressedTrack = canTap ? {
        id: track || "", x: event.clientX, y: event.clientY, pointer: event.pointerId
    } : null;
    if (event.pointerType === "touch") {
        if (!fingers.size) suppressTapUntil = 0;
        const finger = {x:event.clientX, y:event.clientY, moved:false};
        fingers.set(event.pointerId, finger);
        if (fingers.size > 1) for (const finger of fingers.values()) finger.moved = true;
        const group = event.target?.closest?.(".station-group");
        if (group && !finger.moved) {
            const station = stopIndex.get(group.getAttribute("data-station-id"));
            setTimeout(() => {
                if (fingers.get(event.pointerId) !== finger || finger.moved || fingers.size !== 1) return;
                finger.moved = true;
                showStationActions(station);
            }, 530);
        }
        return;
    }
    // 点击站点时不启动拖动，避免影响站点打卡
    if (event.target.closest(".station-group")) return;

    if (event.button !== 0) return;

    isDraggingMap = true;

    dragStartX = event.clientX;
    dragStartY = event.clientY;

    dragOriginX = mapTranslateX;
    dragOriginY = mapTranslateY;

    (event.currentTarget || metroMap).setPointerCapture(event.pointerId);
}

// 拖动地图
function moveMap(event) {
    if (event.pointerType === "touch" && fingers.has(event.pointerId)) {
        const finger = fingers.get(event.pointerId);
        if (finger.moved || Math.hypot(event.clientX-finger.x,event.clientY-finger.y) >= 5) cancelStationTap();
    }
    if (pressedTrack && Math.hypot(event.clientX-pressedTrack.x,event.clientY-pressedTrack.y) > 5) pressedTrack = null;
    if (event.pointerType === "touch") return moveFinger(event);
    if (!isDraggingMap) return;
    if (Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) > 5) {
        lastMapTap = null;
        suppressTapUntil = Date.now() + 120;
    }

    const rect = metroMap.getBoundingClientRect();
    const viewBox = metroMap.viewBox.baseVal;

    const scaleX = viewBox.width / rect.width;
    const scaleY = viewBox.height / rect.height;

    mapTranslateX =
        dragOriginX + (event.clientX - dragStartX) * scaleX;

    mapTranslateY =
        dragOriginY + (event.clientY - dragStartY) * scaleY;

    updateMapTransform();
}

// 结束拖动
function endMapDrag(event) {
    if (pressedTrack && event.type === "pointerup" && event.pointerId === pressedTrack.pointer &&
        Math.hypot(event.clientX - pressedTrack.x, event.clientY - pressedTrack.y) <= 5)
        highlightLine(pressedTrack.id);
    pressedTrack = null;
    if (event.pointerType === "touch") {
        if (fingers.get(event.pointerId)?.moved) suppressTapUntil = Date.now() + 450;
        if (fingers.delete(event.pointerId)) finishPinch();
        return;
    }
    isDraggingMap = false;
}

// 显示所有站点的历史打卡记录
function renderStationRecords() {
    if (stopIndex.size) renderFavorites();
    if (routeIds.length) renderBatch();
    dashboard("day-count").textContent = "";
    dashboard("more-days").hidden = true;
    stationRecordList.replaceChildren();
    const recent = dashboard("recent");
    recent.replaceChildren();
    recent.textContent = "";

    const recordIds = Object.keys(stationRecords).filter(id => visitedStations.has(id) && allStations.some(s => s.id === id));

    if (recordIds.length === 0) {
        const link = document.createElement("a");
        link.href = "#map";
        link.textContent = "去地图打卡";
        const prompt = document.createElement("p");
        prompt.textContent = "还没有记录，选一站开启你的广州之旅。";
        recent.append(prompt, link);
        const empty = document.createElement("p");
        empty.className = "station-record-empty";
        empty.textContent = "还没有打卡记录，快去地图上打卡吧！";
        stationRecordList.appendChild(empty);
        return;
    }

    // 按日期从新到旧排列
    recordIds.reverse().sort((a, b) => {
        return (stationRecords[b].date || "")
            .localeCompare(stationRecords[a].date || "");
    });

    const days = new Map();
    for (const id of recordIds) {
        const date = stationRecords[id].date;
        if (!days.has(date)) days.set(date, []);
        days.get(date).push(id);
    }
    dashboard("day-count").textContent = days.size + " 天 · " + recordIds.length + " 站";
    dashboard("more-days").hidden = days.size <= 5;
    dashboard("more-days").textContent = visibleDays >= days.size ? "收起" : "显示更早的足迹";
    for (const id of recordIds.slice(0, 3)) {
        const station = allStations.find(item => item.id === id);
        const row = document.createElement("button");
        const date = document.createElement("span");
        date.textContent = stationRecords[id].date || "未填写";
        row.textContent = station.name;
        row.appendChild(date);
        row.addEventListener("click", () => openStationRecord(station, null, null));
        recent.appendChild(row);
    }

    // 日期从新到旧，同一天按写入顺序展示，保留批量打卡的乘车方向。
    [...days.values()].slice(0, visibleDays).flatMap(day => day.reverse()).forEach(id => {
        const station = allStations.find(item => item.id === id);
        const record = stationRecords[id];
        const item = document.createElement("button");
        item.className = "station-record-item";

        const name = document.createElement("div");
        name.className = "station-record-name";
        name.textContent = (station.name || id) + (record.album ? " · 有照片" : "");

        const date = document.createElement("div");
        date.className = "station-record-date";
        const day = days.get(record.date);
        date.textContent = (record.date || "未填写") + " · " + day.length + " 站";

        const note = document.createElement("div");
        note.className = "station-record-note";
        note.textContent = record.note || "暂无备注";

        if (day[0] === id) item.appendChild(date);
        item.appendChild(name);
        if (record.note) item.appendChild(note);

        // 点击历史记录，重新打开编辑窗口
        item.addEventListener("click", () => {
            openStationRecord(station, null, null);
        });

        stationRecordList.appendChild(item);
    });
}
// 打开站点记录窗口
dashboard("more-days").addEventListener("click", () => {
    visibleDays = dashboard("more-days").textContent === "收起" ? 5 : visibleDays + 5;
    renderStationRecords();
});
// 照片独立存入 IndexedDB，打卡记录只保留对应相册的键。
const maxPhotos = 3;
const maxPhotoChars = 80000;
let albumsDB;
// 上次会话结束后已无法撤销，仅清理由取消打卡产生且不再引用的相册。
async function releasePastUndo() {
    try {
        const pending = JSON.parse(localStorage.getItem("metroUndoAlbums") || "[]");
        if (!pending.length) return;
        const used = new Set(Object.values(stationRecords).map(record => record.album));
        await albums("delete", pending.filter(key => Number.isInteger(key) && !used.has(key)));
        if (localStorage.getItem("metroUndoAlbums") === JSON.stringify(pending))
            localStorage.removeItem("metroUndoAlbums");
    } catch { /* 下次打开时重试 */ }
}
releasePastUndo();
function photoStore() {
    if (!albumsDB) albumsDB = new Promise((resolve,reject) => {
        const request = indexedDB.open("guangzhouMetroPhotos", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("albums", {autoIncrement:true});
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    }).catch(error => { albumsDB = null; throw error; });
    return albumsDB;
}
async function albums(action, values) {
    if (!values.length) return [];
    const db = await photoStore();
    return new Promise((resolve,reject) => {
        const tx = db.transaction("albums", action === "get" ? "readonly" : "readwrite");
        const store = tx.objectStore("albums");
        const requests = values.map(value => store[action](value));
        tx.oncomplete = () => resolve(requests.map(request => request.result));
        tx.onabort = () => reject(tx.error);
    });
}
function discardAlbums(keys) {
    if (keys.length) albums("delete", keys).catch(() => {});
}
function validAlbum(items) {
    return Array.isArray(items) && items.length > 0 && items.length <= maxPhotos &&
        items.every(src => typeof src === "string" && src.length <= maxPhotoChars &&
            /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(src));
}
async function compressPhoto(file) {
    if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type) || file.size > 25 * 1024 * 1024)
        throw new Error("请选择 25 MB 以内的照片，建议使用 JPG 或 PNG。");
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        for (let side = 1200; side >= 280; side = Math.floor(side * .78)) {
            const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            ctx.fillStyle = "#fff";
            ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(image,0,0,canvas.width,canvas.height);
            const src = canvas.toDataURL("image/jpeg", .78);
            if (validAlbum([src])) return src;
        }
        throw new Error("照片压缩失败，请换一张。");
    } finally { URL.revokeObjectURL(url); }
}
const viewer = dashboard("photo-viewer");
function renderPhotos(edit, message = "") {
    if (editingStation !== edit) return;
    const grid = dashboard("photo-grid");
    grid.replaceChildren();
    dashboard("photo-count").textContent = "站点照片 " + edit.photos.length + "/" + maxPhotos;
    dashboard("photo-status").textContent = message || "照片在本机压缩，点击保存后生效。";
    dashboard("add-photo").disabled = edit.loading || edit.failed || edit.photos.length >= maxPhotos;
    saveRecordButton.disabled = edit.loading;
    cancelVisitButton.disabled = !!edit.saving;
    for (const [i,src] of edit.photos.entries()) {
        const slot = document.createElement("div");
        const preview = document.createElement("button");
        const img = document.createElement("img");
        img.src = src;
        img.alt = edit.station.name + "照片 " + (i+1);
        preview.appendChild(img);
        preview.addEventListener("click", () => {
            dashboard("photo-large").src = src;
            viewer.showModal();
        });
        const remove = document.createElement("button");
        remove.textContent = "×";
        remove.disabled = edit.loading;
        remove.setAttribute("aria-label","移除照片 " + (i+1));
        remove.addEventListener("click", () => {
            edit.photos.splice(i,1);
            edit.dirty = true;
            renderPhotos(edit);
        });
        slot.append(preview,remove);
        grid.appendChild(slot);
    }
}
function hidePhoto() {
    viewer.close();
    dashboard("photo-large").src = "data:,";
}
dashboard("close-photo").addEventListener("click", hidePhoto);
viewer.addEventListener("click", e => { if (e.target === viewer) hidePhoto(); });
dashboard("add-photo").addEventListener("click", () => dashboard("photo-file").click());
dashboard("photo-file").addEventListener("change", async event => {
    const edit = editingStation;
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!edit || edit.loading || edit.failed || !files.length) return;
    if (files.length + edit.photos.length > maxPhotos) return renderPhotos(edit, "每站最多 3 张，请重新选择。");
    edit.loading = true;
    renderPhotos(edit, "正在处理照片…");
    let message = "";
    try {
        const added = [];
        for (const file of files) added.push(await compressPhoto(file));
        edit.photos.push(...added);
        edit.dirty = true;
    } catch (error) { message = error.name === "Error" ? error.message : "无法读取照片，请换一张 JPG 或 PNG。"; }
    edit.loading = false;
    renderPhotos(edit,message);
});
async function loadPhotos(edit, key) {
    edit.loading = !!key;
    renderPhotos(edit, key ? "正在读取照片…" : "");
    if (!key) return;
    try {
        const [photos] = await albums("get",[key]);
        if (!validAlbum(photos)) throw new Error();
        edit.photos = photos;
    } catch { edit.failed = true; }
    edit.loading = false;
    renderPhotos(edit, edit.failed ? "无法读取照片，保存备注不会移除原照片。" : "");
}

function openStationRecord(station, marker, group) {
    cancelStationTap();
    editingStation = { station, marker, group, photos:[] };
    updateStars();

    const record = stationRecords[station.id] || {};

    recordStationName.textContent = station.name || station.id;
    const lines = dashboard("record-lines");
    fillLineBadges(lines, station);
    if (lines.children.length > 1) {
        const transfer = document.createElement("small");
        transfer.textContent = lines.children.length + " 线换乘";
        lines.appendChild(transfer);
    }
    recordDate.value = record.date || getLocalDate();
    recordNote.value = record.note || "";

    loadPhotos(editingStation,record.album);
    recordDialog.showModal();
}

// 路径可能反向、含重复的主线，环线的首尾也可能落在站序中间。
function addSections(ids, points, layout, line) {
    const indices = ids.map(id => {
        const station = layout.stations[id];
        let best = Infinity, index = -1;
        points.forEach((p, i) => {
            const distance = Math.hypot(p.x - station.x, p.y - station.y);
            if (distance < best) { best = distance; index = i; }
        });
        return index;
    });
    const firstStation = mapLayer.querySelector(".station-group");
    for (let i = 1; i < ids.length; i++) {
        const start = Math.min(indices[i-1], indices[i]);
        const end = Math.max(indices[i-1], indices[i]);
        const closed = ids[0] === ids.at(-1);
        const part = closed && end - start > points.length / 2
            ? points.slice(end).concat(points.slice(1, start+1))
            : points.slice(start, end+1);
        const path = createSvgElement("path", {
            class: "progress-section route-stroke", d: roundedRoute(part, []),
            stroke: line.color, "aria-hidden": "true"
        });
        mapLayer.insertBefore(path, firstStation);
        // 经过暂停服务站的两段轨道按前后可下车站点亮，仍保留原有规划边。
        let left = i-1, right = i;
        while (left >= 0 && !inService(stopIndex.get(ids[left]))) left--;
        while (right < ids.length && !inService(stopIndex.get(ids[right]))) right++;
        sections.push({from: ids[i-1], to: ids[i], path, lineId:line.id, points:part,
            startId: ids[left], endId: ids[right]});
    }
}

// 按直线方向和截距归组，再按每个端点拆分区间。相交或只共用端点不算重叠。
function findSharedRuns(routes) {
    const buckets = new Map();
    for (const {id, points} of routes) {
        for (let i = 1; i < points.length; i++) {
            let a = points[i-1], b = points[i];
            if (a.x > b.x || (a.x === b.x && a.y > b.y)) [a,b] = [b,a];
            const dx = b.x - a.x, dy = b.y - a.y;
            if (!dx && !dy) continue;
            const slope = dx ? dy / dx : Infinity;
            const intercept = dx ? a.y - slope * a.x : a.x;
            const key = slope.toFixed(8) + ":" + intercept.toFixed(6);
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push({id, a, b});
        }
    }
    const runs = [];
    for (const edges of buckets.values()) {
        if (new Set(edges.map(e => e.id)).size < 2) continue;
        const vertical = edges[0].a.x === edges[0].b.x;
        const at = p => vertical ? p.y : p.x;
        const ends = new Map();
        for (const {a,b} of edges) {
            ends.set(at(a), a);
            ends.set(at(b), b);
        }
        const sorted = [...ends.keys()].sort((a,b) => a-b);
        let last;
        for (let i = 1; i < sorted.length; i++) {
            const start = sorted[i-1], end = sorted[i];
            const ids = [...new Set(edges.filter(e => at(e.a) <= start && at(e.b) >= end).map(e => e.id))];
            if (ids.length < 2) continue;
            const a = ends.get(start), b = ends.get(end);
            if (last && last.b === a && last.ids.join() === ids.join()) last.b = b;
            else {
                last = {a,b,ids};
                runs.push(last);
            }
        }
    }
    // 比普通站点直径还短的折线通常是站心附近的对齐修正。
    return runs.filter(({a,b}) => Math.hypot(b.x-a.x,b.y-a.y) >= 18);
}

function installSharedRuns(routes) {
    const firstStation = mapLayer.querySelector(".station-group");
    sharedRuns = findSharedRuns(routes);
    for (const run of sharedRuns) {
        const {a,b,ids} = run;
        run.lanes = createSvgElement("g", {"pointer-events":"none", "aria-hidden":"true"});
        run.hit = createSvgElement("line", {
            class:"shared-hit", "data-track":ids.join(","), x1:a.x, y1:a.y, x2:b.x, y2:b.y,
            stroke:"transparent", "pointer-events":"stroke", "vector-effect":"non-scaling-stroke"
        });
        mapLayer.insertBefore(run.lanes, firstStation);
        mapLayer.insertBefore(run.hit, firstStation);
    }
}

function paintSharedRuns(scale, width) {
    for (const {a,b,ids,lanes,hit} of sharedRuns) {
        const selected = ids.filter(id => highlighted.has(id));
        const colors = selected.length > 1 ? selected : [];
        const laneWidth = Math.max(2, width * .82);
        const spacing = laneWidth + .65;
        hit.setAttribute("stroke-width", Math.max(width + 2, colors.length * spacing + 1));
        lanes.replaceChildren();
        if (!colors.length || !scale) continue;
        const dx = b.x-a.x, dy = b.y-a.y;
        const length = Math.hypot(dx,dy);
        // 屏幕像素换算为图上距离，缩放时保持各色线条可辨。
        const draw = (offset, stroke, size) => {
            const x = -dy * offset / (length * scale), y = dx * offset / (length * scale);
            lanes.appendChild(createSvgElement("line", {
                class:stroke.startsWith("#") ? "shared-lane route-stroke" : "shared-lane",
                x1:a.x+x, y1:a.y+y, x2:b.x+x, y2:b.y+y,
                stroke, "stroke-width":size, "vector-effect":"non-scaling-stroke"
            }));
        };
        draw(0, "var(--map-background, white)", colors.length * spacing);
        colors.forEach((id,i) => draw((i-(colors.length-1)/2)*spacing,
            allLines.find(line => line.id === id).color, laneWidth));
    }
}

function renderLineSegments(line, layout, stationMap, append, drawnStations = new Set(), routes) {
    if (!append || !drawnStations.size) sections = [];
    const segments = line.segments || [line.stationIds];

    segments.forEach((ids, index) => {
        const stations = ids.map(id => {
            const station = stationMap.get(id);
            if (!station) throw new Error(`找不到车站数据：${id}`);
            return station;
        });

        const paths = layout.pathsByLine?.[line.id] || layout.paths;
        let pathPoints = paths?.[index];
        // 3 号线支线原图越过体育西路后重复主线，会盖住已点亮的主线。
        if (line.id === "line_3" && index === 1 && pathPoints) {
            const junction = layout.stations[ids[0]];
            const stop = pathPoints.findIndex(p => p.x === junction.x && p.y === junction.y);
            if (stop > 0) pathPoints = pathPoints.slice(0, stop + 1);
        }
        if (pathPoints && routes) routes.push({id:line.id, points:pathPoints});
        renderMetroMap(stations, { ...layout, pathPoints }, line,
            append || index > 0, drawnStations);
        if (pathPoints) addSections(ids, pathPoints, layout, line);
    });
}

function renderSelectedLine(stationMap) {
    highlighted.clear();
    sharedRuns = [];
    focusedStation = null;
    updateStars();
    const line = allLines.find(
        item => item.id === currentLineId
    );

    if (!line) {
        throw new Error(`找不到线路：${currentLineId}`);
    }

    const layout = allLayouts[currentLineId];

    if (!layout || !layout.stations) {
        throw new Error(
            `layouts.json 中缺少 ${currentLineId} 的布局数据。`
        );
    }

    const orderedStations = line.stationIds.map(id => {
        const station = stationMap.get(id);

        if (!station) {
            throw new Error(`找不到车站数据：${id}`);
        }

        return station;
    });

    currentStations = orderedStations;
    currentLineTitle.textContent = line.name;
    renderLineSegments(line, layout, stationMap, false);


    if (layout.viewBox) {
        metroMap.setAttribute("viewBox", layout.viewBox);
    }
    placeStationLabels();
    fitMap();
    updateStatistics();
    refreshMapOptions();
}
// 绘制全部线路
function renderAllLines(stationMap) {
    focusedStation = null;
    updateStars();
    // 合并所有线路的站点，并按 ID 去重
    const stationIds = new Set(
        allLines.flatMap(line => line.stationIds)
    );

    currentStations = [...stationIds].map(id => {
        const station = stationMap.get(id);

        if (!station) {
            throw new Error(`找不到车站数据：${id}`);
        }

        return station;
    });
    currentLineTitle.textContent = "全部线路";

    metroMap.replaceChildren();

    mapLayer = createSvgElement("g", {
        class: "map-layer"
    });

    metroMap.appendChild(mapLayer);
    updateMapTransform();

    const layout = allLayouts.all;
    if (!layout?.stations || !layout.viewBox) {
        throw new Error("缺少全网布局数据。");
    }
    const drawnStations = new Set();
    const routes = [];
    allLines.forEach(line => {
        renderLineSegments(line, layout, stationMap, true, drawnStations, routes);
    });
    // 保留底图的点击目标和顺序，避免共线处只能选中当前高亮的线路。
    mapLayer.insertBefore(createSvgElement("g", {
        class: "highlight-layer", "aria-hidden": "true", "pointer-events": "none"
    }), mapLayer.querySelector(".station-group"));
    installSharedRuns(routes);
    for (const [a,b] of walkingPairs) {
        const p = layout.stations[a], q = layout.stations[b];
        if (!p || !q) continue;
        const link = createSvgElement("path", {class:"walk-connector", "data-walk":a+":"+b, d:`M${p.x} ${p.y} L${q.x} ${q.y}`, fill:"none", stroke:"#74818c", "stroke-width":"8", "stroke-dasharray":"12 10", "pointer-events":"none", "aria-label":"淘金—建设六马路站内步行换乘"});
        mapLayer.insertBefore(link, mapLayer.querySelector(".station-group"));
    }

    metroMap.setAttribute("viewBox", layout.viewBox);
    placeStationLabels();

    fitMap();
    updateStatistics();
    refreshMapOptions();
}
let currentView = "home";
let savedViewport;
function rememberViewport() {
    const box = metroMap.parentElement;
    const rect = metroMap.getBoundingClientRect(), bounds = box.getBoundingClientRect();
    if (!rect.width || !rect.height || !lastFitMapWidth) return;
    savedViewport = {
        layer: mapLayer, zoom: rect.width / lastFitMapWidth,
        x: (bounds.left + box.clientWidth / 2 - rect.left) / rect.width,
        y: (bounds.top + box.clientHeight / 2 - rect.top) / rect.height
    };
}
function restoreViewport() {
    const saved = savedViewport;
    savedViewport = null;
    if (!saved || saved.layer !== mapLayer) return;
    if (saved.zoom <= 1.001) return fitMap();
    resizeMap(getFitMapWidth() * saved.zoom);
    const box = metroMap.parentElement;
    const rect = metroMap.getBoundingClientRect(), bounds = box.getBoundingClientRect();
    box.scrollLeft += rect.left + saved.x * rect.width - bounds.left - box.clientWidth / 2;
    box.scrollTop += rect.top + saved.y * rect.height - bounds.top - box.clientHeight / 2;
}
function openDrawer(name) {
    bulkOpen = name === "bulk";
    dashboard("bulk-toggle").setAttribute("aria-expanded", String(bulkOpen));
    dashboard("bulk-options").hidden = !bulkOpen;
    dashboard("plan-heading").textContent = bulkOpen ? "批量打卡" : "路线规划";
    if ((bulkOpen && bulkMode === "route") || (name === "plan" && bulkMode !== "route")) configureBulk("route");
    for (const key of ["plan", "lines"]) {
        dashboard(key + "-panel").hidden = name !== key && !(key === "plan" && bulkOpen);
        dashboard(key + "-toggle").setAttribute("aria-expanded", String(name === key));
    }
    dashboard("search-results").hidden = true;
}
for (const key of ["plan", "lines"]) {
    dashboard(key + "-toggle").addEventListener("click", () =>
        openDrawer(dashboard(key + "-panel").hidden || bulkOpen ? key : null));
    dashboard(key + "-close").addEventListener("click", () => openDrawer(null));
}

dashboard("map-stage").addEventListener("pointerdown", () => openDrawer(null));
displayModeSelect.addEventListener("change", () => {
    if (displayModeSelect.value === "all" && !dashboard("lines-panel").hidden) openDrawer(null);
});
lineSelect.addEventListener("change", () => openDrawer(null));

function switchView() {
    cancelStationTap();
    const hash = globalThis.location?.hash.slice(1);
    const pages = ["home","map","stats","me"];
    const aliases = new Map([["current-line-title","map"],["plan","map"],["calendar","stats"],["records","me"],
        ["remaining","map"],["my-stars","me"],["this-month","stats"]]);
    const previous = currentView;
    currentView = pages.includes(hash) ? hash : aliases.get(hash) || "home";
    if (previous === "map" && currentView !== "map" && mapLayer) rememberViewport();
    if (expandedMap) toggleMapStage();
    for (const key of pages) {
        const active = key === currentView;
        dashboard("nav-" + key).setAttribute("aria-current", active ? "page" : "false");
        const view = dashboard("view-" + key);
        view.classList.toggle("arriving", active && previous !== currentView);
        // 保留地图的测量尺寸和滚动位置，避免切换页面后丢失缩放。
        if (key === "map") view.classList.toggle("map-away", !active);
        else view.hidden = !active;
    }
    dashboard("page").classList.toggle("viewing-map", currentView === "map");
    if (currentView === "map" && mapLayer && lastFitMapWidth !== getFitMapWidth()) resizeMapViewport();
    if (currentView === "map" && previous !== "map") restoreViewport();
    openDrawer(hash === "plan" ? "plan" : null);
    if (hash === "remaining") {
        if (displayMode !== "all") {
            displayModeSelect.value = "all";
            displayModeSelect.dispatchEvent(new Event("change"));
        }
        if (journeyEdges) clearJourney();
        highlighted.clear();
        dashboard("station-filter").value = "unvisited";
        refreshMapOptions();
    }
    if (hash === "this-month") showMonth(getLocalDate().slice(0,7));
    if (currentView === "home") renderCalendar();
    globalThis.scrollTo?.(0,0);
    const target = new Map([["calendar","calendar-panel"],["this-month","calendar-panel"],
        ["records","history-panel"],["my-stars","favorites-panel"]]).get(hash);
    if (target) dashboard(target).scrollIntoView({block:"start"});
}
globalThis.addEventListener?.("hashchange", switchView);
switchView();
const mapReady = initializeApp();
metroMap.addEventListener("wheel", handleMapWheel, { passive: false });
// 居中时，画布上下的留白属于外层容器。只转交直接落在留白处的事件。
const mapBox = metroMap.parentElement;
mapBox.addEventListener("click", handleMapTap);
mapBox.addEventListener("scroll", hideStationTip);
document.addEventListener("pointerdown", event => {
    if (!event.target?.closest?.(".map-container")) cancelStationTap();
});
globalThis.addEventListener?.("blur", cancelStationTap);
document.addEventListener("pointerup", () => {
    // 第二次按下后若拖出站点，浏览器不会在该站点派发 click。
    const tap = pendingStationTap;
    if (tap?.secondPress) setTimeout(() => {
        if (pendingStationTap === tap) cancelStationTap();
    }, DOUBLE_TAP_MS);
});
for (const [type, handler] of [
    ["pointerdown", startMapDrag], ["pointermove", moveMap], ["pointerup", endMapDrag],
    ["pointercancel", endMapDrag], ["lostpointercapture", endMapDrag]
]) {
    metroMap.addEventListener(type, handler);
    mapBox.addEventListener(type, event => {
        if (event.target === mapBox) handler(event);
    });
}
// 保存日期和备注
saveRecordButton.addEventListener("click", async () => {
    const edit = editingStation;
    if (!edit || !recordDialog.open || edit.loading) return;
    const id = edit.station.id;
    const next = { date:recordDate.value, note:recordNote.value.trim() };
    if (!realDay(next.date)) return alert("请先选择打卡日期。");
    const oldKey = stationRecords[id]?.album;
    let key = oldKey;
    try {
        if (edit.dirty) {
            edit.loading = edit.saving = true;
            renderPhotos(edit,"正在保存…");
            key = edit.photos.length ? (await albums("add",[edit.photos]))[0] : null;
            if (editingStation !== edit || !recordDialog.open) {
                if (key) discardAlbums([key]);
                return;
            }
        }
        if (key) next.album = key;
        const records = {...stationRecords, [id]:next};
        localStorage.setItem(RECORD_STORAGE_KEY, JSON.stringify(records));
        stationRecords = records;
    } catch {
        if (key && key !== oldKey) discardAlbums([key]);
        edit.loading = edit.saving = false;
        renderPhotos(edit,"保存失败，请检查存储权限和剩余空间。原记录已保留。");
        return;
    }
    if (oldKey && oldKey !== key) discardAlbums([oldKey]);
    renderStationRecords();
    renderCalendar();
    closeStationRecord();
});

// 取消打卡
cancelVisitButton.addEventListener("click", () => {
    if (!editingStation) return;

    const { station } = editingStation;

    if (stationRecords[station.id]?.album && !confirm("取消打卡将一并移除该站照片和备注，确定继续？")) return;
    const visited = new Set(visitedStations);
    visited.delete(station.id);
    const records = {...stationRecords};
    delete records[station.id];
    try { commitRecords(visited, records, favorites, "取消打卡 " + station.name); }
    catch (error) { alert(error.message); return; }

    recordDialog.close();
    editingStation = null;
});

// 关闭窗口，不修改记录
function closeStationRecord() {
    recordDialog.close();
    editingStation = null;
}
closeRecordButton.addEventListener("click", closeStationRecord);

// 原生 dialog 的遮罩和面板留白都以 dialog 为事件目标。
function onRecordBackdrop(event) {
    if (event.target !== recordDialog) return false;
    const {left, top, right, bottom} = recordDialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}
let backdropPress = false;
recordDialog.addEventListener("pointerdown", event => {
    backdropPress = event.button === 0 && onRecordBackdrop(event);
});
recordDialog.addEventListener("pointercancel", () => { backdropPress = false; });
recordDialog.addEventListener("click", event => {
    if (backdropPress && onRecordBackdrop(event)) closeStationRecord();
    backdropPress = false;
});

// 键盘收起时容器可能连续改变高度，用户开始操作地图后立即放弃自动定位。
let pendingCenter = null;
function cancelCenter() { pendingCenter = null; }
for (const event of ["pointerdown", "wheel", "keydown"])
    metroMap.parentElement.addEventListener(event, cancelCenter, { passive: true });

function centerSearchMarker() {
    if (!pendingCenter) return;
    const { marker, layer, until } = pendingCenter;
    if (layer !== mapLayer || Date.now() > until || !marker.parentElement.classList.contains("search-highlight"))
        return cancelCenter();
    const box = metroMap.parentElement;
    const bounds = box.getBoundingClientRect(), rect = metroMap.getBoundingClientRect();
    const view = metroMap.viewBox.baseVal;
    const x = (+marker.getAttribute("cx") - view.x) * rect.width / view.width;
    const y = (+marker.getAttribute("cy") - view.y) * rect.height / view.height;
    box.scrollLeft = Math.max(0, box.scrollLeft + rect.left + x - bounds.left - box.clientWidth / 2);
    box.scrollTop = Math.max(0, box.scrollTop + rect.top + y - bounds.top - box.clientHeight / 2);
}

function focusStation(id, keepContext = false) {
    cancelStationTap();
    openDrawer(null);
    if (journeyEdges && !keepContext) clearJourney();
    const station = allStations.find(item => item.id === id);
    if (!station) return;
    if (!currentStations.some(item => item.id === id)) {
        currentLineId = station.lineIds[0];
        lineSelect.value = currentLineId;
        mapScale = 1;
        mapTranslateX = 0;
        mapTranslateY = 0;
        renderSelectedLine(new Map(allStations.map(item => [item.id, item])));
    }
    mapScale = 1;
    mapTranslateX = 0;
    mapTranslateY = 0;
    updateMapTransform();
    const readableWidth = metroMap.viewBox.baseVal.width;
    resizeMap(keepContext ? Math.max(readableWidth, metroMap.getBoundingClientRect().width) : readableWidth);
    mapLayer.querySelectorAll(".search-highlight").forEach(item => item.classList.remove("search-highlight"));
    const group = [...mapLayer.querySelectorAll(".station-group")]
        .find(item => item.getAttribute("data-station-id") === id);
    focusedStation = station;
    if (!keepContext) {
        highlighted.clear();
        dashboard("station-filter").value = "all";
    }
    refreshMapOptions();
    updateStars();
    group?.classList.add("search-highlight");
    group?.focus({ preventScroll: true });
    const marker = group?.querySelector(".station-marker");
    if (!marker) return cancelCenter();
    pendingCenter = { marker, layer: mapLayer, until: Date.now() + 1000 };
    centerSearchMarker();
    globalThis.requestAnimationFrame?.(centerSearchMarker);
    if (!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        marker.animate?.([{strokeWidth:"6px"}, {strokeWidth:"11px"}, {strokeWidth:"6px"}],
            {duration:600, iterations:2});
}

function resizeMap(width, anchor, destination = anchor) {
    hideStationTip();
    const container = metroMap.parentElement;
    lastFitMapWidth = getFitMapWidth();
    const rect = metroMap.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const { minimum, maximum } = getMapZoomLimits();
    const targetWidth = Math.max(minimum, Math.min(maximum, width));
    const ratio = targetWidth / rect.width;
    const point = anchor || {
        x: containerRect.left + container.clientWidth / 2,
        y: containerRect.top + container.clientHeight / 2
    };
    const localX = point.x - rect.left;
    const localY = point.y - rect.top;
    metroMap.style.minWidth = "0";
    metroMap.style.width = `${targetWidth}px`;
    metroMap.style.setProperty("--drawing-height", (targetWidth * metroMap.viewBox.baseVal.height / metroMap.viewBox.baseVal.width) + "px");
    const newRect = metroMap.getBoundingClientRect();
    container.scrollLeft = Math.max(0, container.scrollLeft + newRect.left + localX * ratio - (destination || point).x);
    container.scrollTop = Math.max(0, container.scrollTop + newRect.top + localY * ratio - (destination || point).y);
    updateZoomStatus();
}

function zoomMap(factor, anchor) {
    if (!mapLayer) return;
    resizeMap(metroMap.getBoundingClientRect().width * factor, anchor);
}
document.getElementById("map-zoom-in").addEventListener("click", () =>
    zoomMap(ZOOM_FACTOR));
document.getElementById("map-zoom-out").addEventListener("click", () =>
    zoomMap(1 / ZOOM_FACTOR));
document.getElementById("map-fit").addEventListener("click", () => {
    fitMap();
});
document.getElementById("map-readable").addEventListener("click", () =>
    resizeMap(metroMap.viewBox.baseVal.width));

function getFitMapWidth() {
    const container = metroMap.parentElement;
    const box = metroMap.viewBox.baseVal;
    // 放大后滚动条会压缩 clientWidth/Height。全图基准取无边框容器的外尺寸。
    const availableWidth = Math.max(1, (container.offsetWidth || container.clientWidth) - 24);
    const availableHeight = Math.max(1, (container.offsetHeight || container.clientHeight) - 24);
    return Math.min(availableWidth, availableHeight * box.width / box.height);
}

function getMapZoomLimits() {
    const minimum = getFitMapWidth();
    return { minimum, maximum: Math.max(minimum, metroMap.viewBox.baseVal.width * MAX_READABLE_ZOOM) };
}

// 仅平滑折线内点，短线段和已有弧线保持原有走向。
function roundedRoute(points, transfers) {
    const last = points.at(-1);
    const parts = [`M ${points[0].x} ${points[0].y}`];
    for (let i = 1; i < points.length - 1; i++) {
        const p = points[i], a = points[i - 1], b = points[i + 1];
        // 换乘点必须经过站心，不能被圆角切掉。
        if (transfers.some(t => t.x === p.x && t.y === p.y)) {
            parts.push(`L ${p.x} ${p.y}`);
            continue;
        }
        const before = Math.hypot(a.x - p.x, a.y - p.y);
        const after = Math.hypot(b.x - p.x, b.y - p.y);
        const cut = Math.min(20, before / 2, after / 2);
        if (!cut) continue;
        const toward = (q, length) =>
            `${p.x + (q.x - p.x) * cut / length} ${p.y + (q.y - p.y) * cut / length}`;
        parts.push(`L ${toward(a, before)} Q ${p.x} ${p.y} ${toward(b, after)}`);
    }
    return parts.concat(`L ${last.x} ${last.y}`).join(" ");
}

// 总览标注按屏幕像素排版，独立于原始站名的避让布局。
function updateOverview(scale) {
    const compact = displayMode === "all" && scale < 0.6;
    metroMap.classList.toggle("compact-map", compact);
    let layer = mapLayer.querySelector(".overview-labels");
    if (layer) layer.replaceChildren();
    if (!compact) return;
    metroMap.style.setProperty("--transfer-radius", Math.max(12, 2.8 / scale) + "px");
    metroMap.style.setProperty("--transfer-stroke", Math.max(2, 1 / scale) + "px");
    if (!layer) {
        layer = createSvgElement("g", { class: "overview-labels", "aria-hidden": "true" });
        mapLayer.appendChild(layer);
    }
    layer.setAttribute("transform", `scale(${1 / scale})`);
    const view = metroMap.viewBox.baseVal;
    const { stations, pathsByLine } = allLayouts.all;
    const boxes = [];
    const mapRect = metroMap.getBoundingClientRect();
    for (const control of stage.querySelectorAll(".zoom-tools, .map-status")) {
        const rect = control.getBoundingClientRect();
        if (rect.width) boxes.push({x:rect.left-mapRect.left+rect.width/2,
            y:rect.top-mapRect.top+rect.height/2,w:rect.width,h:rect.height});
    }
    // 按 32 像素分区，只检查标注附近的轨道。
    const tracks = new Map();
    const cell = n => Math.floor(n / 32);
    function nearTrack(x, y, w, h) {
        for (let i = cell(x-w); i <= cell(x+w); i++) {
            for (let j = cell(y-h); j <= cell(y+h); j++) {
                const bucket = tracks.get(i + "," + j);
                if (bucket?.some(p => Math.abs(x-p.x) < w && Math.abs(y-p.y) < h)) return true;
            }
        }
        return false;
    }
    for (const path of Object.values(pathsByLine).flat()) {
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1], b = path[i];
            const steps = Math.max(1, Math.ceil(Math.hypot(b.x-a.x, b.y-a.y) * scale / 3));
            for (let j = 0; j <= steps; j++) {
                const x = (a.x + (b.x-a.x)*j/steps)*scale;
                const y = (a.y + (b.y-a.y)*j/steps)*scale;
                const key = cell(x) + "," + cell(y);
                if (!tracks.has(key)) tracks.set(key, []);
                tracks.get(key).push({x,y});
            }
        }
    }
    function place(point, title, color, hub = false, lineId) {
        const w = color ? Math.max(18, title.length * 8 + 6) : title.length * 12 + 2;
        const h = color ? 16 : 14;
        for (const [dx, dy] of [[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]]) {
            const gap = Math.max(6, 14 * scale + 3);
            const x = point.x * scale + dx * (w/2 + gap);
            const y = point.y * scale + dy * (h/2 + gap);
            if (x-w/2 < view.x*scale+1 || x+w/2 > (view.x+view.width)*scale-1 ||
                y-h/2 < view.y*scale+1 || y+h/2 > (view.y+view.height)*scale-1) continue;
            if (boxes.some(b => Math.abs(x-b.x) < (w+b.w)/2+4 && Math.abs(y-b.y) < (h+b.h)/2+3)) continue;
            if (nearTrack(x,y,w/2+3,h/2+3)) continue;
            boxes.push({x,y,w,h});
            if (color) layer.appendChild(createSvgElement("rect", {
                x: x-w/2, y: y-h/2, width: w, height: h, rx: 4, fill: color,
                class: "route-badge", "data-track": lineId,
                opacity: highlighted.size && !highlighted.has(lineId) ? .45 : 1
            }));
            const label = createSvgElement("text", {
                x, y: y+4, "text-anchor": "middle", class: color ? "route-number" : hub ? "hub-name" : "stop-name"
            });
            if (color) {
                label.setAttribute("data-track", lineId);
                if (highlighted.size && !highlighted.has(lineId)) label.setAttribute("opacity", ".65");
                const [r,g,b] = color.slice(1).match(/../g).map(v => parseInt(v,16));
                label.setAttribute("fill", (r*299+g*587+b*114 > 145000) ? "#142333" : "white");
            }
            label.textContent = title;
            layer.appendChild(label);
            return true;
        }
        return false;
    }
    for (const line of allLines) {
        const path = pathsByLine[line.id][0];
        const number = line.name.split("号")[0].replace(/线$/, "");
        const color = dashboard("page").classList.contains("dark") ? nightColor(line.color) : line.color;
        [path[0], path.at(-1), ...path].some(p => place(p, number, color, false, line.id));
    }
    const visible = currentStations.filter(s => matchesFilter(s.id) && (!highlighted.size || s.lineIds.some(id => highlighted.has(id))));
    const hubs = visible.filter(s => s.lineIds.length > 1 && s.status !== "temporarily_closed")
        .sort((a,b) => b.lineIds.length - a.lineIds.length);
    for (const hub of hubs) place(stations[hub.id], hub.name, null, true);
    // 先标注各运营区段的端点，再分批补入沿途站点。环线没有端点。
    const rank = new Map();
    for (const line of allLines) {
        if (highlighted.size && !highlighted.has(line.id)) continue;
        for (const ids of line.segments || [line.stationIds]) {
            const loop = ids[0] === ids.at(-1);
            ids.forEach((id, i) => {
                const end = !loop && (i === 0 || i === ids.length - 1);
                const level = end ? 0 : i % 4 === 0 ? 1 : i % 2 === 0 ? 2 : 3;
                rank.set(id, Math.min(rank.get(id) ?? 3, level));
            });
        }
    }
    const level = highlighted.size || visible.length < 45 || scale >= .34 ? 3
        : scale >= .24 ? 2 : scale >= .16 ? 1 : 0;
    const stops = visible.filter(s => s.lineIds.length === 1 && s.status !== "temporarily_closed"
        && rank.get(s.id) <= level).sort((a,b) => rank.get(a.id) - rank.get(b.id));
    for (const stop of stops) place(stations[stop.id], stop.name);
}

function updateZoomStatus() {
    if (!mapLayer) return;
    const width = metroMap.getBoundingClientRect().width;
    // 保留总览时的可见性，同时避免固定粗线压住密集城区的站点。
    const diagramScale = width / metroMap.viewBox.baseVal.width;
    metroMap.style.setProperty("--star-size", Math.max(22, 13 / Math.max(.01, diagramScale)) + "px");
    updateOverview(diagramScale);
    const routeWidth = Math.min(4, Math.max(1.9, diagramScale * 9));
    paintSharedRuns(diagramScale, routeWidth);
    metroMap.style.setProperty("--route-width", `${routeWidth}px`);
    metroMap.style.setProperty("--route-separation-width", `${routeWidth + Math.min(1.5, Math.max(0.65, diagramScale * 3))}px`);
    const { minimum, maximum } = getMapZoomLimits();
    const atMinimum = width <= minimum + 0.5;
    const atMaximum = width >= maximum - 0.5;
    const zoomIn = document.getElementById("map-zoom-in");
    const zoomOut = document.getElementById("map-zoom-out");
    zoomIn.disabled = atMaximum;
    zoomOut.disabled = atMinimum;
    zoomIn.title = atMaximum ? "已达最大放大比例" : "放大地图（＋）";
    zoomOut.title = atMinimum ? "已是完整全图" : "缩小地图（－）";
    document.getElementById("map-zoom-level").textContent = `缩放 ${Math.max(100, Math.round(width / minimum * 100))}%`;
    document.getElementById("map-zoom-status").textContent = atMinimum
        ? "已是完整全图，无法继续缩小。按 ＋ 可放大。"
        : atMaximum ? "已达最大放大比例，无法继续放大。按 − 可缩小。"
        : "可按 ＋／− 或使用 Ctrl + 滚轮缩放；完整全图为 100%。";
}

document.addEventListener("keydown", event => {
    if (viewer.open || actionDialog.open || dashboard("update-dialog").open || (currentView !== "map" && globalThis.location)) return;
    if (event.key === "Escape" && !recordDialog.open) openDrawer(null);
    const target = event.target;
    const tag = target?.tagName?.toLowerCase();
    if (!mapLayer || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || recordDialog.open ||
        ["input", "textarea", "select"].includes(tag) ||
        target?.isContentEditable || target?.closest?.("[contenteditable]")) return;
    const factor = ["+", "=", "Add"].includes(event.key) ? ZOOM_FACTOR
        : ["-", "_", "Subtract"].includes(event.key) ? 1 / ZOOM_FACTOR : null;
    if (!factor) return;
    event.preventDefault();
    zoomMap(factor);
});

function fitMap() {
    mapScale = 1;
    mapTranslateX = 0;
    mapTranslateY = 0;
    updateMapTransform();
    resizeMap(getFitMapWidth());
    metroMap.parentElement.scrollTo(0, 0);
}

// 适配窗口和手机横竖屏变化；已放大时保留相对于全图的比例。
function resizeMapViewport() {
    if (!mapLayer || !lastFitMapWidth) return;
    const relativeZoom = metroMap.getBoundingClientRect().width / lastFitMapWidth;
    if (Math.abs(relativeZoom - 1) < 0.001) fitMap();
    else resizeMap(getFitMapWidth() * relativeZoom);
    centerSearchMarker();
}
globalThis.addEventListener?.("resize", resizeMapViewport);
if (globalThis.ResizeObserver) {
    new ResizeObserver(() => {
        if (mapLayer && lastFitMapWidth && Math.abs(lastFitMapWidth - getFitMapWidth()) > .5)
            resizeMapViewport();
        else centerSearchMarker();
    }).observe(metroMap.parentElement, {box: "border-box"});
}

const searchInput = dashboard("search-query");
const searchResults = dashboard("search-results");
const historyKey = "metroSearchHistory";
const historyLimit = 8;
let recentSearches = [];
try {
    const saved = JSON.parse(localStorage.getItem(historyKey));
    if (Array.isArray(saved)) recentSearches = [...new Set(saved.filter(key => typeof key === "string"))];
} catch { /* Storage may be unavailable. */ }

function saveSearches(keys) {
    recentSearches = keys.slice(0, historyLimit);
    try { localStorage.setItem(historyKey, JSON.stringify(recentSearches)); }
    catch { /* Keep the in-memory list for this session. */ }
}

function chooseResult(item, isLine) {
    const key = (isLine ? "line:" : "station:") + item.id;
    saveSearches([key, ...recentSearches.filter(old => old !== key)]);
    searchInput.blur?.();
    searchInput.value = "";
    if (!isLine) return focusStation(item.id);
    cancelCenter();
    focusedStation = null;
    updateStars();
    dashboard("station-filter").value = "all";
    mapLayer.querySelectorAll(".search-highlight").forEach(el => el.classList.remove("search-highlight"));
    highlighted.delete(item.id);
    highlightLine(item.id);
    fitMap();
}

function searchButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
}

function showRecentSearches() {
    openDrawer(null);
    searchResults.replaceChildren();
    if (searchInput.value.trim()) return;
    const available = new Map();
    for (const line of allLines) available.set("line:" + line.id, line);
    for (const station of allStations) available.set("station:" + station.id, station);
    recentSearches = recentSearches.filter(key => available.has(key)).slice(0, historyLimit);
    if (!recentSearches.length) return;
    const header = document.createElement("div");
    header.className = "recent-heading";
    const title = document.createElement("strong");
    title.textContent = "最近搜索";
    header.append(title, searchButton("清空", () => {
        saveSearches([]);
        showRecentSearches();
    }));
    searchResults.appendChild(header);
    for (const key of recentSearches) {
        const item = available.get(key);
        const isLine = key.startsWith("line:");
        const row = document.createElement("div");
        row.className = "recent-entry";
        const select = searchButton(item.name, () => chooseResult(item, isLine));
        const remove = searchButton("×", () => {
            saveSearches(recentSearches.filter(old => old !== key));
            showRecentSearches();
        });
        remove.setAttribute("aria-label", "删除搜索记录 " + item.name);
        row.append(select, remove);
        searchResults.appendChild(row);
    }
    searchResults.hidden = false;
}
// 按广州站名读音索引，避免依赖在线拼音服务。
const initialGroups = {
    "x": "西心夏萧翔秀晓溪新学小浔暹香雪谢墟下霄冼信",
    "l": "塱路烈陵里洛龙林沥隆猎萝鹭莲岭流乐良料落礌澜罗六麓",
    "k": "坑口客科柯魁",
    "h": "花黄禾化火海会和汉华河横湖虹凰鹤红何慧",
    "d": "地东大道顶低动德洞的碟都棣岛灯",
    "w": "湾望文五万围尾物务卫旺",
    "f": "芳飞方峰坊丰福凤风枫妇",
    "c": "村长陈祠场车昌城涌邨冲彩赤草从槎仓",
    "s": "沙寿所士山三市石师胜盛双苏深水上寺神识树世厦松设",
    "j": "家讲箕嘉江纪机京滘蕉金角架锦井姬加聚景漖菊君济季剧建暨",
    "m": "门梅庙木美磨马",
    "g": "公广岗宫高归官阁港果干工馆观桂",
    "y": "园杨育云元越永医院燕禺运羊员韵鱼盈意一裕业药逸鸦",
    "q": "前桥碁庆汽区清顷千奇",
    "n": "农念南",
    "t": "体堂泰同塘塔天坦淘潭头团亭台棠太汤田",
    "z": "中州站珠洲增造庄植钟掌梓竹知镇智舟朱朝祖子执",
    "b": "边白壁北傍八保贝湴博板步宝布滨",
    "e": "二鹅儿",
    "p": "浦番牌圃埔平坪琶彭普陂",
    "r": "人如融",
    "a": "鞍安"
};
const initials = new Map();
for (const [letter, chars] of Object.entries(initialGroups)) {
    for (const char of chars) initials.set(char, letter);
}
function stationInitials(name) {
    if (name === "黄陂") return "hb";
    return Array.from(name, char => initials.get(char) || char).join("");
}
function updateSuggestions() {
    if (searchInput.value.trim()) renderMatches(false);
    else showRecentSearches();
}
for (const event of ["focus", "input"]) searchInput.addEventListener(event, updateSuggestions);
searchInput.addEventListener("click", () => {
    if (searchResults.hidden) updateSuggestions();
});

dashboard("station-search").addEventListener("submit", event => {
    event.preventDefault();
    renderMatches(true);
});
function renderMatches(submit) {
    const query = searchInput.value.trim();
    openDrawer(null);
    searchResults.hidden = false;
    searchResults.replaceChildren();
    if (!query) { searchResults.textContent = "请输入站名或线路。"; return; }
    const compact = query.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
    const digits = "零一二三四五六七八九";
    const normalized = compact.replace(/^([一二三四五六七八九十]+)号线$/, (label, n) => {
        const number = digits.indexOf(n);
        if (number > 0) return number + "号线";
        if (/^十[一二三四五六七八九]?$/.test(n)) return (10 + digits.indexOf(n.slice(1))) + "号线";
        return label;
    });
    const stationQuery = compact.length > 1 && compact.endsWith("站") &&
        !allStations.some(station => station.name.includes(compact)) ? compact.slice(0,-1) : compact;
    const lines = allLines.filter(line => line.name.toLowerCase().startsWith(normalized));
    const latin = /^[a-z]+$/.test(normalized);
    const stations = allStations.filter(station => latin
        ? stationInitials(station.name).startsWith(normalized) : station.name.includes(stationQuery));
    if (!latin) stations.sort((a,b) => Number(b.name === stationQuery) - Number(a.name === stationQuery));
    if (latin) stations.sort((a,b) => a.name.length - b.name.length);
    if (!stations.length && !lines.length) {
        searchResults.textContent = "没有找到对应的站点或线路。";
        return;
    }
    for (const line of lines) {
        searchResults.appendChild(searchButton(line.name, () => chooseResult(line, true)));
    }
    for (const station of submit ? stations : stations.slice(0, 8)) {
        const label = station.name + " · " + station.lineIds.map(id =>
            allLines.find(line => line.id === id)?.name || id).join(" / ");
        searchResults.appendChild(searchButton(label, () => chooseResult(station, false)));
    }
    if (!submit) return;
    const exact = stations.find(station => station.name === stationQuery);
    const line = lines.find(item => item.name.toLowerCase().split("（")[0].replace(/号线$/, "") === normalized);
    if (exact) chooseResult(exact, false);
    else if (line) chooseResult(line, true);
    else if (lines.length + stations.length === 1) chooseResult(lines[0] || stations[0], !!lines.length);
}

function validateBackup(data) {
    if (!data || data.format !== "guangzhou-metro-backup" || ![1,2].includes(data.version) ||
        !Array.isArray(data.visited) || !data.records || typeof data.records !== "object" ||
        Array.isArray(data.records)) throw new Error("不是支持的广州地铁备份文件。");
    if (data.favorites !== undefined && (!Array.isArray(data.favorites) ||
        data.favorites.some(id => typeof id !== "string" || id.length > 100)))
        throw new Error("收藏列表格式不正确。");
    if (data.visited.some(id => typeof id !== "string" || id.length > 100))
        throw new Error("站点列表格式不正确。");
    for (const record of Object.values(data.records)) {
        if (!record || typeof record.date !== "string" || typeof record.note !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(record.date) ||
            Number.isNaN(Date.parse(record.date)) ||
            new Date(record.date).toISOString().slice(0, 10) !== record.date || record.note.length > 10000)
            throw new Error("备份中有无效日期或备注。");
    }
    if (data.version === 2) {
        if (!Array.isArray(data.trips) || !data.photos || typeof data.photos !== "object" || Array.isArray(data.photos))
            throw new Error("照片或行程格式错误。");
        data.trips = data.trips.map(cleanTrip);
        for (const [id, photos] of Object.entries(data.photos)) {
            if (!data.visited.includes(id) || !validAlbum(photos)) throw new Error("照片格式错误。");
        }
    } else {
        data.trips = [];
        data.photos = {};
    }
    return data;
}

document.getElementById("export-records").addEventListener("click", async () => {
    const status = dashboard("backup-status");
    const records = {}, photos = {}, ids = [], keys = [];
    for (const [id, record] of Object.entries(stationRecords)) {
        records[id] = {date:record.date,note:record.note};
        if (record.album) { ids.push(id); keys.push(record.album); }
    }
    const backup = { format: "guangzhou-metro-backup", version: 2,
        favorites:[...favorites], exportedAt:new Date().toISOString(),
        visited:[...visitedStations], records, trips, photos };
    if (keys.length) {
        status.textContent = "正在整理照片…";
        try {
            const saved = await albums("get",keys);
            saved.forEach((items,i) => {
                if (!validAlbum(items)) throw new Error();
                photos[ids[i]] = items;
            });
        } catch { status.textContent = "照片读取失败，未导出不完整的备份。"; return; }
        status.textContent = "备份包含私人照片，请妥善保存。";
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `广州地铁打卡备份-${getLocalDate()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = keys.length ? "备份含私人照片，下载后请妥善保存。" : "备份下载已启动，请妥善保存文件。";
});
document.getElementById("import-records").addEventListener("click", () => document.getElementById("backup-file").click());
document.getElementById("backup-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const status = document.getElementById("backup-status");
    try {
        if (file.size > 96 * 1024 * 1024) throw new Error("照片备份超过 96 MB。");
        if (file.size > 5 * 1024 * 1024) {
            const header = file.slice ? await file.slice(0,160).text() : "";
            if (!/^\s*\{\s*"format"\s*:\s*"guangzhou-metro-backup"\s*,\s*"version"\s*:\s*2\s*,/.test(header))
                throw new Error("旧版备份文件超过 5 MB。");
        }
        const data = validateBackup(JSON.parse(await file.text()));
        const known = new Set(allStations.map(station => station.id));
        const merged = new Set(visitedStations);
        const records = { ...stationRecords };
        let added = 0, skipped = 0;
        for (const id of new Set(data.visited)) {
            if (!known.has(id)) { skipped++; continue; }
            if (!merged.has(id)) added++;
            merged.add(id);
            if (!Object.hasOwn(records, id)) records[id] = Object.hasOwn(data.records, id)
                ? { date: data.records[id].date, note: data.records[id].note }
                : { date: getLocalDate(), note: "" };
        }
        const stars = new Set(favorites);
        for (const id of data.favorites || []) if (known.has(id)) stars.add(id);
        const newStars = stars.size - favorites.size;
        const savedTrips = new Set(trips.map(t => JSON.stringify(t)));
        const addedTrips = data.trips.filter(t => {
            const key = JSON.stringify(t);
            if (savedTrips.has(key)) return false;
            savedTrips.add(key);
            return true;
        });
        const ids = Object.keys(data.photos).filter(id => known.has(id) && records[id] && !records[id].album);
        const before = [stationRecords, trips, favorites];
        const keys = ids.length ? await albums("add",ids.map(id => data.photos[id])) : [];
        if (stationRecords !== before[0] || trips !== before[1] || favorites !== before[2]) {
            discardAlbums(keys);
            throw new Error("导入期间本机记录发生变化，请重新导入。");
        }
        ids.forEach((id,i) => { records[id] = {...records[id], album:keys[i]}; });
        try { commitRecords(merged, records, stars, "", null, addedTrips.length ? trips.concat(addedTrips) : trips); }
        catch (error) { discardAlbums(keys); throw error; }
        status.textContent = `已合并 ${added} 个新打卡站点，保留已有记录。` +
            (ids.length ? " 恢复 " + ids.length + " 站照片。" : "") +
            (addedTrips.length ? " 新增 " + addedTrips.length + " 段行程。" : "") +
            (newStars ? ` 新增收藏 ${newStars} 站。` : "") +
            (skipped ? ` ${skipped} 个未收录站点已跳过。` : "");
    } catch (error) { status.textContent = `导入失败：${error.message}`; }
    finally { event.target.value = ""; }
});

// 离线资源只在用户选择启用后准备，浏览器安装提示由系统决定。
function setupOffline() {
    const status = dashboard("offline-status");
    const enable = dashboard("offline-enable");
    const install = dashboard("install-app");
    if (location.protocol === "file:") {
        status.textContent = "正在使用独立离线版。请定期导出打卡备份。";
        dashboard("offline-controls").hidden = true;
        return;
    }
    let prompt;
    globalThis.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        prompt = event;
        install.hidden = false;
    });
    install.addEventListener("click", async () => {
        if (!prompt) return;
        const request = prompt;
        prompt = null;
        install.hidden = true;
        await request.prompt();
    });
    const fallback = () => {
        status.textContent = "暂时无法缓存，请联网重试，或下载离线网页。";
        enable.disabled = false;
    };
    function ready() {
        status.textContent = "离线地图已就绪，可断网打开地图并打卡。";
        enable.hidden = true;
    }
    if (!navigator.serviceWorker || !globalThis.isSecureContext) {
        fallback();
        enable.hidden = true;
        return;
    }
    const workers = navigator.serviceWorker;
    async function enableOffline() {
        enable.disabled = true;
        status.textContent = "正在保存地图和线路数据…";
        try {
            const reg = await workers.register("./sw.js");
            if (!reg.active && reg.installing) {
                const worker = reg.installing;
                await new Promise((resolve, reject) => {
                    function check() {
                        if (worker.state === "activated") resolve();
                        if (worker.state === "redundant") reject();
                    }
                    worker.addEventListener("statechange", check);
                    check();
                });
            }
            if (!reg.active) return fallback();
            ready();
        } catch { fallback(); }
    }
    enable.addEventListener("click", enableOffline);
    workers.getRegistration("./").then(async reg => {
        if (!reg?.active || !reg.active.scriptURL.endsWith("/sw.js")) return;
        const cache = await caches.match("./", {cacheName: "gzmetro-shell-v3.3.2"});
        if (cache) ready();
    }).catch(fallback);
}
if (globalThis.navigator && globalThis.location) setupOffline();

// 桌面及手机端只传递固定操作，下载地址和校验值由原生端独立获取。
const metroVersion = "3.3.2";
function newerMetroVersion(tag, current = metroVersion) {
    if (typeof tag !== "string" || !/^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(tag)) return false;
    const parts = tag.slice(1).split(".").map(Number);
    const old = current.split(".").map(Number);
    const diff = parts.findIndex((v, i) => v !== old[i]);
    return diff >= 0 && parts[diff] > old[diff];
}

// 发布说明来自远端，只创建固定的排版元素，链接保留文字，不插入远端 HTML。
function appendNoteText(parent, text, depth = 0) {
    // 仅处理常见行内标记。链接和图片显示说明文字，不加载外部资源。
    const pattern = /(`)([^`]+)\1|!?\[([^\]]+)\]\((?:[^()\n]|\([^()\n]*\))*\)|(\*\*\*|___|\*\*|__|~~|\*|_)(?=\S)(.+?)(?<!\s)\4/g;
    const tags = {"*":"em", "_":"em", "**":"strong", "__":"strong", "~~":"del", "***":"strong", "___":"strong"};
    let last = 0;
    for (const match of depth < 5 ? text.matchAll(pattern) : []) {
        const [token, code, literal, label, mark, content] = match;
        if (mark?.startsWith("_") && /[a-z0-9]/i.test(text[match.index-1] || "")) continue;
        if (last < match.index) parent.appendChild(document.createTextNode(text.slice(last, match.index)));
        const node = document.createElement(code ? "code" : label ? "span" : tags[mark]);
        if (code) node.textContent = literal;
        else if (mark?.length === 3) {
            const em = document.createElement("em");
            appendNoteText(em, content, depth + 1);
            node.appendChild(em);
        } else appendNoteText(node, label || content, depth + 1);
        parent.appendChild(node);
        last = match.index + token.length;
    }
    if (!last) parent.textContent = text;
    else if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}

function renderUpdateNotes(notes) {
    const box = dashboard("update-notes");
    const source = String(notes || "").trim() || "查看更新日志了解详情。";
    box.replaceChildren();
    box.scrollTop = 0;
    let list = null;
    let listType = "";
    let codeBlock = null;
    for (const raw of source.slice(0, 1800).split(/\r?\n/)) {
        const line = raw.trim();
        if (/^(```|~~~)/.test(line)) {
            list = null;
            if (codeBlock) codeBlock = null;
            else {
                codeBlock = document.createElement("pre");
                box.appendChild(codeBlock);
            }
            continue;
        }
        if (codeBlock) {
            codeBlock.textContent += raw + "\n";
            continue;
        }
        if (!line || /^(?:---+|\*\*\*+|___+)$/.test(line)) {
            list = null;
            continue;
        }
        const heading = line.match(/^#{1,6}\s+(.+?)(?:\s+#+)?$/) || line.match(/^【(.+)】$/);
        const item = line.match(/^(?:[-*+•]|(\d+)[.)])\s+(.+)$/);
        let parent = box;
        if (item) {
            const type = item[1] ? "ol" : "ul";
            if (!list || type !== listType) {
                list = document.createElement(type);
                listType = type;
                if (item[1]) list.start = Number(item[1]);
                box.appendChild(list);
            }
            parent = list;
        } else list = null;
        const quote = /^>\s*/.test(line);
        const block = document.createElement(heading ? "h4" : item ? "li" : quote ? "blockquote" : "p");
        if (heading) block.className = line.startsWith("###") ? "note-subtitle" : "note-title";
        appendNoteText(block, heading?.[1] || item?.[2] || line.replace(/^>\s*/, ""));
        parent.appendChild(block);
    }
    if (!box.children.length) box.textContent = "查看更新日志了解详情。";
    if (source.length > 1800) {
        const more = document.createElement("p");
        more.textContent = "…完整内容请查看更新日志。";
        box.appendChild(more);
    }
}

function setupUpdates() {
    const repo = "https://github.com/Egon-Z/GuangzhouMetro";
    const native = globalThis.MetroUpdates;
    const standalone = !native && (location.protocol === "file:" || typeof localPreviewData !== "undefined");
    const dialog = dashboard("update-dialog"), status = dashboard("update-status");
    const check = dashboard("check-update"), auto = dashboard("auto-update"), now = dashboard("update-now");
    let tag = "", manual = false, busy = false, hot = false;
    if (native) status.textContent = "兼容的地图更新会自动下载，确认后生效。原生升级仍需安装。";
    function read(key) {
        try { return localStorage.getItem(key); } catch { return null; }
    }
    function save(key, value) {
        try { localStorage.setItem(key, value); }
        catch { status.textContent = "无法保存更新偏好，请检查存储空间。"; }
    }
    function progress(text, running = false) {
        if (!running && now.disabled) {
            dialog.close();
            now.disabled = dashboard("update-skip").disabled = dashboard("update-later").disabled = false;
        }
        busy = check.disabled = running;
        status.textContent = text;
    }
    function openPage(action) {
        if (native) native.send(action);
        else window.open(repo + (action === "log" ? "/blob/main/CHANGELOG.md" : action === "download" ? "/releases" : ""), "_blank", "noopener,noreferrer");
    }
    dashboard("release-log").addEventListener("click", () => openPage("log"));
    dashboard("open-repo").addEventListener("click", () => openPage("repo"));
    auto.checked = read("metroAutoUpdate") !== "off";
    auto.addEventListener("change", () => save("metroAutoUpdate", auto.checked ? "on" : "off"));
    dashboard("update-later").addEventListener("click", () => dialog.close());
    dashboard("update-skip").addEventListener("click", () => {
        save("metroSkipVersion", tag);
        dialog.close();
    });
    now.addEventListener("click", () => {
        if (busy || !tag) return;
        if (!native) dialog.close();
        if (standalone) return openPage("download");
        if (!native) return location.reload();
        progress(hot ? "正在应用更新…" : "正在下载并校验 " + tag + "，请保持应用开启…", true);
        now.disabled = dashboard("update-skip").disabled = dashboard("update-later").disabled = true;
        dashboard("update-title").textContent = "正在更新";
        dashboard("update-notes").textContent = status.textContent;
        native.send(hot ? "apply" : "install");
    });
    dialog.addEventListener("cancel", event => { if (now.disabled) event.preventDefault(); });
    function receive(result) {
        if (result.error) {
            progress(result.error);
            if (result.install) alert(result.error);
            return;
        }
        if (result.message) return progress(result.message);
        if (!newerMetroVersion(result.tag)) return progress("当前已是最新版本 v" + metroVersion);
        hot = !!native && result.hot === true;
        tag = result.tag;
        progress("发现新版本 " + tag + "，点「检查更新」可再次查看。");
        if (!manual && (!auto.checked || read("metroSkipVersion") === tag)) return;
        if (recordDialog.open || actionDialog.open || dialog.open) return;
        dashboard("update-title").textContent = (hot ? "更新已就绪 " : "发现新版本 ") + tag;
        dashboard("update-current").textContent = "当前版本 v" + metroVersion;
        renderUpdateNotes(result.notes);
        now.textContent = hot ? "立即生效" : native ? "立即更新" : standalone ? "前往下载" : "刷新更新";
        dialog.showModal();
    }
    globalThis.metroUpdateResult = receive;
    async function run(user) {
        if (busy) return;
        manual = user;
        progress("正在检查更新…", true);
        try {
            if (native) return native.send("check");
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 12000);
            try {
                const res = await fetch(standalone
                    ? "https://api.github.com/repos/Egon-Z/GuangzhouMetro/releases/latest"
                    : location.href.split("#")[0], {cache:"no-store", signal:controller.signal, redirect:"error"});
                if (!res.ok) throw Error();
                if (standalone) {
                    const data = await res.json();
                    if (!data.tag_name || data.prerelease || data.draft) throw Error();
                    receive({tag:data.tag_name, notes:data.body});
                } else {
                    const version = (await res.text()).match(/<meta name="metro-version" content="(\d+\.\d+\.\d+)">/);
                    if (!version) throw Error();
                    receive({tag:"v" + version[1], notes:"网站已部署新版本。刷新后加载新版地图，保留此浏览器中的打卡数据。"});
                }
            } finally { clearTimeout(timer); }
        } catch { progress("暂时无法检查更新，请联网后重试。"); }
    }
    check.addEventListener("click", () => run(true));
    if (auto.checked && !globalThis.metroSelfTest) run(false);
}
if (globalThis.navigator && globalThis.location) {
    if (globalThis.MetroUpdates) {
        mapReady.then(ok => {
            if (!ok) return;
            globalThis.MetroUpdates.send("ready:" + metroVersion);
            setupUpdates();
        });
    } else setupUpdates();
}
