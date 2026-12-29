# One Frame — Design System (Context Anchor)

> Phase 0 冻结的视觉与品牌基线。后续每个阶段只需读取本文档 + 计划中对应阶段小节即可继续，不依赖聊天历史。
> 文件名沿用计划中的 `one-page-design-system.md` 作为锚点；Phase 0 名称查重后定名为 **One Frame**（替代计划起草时的暂定名 One Page / One Pager，后两者在 Chrome Web Store 与 npm 已被占用；`one-frame`、`oneframe`、`one-frame-mcp` 的 npm 名与商店精确名称均未占用）。

## 1. 品牌与语气

- **品牌名**：`One Frame`（专名，各语言不翻译，见 `site/src/i18n/index.ts` 的 "Never translated" 规则）。
- **语气**：冷静、直白、隐私优先；不使用感叹式营销文案、不出现评分/赞助/作者个人推广。
- **固定写法**：`One Frame`、`Chrome`、`Firefox`、`MCP`、`Cloud`（独立专有托管服务）、`PNG`/`JPEG`/`PDF`。
- **Logo**：`media/brand-mark.svg` 是唯一源，`scripts/generate-icons.mjs` 内嵌同款 SVG 生成 16/48/128 与站点图标，`src/shared/BrandMark.tsx` 为内联组件。取景括号 + 朱红快门点 + 连续曲率 squircle 纸白底，亮/暗主题均用同一纸白底。

## 2. 色彩（macOS Sonoma/Sequoia 语义色，4.5:1 实测）

所有值为 hex，方便 `scripts/gen-design-tokens.mjs` 与 `tests/unit/token-contrast.test.ts` 消费。下表括号内为实测 WCAG 对比度。

| Token             | Light     | Dark      | 用途                                                           |
| ----------------- | --------- | --------- | -------------------------------------------------------------- |
| `--surface-1`     | `#FFFFFF` | `#1C1C1E` | 主表面 / 窗口背景                                              |
| `--surface-2`     | `#F5F5F7` | `#2C2C2E` | 分组背景 / 侧栏 / 行底                                         |
| `--surface-3`     | `#E8E8ED` | `#3A3A3C` | 控件底 / 选中底                                                |
| `--stage-bg`      | `#EFEFF4` | `#141416` | 编辑器画布周围舞台                                             |
| `--text-1`        | `#1D1D1F` | `#F5F5F7` | 正文（16.83 / 15.63 on surface-1）                             |
| `--text-2`        | `#48484A` | `#D1D1D6` | 次级文字（9.12 / 11.18；在 surface-3 上 7.47 / 7.46）          |
| `--text-3`        | `#59595D` | `#C7C7CC` | 提示文字（6.97 / 10.10；仅用于 surface-1）                     |
| `--accent`        | `#0071E3` | `#0A84FF` | 非文本强调：焦点环、选中描边、图标                             |
| `--accent-ink`    | `#0066CC` | `#66B2FF` | 正文链接（5.57 / 7.60 on surface-1；surface-3 上 4.56 / 5.07） |
| `--accent-fill`   | `#0071E3` | `#0A6ED1` | 主开关/控件填充；配 `#FFFFFF` 旋钮（4.70 / 5.04）              |
| `--accent-subtle` | `#E5F1FF` | `#1B3A5C` | 柔和选中 tint；`--accent-ink` 在其上 4.87 / 5.19               |
| `--border`        | `#86868B` | `#8E8E93` | 控件描边（≈3:1）                                               |
| `--border-strong` | `#6E6E73` | `#A1A1A6` | 强调描边                                                       |
| `--rule`          | `#D2D2D7` | `#3F3F44` | 装饰分隔线，不可用于 border/outline                            |
| `--danger`        | `#C9251E` | `#FF6961` | 危险文字与色块（亮色 5.57/5.12 on s1/s2；暗色 6.03/4.94）      |
| `--danger-ink`    | `#98201C` | `#FFD6D0` | 危险文字，含 14–32% 染色底，最低 5.33:1                        |
| `--success`       | `#1A6E2E` | `#30D158` | 成功状态与文字（亮色 5.17 on 14% 染色底）                      |
| `--warning`       | `#FF9F0A` | `#FFD60A` | 警告色块 / 染色底                                              |

亮/暗两套都在 `@tokens light` / `@tokens dark` 与 `prefers-color-scheme: dark` 重复块中保持一致（生成器会校验重复块不可漂移）。按钮文字配对使用 `--accent-ink` / `--accent-ink-hover` / `--accent-ink-pressed` + `--on-accent`（亮 `#FFFFFF`，暗 `#062E6F`）；`--accent-fill` 专供开关/滑块等白色旋钮控件。`--canvas-*`、`--swatch-*`、`--frame-*` 与 `src/editor/palette.ts` 色名固定，不随主题变化。

## 3. 字体、图标、圆角、材质、动效

- **字体**：`--font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif`；`--font-mono: ui-monospace, 'SFMono-Regular', Consolas, monospace`。字号阶梯沿用 `--fs-xs..--fs-3xl`，CSS 禁止字面 `font-size`。
- **图标**：24×24 网格，1.8px 描边，`fill="none" stroke="currentColor"`，`stroke-linecap/linejoin="round"`；视觉规范参考 `site/src/lib/icons.ts` 的 `ICON_PATHS`。`src/shared/icons.tsx` 保留全部语义导出名与 `IconProps` 以零改动调用方；Coffee/Gift/Star 在 Phase 5 清理推广时移除。
- **圆角**：控件 `--r-sm: 10px`，分组卡片 `--r-md: 12px`，面板/sheet `--r-lg: 20px`，弹层外框 `--r-xl: 22px`，`--r-full: 9999px` 仅用于状态胶囊与快门点。连续曲率观感通过相邻元素半径差 ≥4px 实现（如外 20 / 内 12）。
- **材质与阴影**：`--material-popover` / `--material-sidebar` 为半透明系统底 + 轻量 `backdrop-filter: blur(20px) saturate(180%)`，必须提供实色回退 (`--surface-1`)；`--hairline: 0.5px solid var(--rule)` 配合 1px 内高光。阴影改为双层柔和：近层 `0 1px 3px rgba(0,0,0,.08)`、远层 `0 8px 24px rgba(0,0,0,.10)`（暗色加深不透明度）。**页内注入的覆盖层禁用 `backdrop-filter` 与外部 CSS**，只使用静态色值。
- **间距与动效**：沿用 `--s-05..--s-6` 与 `--dur-fast/mid/slow`、`--ease-out: cubic-bezier(0.2, 0, 0, 1)`；动效保持 ≤250ms，尊重 `prefers-reduced-motion`。

## 4. 各表面布局基线

- **Popup（340px）**：macOS popover；顶部品牌 + 捕获模式分组列表行（细分隔线、清晰层级、系统蓝主操作）；延迟捕获用 segmented control；权限/信任提示用轻量圆角标签；弹层用 `--material-popover`。
- **Settings**：System Settings 风格；左 `.settings-rail` 分组侧栏（系统蓝选中态），右 `.settings` 分组卡片 + hairline，主题预览/快捷键/文件名模板沿用现有组件与 i18n 键。
- **Editor**：统一工具栏（居中文档标题、系统蓝主导出）；左竖直工具轨（柔和 tint + 细边，选中态明显）；底部浮动检查器（分组 + hairline + popover 菜单）；导出/历史/快捷键为 macOS sheet（大圆角、柔和投影、背景压暗），保持键盘焦点顺序。
- **Recorder / Control / Setup / Progress**：时间轴与检查器风格；Rail 侧栏分组；transport 控件轻量材质；权限引导为系统设置式卡片与步骤条；Progress 保持原生 DOM/JS 仅换样式（`light-dark()` + `color-scheme`）。
- **Content overlays**：仅对齐静态颜色/圆角/阴影，closed shadow root 不变。

## 5. 全局不可变约束（每次提交前对照）

1. `src/shared/tokens.css` 是唯一真源；改动后运行 `node scripts/gen-design-tokens.mjs`（原 `pnpm run tokens`）并提交 `src/shared/design-tokens.ts`。
2. `--fs-*` 字号阶梯；CSS 禁止字面 `font-size`；`--rule` 不可作 `border/outline`；`@media` 宽度仅允许 `480px` / `768px`（对应 `--bp-sm` / `--bp-md`）。
3. 正文对比度 ≥4.5:1（`token-contrast.test.ts`，含 `color-mix()` 染色底），不得放宽测试。
4. `--canvas-*`、`--swatch-*`、`--frame-*`、`src/editor/palette.ts` 色名固定。
5. 文案全走 `chrome.i18n`；19 个 locale 键集一致；删键需同步全部 locale 与 `tests/unit/locales.test.ts`。
6. **法律规定保留**：`LICENSE` 的 MIT 原版权声明；`PRIVACY.md` 权威政策 URL `https://openscreenshot.app/privacy/` 与 `support@openscreenshot.app`；错误报告端点 `https://openscreenshot.app/api/capture-errors`；Chrome 扩展 ID `jdobfadlejgpnkmmfhldkkkdmmnakaic` 与 Firefox add-on ID `one-frame@sqhome-jin.github.io`。
7. **数据兼容**：保留 `openscreenshot:*` 存储键前缀、IndexedDB 名称、`oss-` CSS 类名前缀与历史报告中的仓库 URL 引用；新独立条目只改用户可见品牌名、商店/npm 标识与视觉资产。
8. 注入脚本为序列化自包含函数，禁止 `backdrop-filter`、禁止引用共享 CSS 变量。

## 6. 环境与阶段锚点

- 本环境 `pnpm` 不在 PATH，可用 `npm run <script>` 或直接 `node scripts/<name>.mjs`；依赖已安装在 `node_modules/`。
- 阶段执行顺序：Phase 1 Tokens → 2 Popup → 3 Editor → 4 Recorder/Overlays → 5 清理推广 → 6 品牌更名 → 7 README → 8 截图验收 → 9 发布。
- 计划全文：`/Users/jinsun/.codebuddy/plans/blazing-aurora-curie-xA8OWVID.md`（其中 "One Page" 即本文档定名的 "One Frame"）。
