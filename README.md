# 广州地铁打卡地图

[![Tests](https://github.com/Egon-Z/GuangzhouMetro/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Egon-Z/GuangzhouMetro/actions/workflows/tests.yml)

一个无需账号的本地网页，用线路图记录去过的广州地铁站点。已录入广州地铁 19 条运营线路：1 至 14、18、21、22 号线、广佛线和 APM 线，共 318 个不同站点记录（含暂时停用但保留历史打卡的机场南站）。

## 现有功能

- 在“全部线路”和“单线路”之间切换，可选择全部 19 条线路。
- 总览图把所有线路绘制在同一张示意图上，换乘站只绘制一次并用双圈标记；普通线路交叉以白色间隔区分，3、14 号线含支线，11 号线按环线闭合，12 号线已运营的东西两段分别绘制。
- 搜索完整站名或片段，点击结果定位、高亮；跨线路搜索会自动切换显示线路。
- 导出 JSON 备份；导入时校验格式、日期和备注，合并站点并保留已有记录。
- 放大、缩小、恢复全图和清晰站名按钮；手机滑动查看地图。
- 默认总览与“恢复全图”同时按宽度和高度适配，完整显示全网；缩小查看时线路保持可见。查看站名时使用搜索或“清晰站名”。
- Ctrl + 滚轮与放大/缩小按钮使用同一缩放范围：从完整全图到“清晰站名”尺寸的三倍。可交替使用，滚轮保持鼠标下的位置，按钮保持视口中心。
- 浏览器尺寸或手机横竖屏变化时，全图自动重新适配；已经放大时保留相对于全图的倍数。
- 显示缩放百分比（完整全图为 100%）；到达上下限时禁用对应按钮并显示提示。按 ＋／− 缩放，也支持主键盘的 = 键；在搜索框、备注、日期或弹窗中输入时不会拦截按键。
- 点击地图站点打卡，填写日期和备注；再次点击可编辑或取消打卡。
- 查看当前显示范围及各线路的打卡进度。
- 各线路进度默认显示前五条，可展开全部或收起；切换线路、更新打卡时保留当前展开状态。
- 拖动地图平移；按住 Ctrl 滚动鼠标滚轮可缩放地图。总览图可在地图区域内向下滚动。
- 在“我的打卡记录”中查看已保存的记录。

打卡数据保存在当前浏览器的 `localStorage` 中。换浏览器前请导出备份，在新浏览器中导入；目前没有云端同步功能。导入最多支持 5 MB，未收录的站点会跳过并提示，建议保留原始备份文件。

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

同一个换乘站在多条线路中使用相同的站点 ID，图形、打卡记录与全线路统计只计一次。示意图不代表实际地理位置。3 号线机场南站因白云机场 T1 改造暂时停止对外服务，项目保留此站以便记录历史到访。线路和临时运营状态仍需随官方信息更新。

全网和单线布局按[用户指定的高德线网图](https://maps.amap.com/ssr/subway/guangzhou-4401)重新排布。使用该页公开加载的[广州线网布局数据](https://m.amap.com/subway/data/4401_drw_guangzhou.json)中的站点坐标、站名方向、线路转弯路径及颜色；所有坐标统一放大三倍以容纳站名，遇到文字碰撞时自动避让。318 个站点全部匹配，原有站点 ID 和打卡记录保持对应。

本次新增线路的站序参考[高德地图广州地铁线路页](https://ditu.amap.com/ssr/subway/guangzhou-4401)；3 号线 34 站、4 号线 23 站、5 号线 30 站也与[广州地铁集团 2026 年度跟踪评级报告](https://static.cninfo.com.cn/finalpage/2026-05-29/1225339298.PDF)核对。机场南站的暂时停用信息见[广州地铁集团公告](https://www.gzmtr.com/ygwm/xwzx/gsxw/202606/t20260612_86560.html)。

资料核对日期为 2026-12-13。[广州发布 2026-11-28 公告](https://www.guangzhou.gov.cn/content/1dd1e65e-28c9-441a-be95-42286dcf76d8)仍将十二号线中段、十三号线二期西段列为计划年底开通，因此当前未把这些区间连接为运营线路。只收录广州地铁线路，含广佛线及其跨市区段；不包含独立佛山地铁、有轨电车、城际铁路。

## 测试

已加入 47 项自动化测试，覆盖线路数据、打卡、搜索、备份、统计展开收起和地图缩放，包含滚轮与按钮交替缩放、统一上下限、位置保持、横竖屏重新适配、缩放百分比与键盘输入保护的回归测试。
安装 Node.js 20+ 后，在项目目录双击 `test.cmd`，或运行：

```powershell
node --test tests/data.test.cjs tests/app.test.cjs
```

无需安装 npm 依赖。测试使用隔离的内存存储，不会修改真实打卡记录。详见 [测试说明](tests/README.md)，其中也有浏览器手工复测步骤和可导入的示例备份。

GitHub Actions 会在每次推送和 Pull Request 更新时使用 Node.js 24 自动运行同一组测试，也支持在 [Actions 页面](https://github.com/Egon-Z/GuangzhouMetro/actions/workflows/tests.yml)选择 **Run workflow** 手动执行。点击顶部 Tests 徽章可查看结果；绿色表示通过，红色表示失败，失败时进入对应任务查看具体用例和日志。

## 查看版本

项目使用 Git 保存修改历史。可用 `git tag --list` 查看全部本地版本标签。GitHub 仓库与在线私有站点目前是独立同步的，新增本地提交后需要另行更新线上副本。

```powershell
git log --oneline --decorate  # 查看提交与标签
git show v0.1                  # 查看 v0.1 的提交内容
git diff v0.0 v0.1             # 比较两个版本
```
