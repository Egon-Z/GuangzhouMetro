# 广州地铁打卡地图

一个无需账号的本地网页，用线路图记录去过的广州地铁站点。项目目前已录入 1 至 5 号线（3 号线含支线），共 118 个不同站点。

## 现有功能

- 在“全部线路”和“单线路”之间切换；单线路模式可选择 1 至 5 号线。
- 总览图把五条线路绘制在同一张连通示意图上，换乘站只绘制一次；3 号线保留通往天河客运站的支线。
- 点击地图站点打卡，填写日期和备注；再次点击可编辑或取消打卡。
- 查看当前显示范围及各线路的打卡进度。
- 拖动地图平移；按住 Ctrl 滚动鼠标滚轮可缩放地图。总览图可在地图区域内向下滚动。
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

同一个换乘站在多条线路中使用相同的站点 ID。总览图可在各线路中重复显示该站，但打卡记录与全线路统计只计一次。3 号线机场南站因白云机场 T1 改造暂时停止对外服务，项目保留此站以便记录历史到访。线路和临时运营状态仍需随官方信息更新。

本次新增线路的站序参考[高德地图广州地铁线路页](https://ditu.amap.com/ssr/subway/guangzhou-4401)；3 号线 34 站、4 号线 23 站、5 号线 30 站也与[广州地铁集团 2026 年度跟踪评级报告](https://static.cninfo.com.cn/finalpage/2026-05-29/1225339298.PDF)核对。机场南站的暂时停用信息见[广州地铁集团公告](https://www.gzmtr.com/ygwm/xwzx/gsxw/202606/t20260612_86560.html)。

## 查看版本

项目使用 Git 保存修改历史。可用 `git tag --list` 查看全部本地版本标签。GitHub 仓库与在线私有站点目前是独立同步的，新增本地提交后需要另行更新线上副本。

```powershell
git log --oneline --decorate  # 查看提交与标签
git show v0.1                  # 查看 v0.1 的提交内容
git diff v0.0 v0.1             # 比较两个版本
```
