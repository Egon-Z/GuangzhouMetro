# 广州地铁打卡地图

一个无需账号的本地网页，用线路图记录去过的广州地铁站点。项目目前处于草稿阶段，已录入 1 号线和 2 号线，共 39 个不同站点。

## 现有功能

- 在“全部线路”和“单线路”之间切换；单线路模式可选择 1 号线或 2 号线。
- 点击地图站点打卡，填写日期和备注；再次点击可编辑或取消打卡。
- 查看当前显示范围及各线路的打卡进度。
- 用鼠标拖动地图、滚轮缩放地图。
- 在“我的打卡记录”中查看已保存的记录。

打卡数据保存在当前浏览器的 `localStorage` 中。换浏览器、使用隐私模式或清除网站数据后，记录可能无法保留。目前没有导出、导入或云端同步功能。

## 运行

项目使用原生 HTML、CSS 和 JavaScript，没有构建步骤。在 Windows 上，**双击 `start.cmd`** 即可生成并打开本地预览。每次启动都会读取最新的代码和线路数据；生成的 `.local/preview.html` 仅供本机使用，不会进入 Git。

**不要直接双击 `index.html`**：浏览器通常会阻止 `file://` 页面读取 `data/*.json`，地图会显示 `Failed to fetch`。

如果不使用 Windows 启动脚本，也可以通过本地 HTTP 服务打开：

在项目目录启动任意静态文件服务，例如已安装 Python 时：

```powershell
cd D:\Code\GuangzhouMetro
py -m http.server 8000
```

然后在浏览器打开 <http://localhost:8000/>。如果没有 Python，也可以使用 VS Code 的 Live Server 扩展打开 `index.html`。运行期间保持本地服务开启。

## 文件结构

```text
GuangzhouMetro/
├── index.html          页面结构
├── style.css           页面样式
├── app.js              地图绘制、交互与本地存储
├── start.cmd           Windows 一键启动入口
├── start.ps1           生成本地预览的脚本
└── data/
    ├── lines.json      线路、颜色和站点顺序
    ├── stations.json   站点名称与 ID
    ├── layouts.json    线路图中的站点坐标
    └── metadata.json   数据范围与核对状态
```

同一个换乘站在多条线路中使用相同的站点 ID，因此全线路统计会去重。数据文件仍标记为草稿；站点顺序、换乘关系和实际线路信息需要进一步核对。

## 查看版本

项目使用 Git 保存修改历史。当前已有 `v0.0`（初始快照）、`v0.1`（单线路显示与交互修复）和 `v0.2`（Windows 一键启动）三个本地标签。

```powershell
git log --oneline --decorate  # 查看提交与标签
git show v0.1                  # 查看 v0.1 的提交内容
git diff v0.0 v0.1             # 比较两个版本
```
