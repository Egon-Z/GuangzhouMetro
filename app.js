
const STORAGE_KEY = "guangzhouMetroVisited";
const RECORD_STORAGE_KEY = "guangzhouMetroRecords";


const displayModeSelect = document.getElementById("display-mode");
const metroMap = document.getElementById("metro-map");
const lineSelect = document.getElementById("line-select");
const stationList = document.getElementById("station-list");
const visitedCount = document.getElementById("visited-count");
const totalCount = document.getElementById("total-count");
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
let editingStation = null;
let mapLayer = null;// 地图缩放图层
// 地图缩放状态
let mapScale = 1;
let mapTranslateX = 0;
let mapTranslateY = 0;

const MIN_SCALE = 0.5;
const MAX_SCALE = 3;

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

// 保存站点详细记录
function saveStationRecords() {
    try {
        localStorage.setItem(
            RECORD_STORAGE_KEY,
            JSON.stringify(stationRecords)
        );
    } catch (error) {
        console.error("保存站点记录失败：", error);
        alert("站点记录保存失败，请检查浏览器的本地存储设置。");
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

// 保存本地打卡记录
function saveVisitedStations() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify([...visitedStations])
        );
    } catch (error) {
        console.error("保存打卡记录失败：", error);
        alert("记录保存失败，请检查浏览器的本地存储设置。");
    }
}


// 更新统计
function updateStatistics(total) {

    // 统计当前显示范围内的打卡数量
    const visited = currentStations.filter(
        station => visitedStations.has(station.id)
    ).length;

    const rate = total === 0
        ? 0
        : Math.round((visited / total) * 100);

    visitedCount.textContent = visited;
    totalCount.textContent = total;
    completionRate.textContent = `${rate}%`;

    // 分别统计每条线路
    lineStatistics.replaceChildren();

    allLines.forEach(line => {

        const lineTotal = line.stationIds.length;

        const lineVisited = line.stationIds.filter(
            id => visitedStations.has(id)
        ).length;

        const lineRate = lineTotal === 0
            ? 0
            : Math.round((lineVisited / lineTotal) * 100);


        const row = document.createElement("div");
        row.className = "line-stat-row";

        // 线路名称和完成率
        const info = document.createElement("div");
        info.className = "line-stat-info";

        const name = document.createElement("span");
        name.textContent = line.name || line.id;
        name.style.color = line.color;

        const progressText = document.createElement("span");
        progressText.textContent =
            `${lineVisited}/${lineTotal} 站 · ${lineRate}%`;

        info.append(name, progressText);

        // 进度条
        const progressBar = document.createElement("div");
        progressBar.className = "line-progress-bar";

        const progressFill = document.createElement("div");
        progressFill.className = "line-progress-fill";
        progressFill.style.width = `${lineRate}%`;
        progressFill.style.backgroundColor = line.color;

        progressBar.appendChild(progressFill);

        row.append(info, progressBar);
        lineStatistics.appendChild(row);

    });
}


// 点击站点时切换打卡状态
function toggleStation(station, marker, group) {
    if (visitedStations.has(station.id)) {
        // 已打卡：打开编辑窗口
        openStationRecord(station, marker, group);
    } else {
        // 未打卡：添加打卡记录
        visitedStations.add(station.id);

        stationRecords[station.id] = {
            date: getLocalDate(),
            note: ""
        };

        saveVisitedStations();
        saveStationRecords();

        marker.classList.add("visited");
        group.setAttribute("aria-pressed", "true");

        renderStationRecords();
        updateStatistics(currentStations.length);

        // 自动打开编辑窗口
        openStationRecord(station, marker, group);
    }
}

// 创建 SVG 元素
function createSvgElement(tag, attributes = {}) {
    const element = document.createElementNS(
        "http://www.w3.org/2000/svg",
        tag
    );

    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, value);
    }

    return element;
}

//绘制线路图

function renderMetroMap(stations, layout, line, append = false) {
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
        updateStatistics(0);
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

    let pathData = "";

    if (points.length >= 2) {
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
        class: "metro-line"
    });

    path.style.stroke = line.color;

    // 让所有线路都处于站点图形下方
    const firstStation = mapLayer.querySelector(".station-group");

    if (firstStation) {
        mapLayer.insertBefore(path, firstStation);
    } else {
        mapLayer.appendChild(path);
    }



    // 绘制站点
    stations.forEach((station, index) => {
        // 全线路模式下，换乘站只绘制一次
        const existingStation = mapLayer.querySelector(
            `[data-station-id="${station.id}"]`
        );

        if (existingStation) {
            return;
        }
        const position = positions[index];
        const { x, y } = position;

        // 由布局数据决定站名在上方还是下方
        const labelAbove = position.labelPosition !== "bottom";
        const labelY = labelAbove ? y - 25 : y + 30;

        const group = createSvgElement("g", {
            "data-station-id": station.id,
            class: "station-group",
            tabindex: "0",
            role: "button",
            "aria-label": station.name,
            "aria-pressed": String(visitedStations.has(station.id))
        });

        const connector = createSvgElement("line", {
            x1: x,
            y1: labelAbove ? y - 9 : y + 9,
            x2: x,
            y2: labelAbove ? labelY + 7 : labelY - 17,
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
            x,
            y: labelY,
            class: "station-label"
        });

        label.textContent = station.name;

        group.appendChild(connector);
        group.appendChild(halo);
        group.appendChild(marker);
        group.appendChild(label);

        group.addEventListener("click", () => {
            toggleStation(station, marker, group);
        });

        group.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleStation(station, marker, group);
            }
        });

        mapLayer.appendChild(group);
    });

    updateStatistics(currentStations.length);
}



// 读取线路和车站数据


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
        // 根据显示模式决定是否显示线路选择器
        function updateDisplayMode() {
            displayMode = displayModeSelect.value;

            lineSelect.disabled = displayMode === "all";
        }

        displayModeSelect.addEventListener("change", () => {
            updateDisplayMode();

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
            // 更新页面中显示的线路标题
            const currentLine = allLines.find(
                line => line.id === currentLineId
            );

            const titleElement = document.getElementById("current-line-title");

            // 找到标题元素后才更新，避免报错中断地图切换
            if (currentLine && titleElement) {
                titleElement.textContent = currentLine.name;
            }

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
    event.preventDefault();

    if (!mapLayer) return;

    const mousePoint = getSvgPoint(event);

    // 找到鼠标对应的地图原始坐标
    const originalX = (mousePoint.x - mapTranslateX) / mapScale;
    const originalY = (mousePoint.y - mapTranslateY) / mapScale;

    // 滚轮向上放大，向下缩小
    const zoomFactor = event.deltaY < 0 ? 1.15 : 1 / 1.15;

    const newScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, mapScale * zoomFactor)
    );

    // 保持鼠标指向的地图位置不变
    mapTranslateX = mousePoint.x - originalX * newScale;
    mapTranslateY = mousePoint.y - originalY * newScale;

    mapScale = newScale;

    updateMapTransform();
}
// 地图拖动状态
let isDraggingMap = false;
let dragStartX = 0;
let dragStartY = 0;
let dragOriginX = 0;
let dragOriginY = 0;

// 开始拖动地图
function startMapDrag(event) {
    // 点击站点时不启动拖动，避免影响站点打卡
    if (event.target.closest(".station-group")) return;

    if (event.button !== 0) return;

    isDraggingMap = true;

    dragStartX = event.clientX;
    dragStartY = event.clientY;

    dragOriginX = mapTranslateX;
    dragOriginY = mapTranslateY;

    metroMap.setPointerCapture(event.pointerId);
}

// 拖动地图
function moveMap(event) {
    if (!isDraggingMap) return;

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
function endMapDrag() {
    isDraggingMap = false;
}

// 显示所有站点的历史打卡记录
function renderStationRecords() {
    stationRecordList.replaceChildren();

    const recordIds = Object.keys(stationRecords);

    if (recordIds.length === 0) {
        const empty = document.createElement("p");
        empty.className = "station-record-empty";
        empty.textContent = "还没有打卡记录，快去地图上打卡吧！";
        stationRecordList.appendChild(empty);
        return;
    }

    // 按日期从新到旧排列
    recordIds.sort((a, b) => {
        return (stationRecords[b].date || "")
            .localeCompare(stationRecords[a].date || "");
    });

    recordIds.forEach(id => {
        const station = allStations.find(item => item.id === id);

        // 跳过无法匹配的站点
        if (!station || !visitedStations.has(id)) return;

        const record = stationRecords[id];

        const item = document.createElement("div");
        item.className = "station-record-item";

        const name = document.createElement("div");
        name.className = "station-record-name";
        name.textContent = station.name || id;

        const date = document.createElement("div");
        date.className = "station-record-date";
        date.textContent = `打卡日期：${record.date || "未填写"}`;

        const note = document.createElement("div");
        note.className = "station-record-note";
        note.textContent = record.note || "暂无备注";

        item.append(name, date, note);

        // 点击历史记录，重新打开编辑窗口
        item.addEventListener("click", () => {
            openStationRecord(station, null, null);
        });

        stationRecordList.appendChild(item);
    });
}
// 打开站点记录窗口
function openStationRecord(station, marker, group) {
    editingStation = { station, marker, group };

    const record = stationRecords[station.id] || {};

    recordStationName.textContent = station.name || station.id;
    recordDate.value = record.date || getLocalDate();
    recordNote.value = record.note || "";

    recordDialog.showModal();
}
function renderSelectedLine(stationMap) {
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
    renderMetroMap(orderedStations, layout, line);


    if (layout.viewBox) {
        metroMap.setAttribute("viewBox", layout.viewBox);
    }
}
// 绘制全部线路
function renderAllLines(stationMap) {
    const layout = allLayouts.all;


    if (!layout || !layout.stations) {
        throw new Error("layouts.json 中缺少 all 布局数据。");
    }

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

    metroMap.replaceChildren();

    mapLayer = createSvgElement("g", {
        class: "map-layer"
    });

    metroMap.appendChild(mapLayer);
    updateMapTransform();

    // 使用全部线路布局
    if (layout.viewBox) {
        metroMap.setAttribute("viewBox", layout.viewBox);
    }

    // 依次绘制每条线路
    allLines.forEach(line => {
        const lineLayout = {
            ...layout,
            stations: layout.stations
        };

        const stations = line.stationIds.map(id => {
            const station = stationMap.get(id);

            if (!station) {
                throw new Error(`找不到车站数据：${id}`);
            }

            return station;
        });

        renderMetroMap(stations, lineLayout, line, true);
    });

    updateStatistics(currentStations.length);
}
initializeApp();
metroMap.addEventListener("wheel", handleMapWheel, { passive: false });
metroMap.addEventListener("pointerdown", startMapDrag);
metroMap.addEventListener("pointermove", moveMap);
metroMap.addEventListener("pointerup", endMapDrag);
metroMap.addEventListener("pointercancel", endMapDrag);
metroMap.addEventListener("lostpointercapture", endMapDrag);
// 保存日期和备注
saveRecordButton.addEventListener("click", () => {
    if (!editingStation) return;

    const { station } = editingStation;

    if (!recordDate.value) {
        alert("请先选择打卡日期。");
        return;
    }

    stationRecords[station.id] = {
        date: recordDate.value,
        note: recordNote.value.trim()
    };

    saveStationRecords();
    renderStationRecords();

    recordDialog.close();
    editingStation = null;
});

// 取消打卡
cancelVisitButton.addEventListener("click", () => {
    if (!editingStation) return;

    const { station, marker, group } = editingStation;

    visitedStations.delete(station.id);
    delete stationRecords[station.id];

    saveVisitedStations();
    saveStationRecords();
    renderStationRecords();

    if (marker) {
        marker.classList.remove("visited");
    }

    if (group) {
        group.setAttribute("aria-pressed", "false");
    }

    updateStatistics(currentStations.length);

    recordDialog.close();
    editingStation = null;
});

// 关闭窗口，不修改记录
closeRecordButton.addEventListener("click", () => {
    recordDialog.close();
    editingStation = null;
});
