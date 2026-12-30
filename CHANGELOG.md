# 广州地铁打卡地图 · 更新日志

[3.x](#3x) · [2.x](#2x) · [1.x](#1x) · [0.x](#0x) · [正式版下载](https://github.com/Egon-Z/GuangzhouMetro/releases)

日期采用本地 Git 提交日期。早期版本按本地标签整理，部分改动在 GitHub 上合并提交。带「正式版下载」的条目提供独立安装包，其余为开发记录。

## 3.x

### v3.3.2 12月30日线网更新

2026-12-30

- **新增**：12号线中段、13号线二期西段、4号线官桥站，新增18条唯一站点记录；全网336个记录、335个在营站计入进度。
- **新增**：建设六马路与淘金站内步行换乘，保留两个站点及打卡记录；路线与行程保存区分步行与乘车。
- **保留**：所有旧站点ID、历史记录和既有路线。

### v3.3.1 线路高亮位置修复

- 点击线路编号、切换多选或清除高亮时，已选线路浮在地图上方，地图保持原来的位置和缩放比例。

### v3.3.0 应用内更新

- Android 和 Windows 可后台下载兼容的地图更新，点击「立即生效」加载，无需重新安装。
- 新内容通过签名、版本和启动检查后才会保存。离线可用，原生功能升级仍使用完整安装包。

### v3.2.2 搜索定位修复

- 点击候选站点后，地图按站点坐标居中并短暂高亮。手机键盘收起时重新校准位置。
- 完整站名优先，支持带空格的站名、常见站名后缀和中文线路编号。
- 从站点切换到线路搜索时，清除旧站点的收藏入口。
- 包含 v3.2.1 的更新弹窗排版改进。

### v3.2.1 更新弹窗排版

2026-12-18 · 本地快照 `d8ce776`

- **界面**　标题、列表、粗体、斜体、引用和代码按样式显示，隐藏常用 Markdown 标记。
- **修复**　重新打开更新弹窗时回到说明顶部。

### v3.2.0 站点相册与行程

2026-12-18 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/542aea58e199b78e109b42b170e53e70b4d76ee1) · [正式版下载](https://github.com/Egon-Z/GuangzhouMetro/releases/tag/v3.2.0)

- **新增**　每站可保存最多 3 张照片，支持放大预览和移除。照片在本机压缩，与备注一起保存在设备上。
- **新增**　查询路线后可按日期保存行程，在「我的」回看途经站和换乘线路。保存行程不会自动打卡。
- **界面**　全屏闲置 3 秒后隐藏地图控件，轻触地图或移动鼠标即可唤回。
- **备份**　导出的 JSON 包含照片和行程。可导入旧备份，新备份请用 v3.2.0 或更高版本恢复。

### v3.1.0 版本检查与更新

2026-12-18 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/50672275434cb06ad2aaa70372a8dc3ae6f99852)

- **新增**　「我的」可检查更新、关闭启动检查或跳过某个版本。Windows 和 Android 在确认后下载并校验安装包。
- **升级**　Windows 新版通过自检后替换并重启。Android 还会核对签名，再交由系统确认安装。网站可刷新更新，独立 HTML 需手动下载。
- **提示**　v3.0.x 用户首次升级需手动安装。请先导出备份，Android 用户请勿先卸载旧版。

### v3.0.1 地图点选与缩放

2026-12-18 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/a70a9e45e72e6a8007bf353e76bd09d490063e76)

- **新增**　点击彩色线路编号可直接选中对应线路，也支持多选。
- **交互**　点击打卡面板外即可关闭。已完成的打卡保留，未保存的备注和日期修改会丢弃。
- **性能**　双指缩放时合并同一帧的移动操作，松手后再重新排列站名。

### v3.0.0 首次发布桌面版和安卓版

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/67c7c4c913c96f094ecfa483394611c7794065f3) · [正式版下载](https://github.com/Egon-Z/GuangzhouMetro/releases/tag/v3.0.0)

- **新增**　将离线地图打包为 Windows x64 程序和 Android APK，同时提供网站部署包和独立 HTML。
- **数据**　各平台在本机独立保存记录，可通过 JSON 备份迁移。

## 2.x

### v2.9.1 在营站点统计

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/5e21ff28e74d42f70969963dd288f023cb8cfaea)

- **修复**　进度只统计在营站点。保留机场南的既有记录与收藏，足迹按相邻在营站点连接。
- **界面**　统计页显示已完成的线路和最接近完成的线路。
- **优化**　改善全图适配，补充断网重启后的记录恢复测试。

### v2.9.0 离线地图

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/2a2df332ffcc3019d2a965c59545f2bb4e66a35e)

- **新增**　可主动启用离线缓存，在支持的浏览器中将应用添加到桌面，也可下载独立离线网页。
- **界面**　全部在营站点打卡后显示线路完成提示。

### v2.8.0 线路与站点详情

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/1432461d20263ce2ec8851a63ff76d8131b862c6)

- **界面**　线路面板用勾选标出高亮线路，打卡详情显示所属线路和换乘信息。
- **优化**　调整地图工具和缩放时的站名显示。

### v2.7.0 拼音首字母搜索

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/962f5e6114ba336983be0aa526bb00d707ed2b7b)

- **新增**　输入站名或拼音首字母即可查看候选，例如输入 `tyxl` 查找体育西路。
- **交互**　返回地图时恢复缩放和浏览中心。新打卡站点短暂亮起，地图底部提供 5 秒快捷撤销。

### v2.6.0 线路搜索与历史

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/3fee0c685e5f05ceacae4f6d7abaf3c762ab1175)

- **新增**　可按线路名或编号搜索，保留最近 8 个定位过的站点和线路，支持逐条删除或清空。

### v2.5.0 首页与主题

2026-12-16 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/3b9d58992f81e4930470452f1843a04fa294e964)

- **界面**　首页加入广州天际线和随打卡进度变化的概览卡片，切换页面时增加过渡效果。
- **新增**　外观可跟随系统切换深浅色。

### v2.4.0 悬浮工具与站点预览

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/b42a904976ca1e5e0f2501b2549c923d5af80662)

- **交互**　将缩放和全屏工具放到地图上。双击地图放大，双击站点只定位。
- **界面**　鼠标悬停预览站点信息，线路高亮增加过渡效果。

### v2.3.0 线路多选

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/1f1b6fa7ce8150950e383fd967ac9fa643153986)

- **新增**　可同时高亮多条线路，点击共用区段可选中经过的多条线路。
- **界面**　共用区段用平行色线区分，已选线路可逐条移除。

### v2.2.2 共线路段显示

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/b93e37573897e74adbfd3b6d25a882004ce06315)

- **修复**　选中线路经过共用区段或交叉处时，轨道被其他线路遮挡、看起来断开的问题。

### v2.2.1 取消线路高亮

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/bcdf3402eb8b17f64072a4745f4b5b36664c6927)

- **交互**　点击地图空白处即可清除线路高亮。

### v2.2.0 批量操作与筛选

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/c4291d87dcfc6b74011470456da0f3483f33f26c)

- **新增**　支持整线打卡、跨线手动多选和撤销最近一次操作。
- **交互**　可按打卡或收藏状态筛选站点，点击轨道或图例高亮线路。右键或长按站点打开快捷菜单。
- **界面**　收藏站在地图上显示星标。

### v2.1.0 沿途打卡与收藏

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/39c482b0750781aa58aea703b0bcf83b5bb8f748)

- **新增**　可沿规划路线批量打卡，排除未到访站点，保留已有记录。
- **新增**　支持收藏站点，打卡时间轴按日期分组。

### v2.0.1 桌面导航

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/ac597ccdab3defdba5da6a3b1632b063257fe7c3)

- **界面**　电脑端将导航移至页面顶部，手机端保留底部标签栏。

### v2.0.0 四个独立页面

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/ac5c05421b3a34fbfe3dd6421fe61315ca0a9257)

- **界面**　将首页、地图、统计和「我的」分开，减少在同一长页面上下滚动。

## 1.x

### v1.5.0 路线规划

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/4128e1d96df47684750a67f9c0a83d8bfd0d6c52)

- **新增**　可查询起终点之间的路线，查看途经站和换乘信息。
- **交互**　增加全屏地图和双指缩放等触摸手势。

### v1.4.0 日历与线路排名

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/52beaf46b7cd1916702a2e855bda24ef819b2f11)

- **新增**　用日历查看打卡日期、每月新增站点和线路完成率排名。
- **界面**　增加深色界面。

### v1.0.0 区间足迹

2026-12-15 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/26f2a3c5078da9e88d8c0acbc5b83362dd1c1b8e)

- **新增**　相邻站点均已打卡时点亮对应区间，并统计线路区间进度。

## 0.x

### v0.9.9 站点点击外观

2026-12-14 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/402357979acfeb09c76d486046ce261128e9a2af)

- **修复**　点击站点时不再出现包住站名和站点的矩形黑框。

### v0.9.8 换乘站对齐

2026-12-14 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/e45dc2747c83cd519eba67e8f065b010b98e0b05)

- **修复**　调整轨道与换乘站中心的连接，保留并行线路的间距。

### v0.9.7 线路图与分级标注

2026-12-14 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/e2c3e2d5814ffa5473b6191e3d825ef56ac96380)

- **界面**　调整轨道弯折和圆角。全图优先显示线路编号，放大后逐步显示站名。

### v0.9.6 缩放状态与快捷键

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/4ebc4c3ba6f3a24a445d3722d501fdd79ed6781e)

- **新增**　显示当前缩放百分比，支持加减键缩放，到达边界时禁用对应按钮。

### v0.9.5 持续测试

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/38ff8739755ba6f9739d9a1c7597ddf1538711b3)

- **测试**　接入 GitHub Actions，在推送代码和提交合并请求时运行回归测试。

### v0.9.4 视口适配

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/ffa412babcb6e3d3b3d0bd8e92084bb8a07700e0)

- **修复**　窗口尺寸变化后重新计算全图尺寸，保留相对缩放比例。

### v0.9.3 缩放边界

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/249a5179978fc9bed65ae5c65f0e909066e07c4b)

- **修复**　统一滚轮和按钮的缩放上下限，解决一种方式到达边界后另一种仍能继续缩放的问题。

### v0.9.2 全网初始视图

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/d30966dcd31018f5c134b5018ad4320932eeec81)

- **界面**　按可用空间显示完整线网，缩小时保持线路可见。

### v0.9.1 自动化测试

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/7bb90b51a0c05377d15de2823f86efa90520ebf4)

- **测试**　新增首批 35 个回归测试和 Windows 一键测试入口。

### v0.9 高德示意图布局

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/8bd94de05b9314690d2e428de29b1e278598c1a8)

- **界面**　参考高德广州地铁示意图，调整站点位置和线路走向。

### v0.8 全网线路与进度折叠

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/0f79b273fa4d50814632ff78db6c346f68d23724)

- **新增**　线网扩展至 19 条线路，包含广佛线和 APM 线。
- **界面**　首页线路进度默认显示 5 条，支持展开与收起。

### v0.7 扩充线路

2026-12-13 · [合并提交](https://github.com/Egon-Z/GuangzhouMetro/commit/413311515e2341d822e0cd9f0af73d26b9c32aba)

- **新增**　将 6、7、8 号线加入统一线网。

### v0.6 触屏与缩放控件

2026-12-13 · [合并提交](https://github.com/Egon-Z/GuangzhouMetro/commit/413311515e2341d822e0cd9f0af73d26b9c32aba)

- **交互**　支持触屏滚动和可通过键盘操作的地图缩放按钮。

### v0.5 打卡备份

2026-12-13 · [合并提交](https://github.com/Egon-Z/GuangzhouMetro/commit/413311515e2341d822e0cd9f0af73d26b9c32aba)

- **新增**　支持导出打卡记录，导入时校验数据并合并已有记录。

### v0.4 站点搜索

2026-12-13 · [合并提交](https://github.com/Egon-Z/GuangzhouMetro/commit/413311515e2341d822e0cd9f0af73d26b9c32aba)

- **新增**　可按站名搜索，在地图上定位并突出显示目标站点。

### v0.3.2 换乘与交叉

2026-12-13 · [合并提交](https://github.com/Egon-Z/GuangzhouMetro/commit/413311515e2341d822e0cd9f0af73d26b9c32aba)

- **界面**　区分可换乘的站点和仅在图上相交的轨道。

### v0.3.1 统一线网

2026-12-13 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/1966ac8e7ad717bf0b466caef69357f3959ebb34)

- **界面**　将多条线路连到同一张地图，方便跨线查看。

### v0.3 扩充线路

2026-12-12 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/c0ea8da6795d4cde5b9e6b1809a80a3786d0ae22)

- **新增**　加入 3、4、5 号线。

### v0.2.3 站名避让

2026-12-12 · 本地快照 `5f89313`

- **修复**　调整标签位置，减少相邻站名重叠。

### v0.2.2 站名与滚动

2026-12-12 · 本地快照 `7b5832e`

- **优化**　调整站名布局和地图滚动体验。

### v0.2.1 标题与取消打卡

2026-12-12 · 本地快照 `cec1129`

- **修复**　修正地图标题和取消打卡后的显示状态。

### v0.2 Windows 一键启动

2026-12-12 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/b4339080019ff37f8b147e27113f91762f11bf35)

- **新增**　增加 Windows 启动脚本，补充项目运行和使用说明。

### v0.1 单线视图与交互

2026-12-12 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/601b019f652a81721efa1da6b33899095df24620)

- **修复**　修正单线视图的站点顺序，恢复滚轮缩放、拖动和历史记录显示。

### v0.0 首次快照

2026-12-12 · [查看提交](https://github.com/Egon-Z/GuangzhouMetro/commit/aa326c6c54314553722b09045833129189577bc5)

- **新增**　收录 1、2 号线，提供线路图、站点打卡、日期与备注编辑、本机记录和进度统计。
