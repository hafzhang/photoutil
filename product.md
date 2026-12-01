# PhotoTool 技术方案

> 本文对应 [产品文档.md](file:///d:/wangzhan/photoutil/%E4%BA%A7%E5%93%81%E6%96%87%E6%A1%A3.md) 的业务结论，只解决「怎么实现」，不重复选词与变现判断。
> 核心约束：**纯前端、零后端、零 API 成本、文件不上传服务器**。所有技术选型都必须守住这一条。

---

## 1. 技术选型总览

| 层 | 选型 | 理由 |
|---|---|---|
| 站点框架 | **Astro 5（`output: 'static'`）** | 默认零 JS，正文以 HTML 直出（契合「HTML 正文解析优先于 JS 渲染」）；工具用 Islands 挂载；静态导出可直接丢给 Vercel/Cloudflare |
| 交互层 | **原生 TS Island + 少量 React** | 工具页只需要一个交互组件，不必整站上 React；压缩主流程用原生 TS 手写，减少体积 |
| 样式 | **Tailwind CSS 4** | 原子化、无运行时、产物体积可控 |
| 图片编解码 | **@jsquash/*（mozjpeg / oxipng / libwebp 编译的 wasm）** | Squoosh 官方后续维护的 wasm 包，浏览器内跑编解码，无需服务器 |
| 元数据读写 | **exifr（读）+ piexifjs / 手写 chunk 处理（写与抹除）+ @contentauth/c2pa-web（C2PA 读）** | 覆盖 EXIF/XMP/IPTC/GPS 与 AI 生成标识（C2PA） |
| 并发模型 | **Web Worker + OffscreenCanvas** | 编解码不放主线程，UI 不卡顿 |
| 部署 | **Vercel（静态托管）+ Cloudflare（CDN/代理层）** | 免费额度够用，全球边缘缓存 |
| 分析 | **Cloudflare Web Analytics（或 Plausible）** | 无 cookie、不采集个人信息，与「不上传」承诺一致，也不拖慢 LCP |

> 备选：若团队更熟 React，可换 Next.js App Router + `output: 'export'`。本文以 **Astro** 为主线，替换点集中在第 4 节目录结构，其余不变。

---

## 2. 架构总览

```
用户浏览器
 ├─ 静态 HTML（正文 / 文案 / FAQ）        ← Astro 构建时直出，SEO 抓取零依赖 JS
 ├─ Island 工具组件（按路由懒加载）
 │    ├─ UI 线程：文件选择 / 拖拽 / 进度 / 下载
 │    └─ Web Worker：wasm 编解码 + 元数据处理
 │          └─ @jsquash/* (mozjpeg / oxipng / libwebp) + exifr / c2pa
 └─ 全程 ArrayBuffer 在内存中流转，无任何网络请求上传

Vercel（静态产物） → Cloudflare（代理 + 缓存 + 安全头）
```

**关键不变量**

- 处理链路只在浏览器内：`File → ArrayBuffer → Worker → 结果 Blob → URL.createObjectURL → <a download>`。
- 站点没有任何接口接收文件，因此「Files are processed in your browser. Nothing is uploaded.」是**可验证的事实**，不是营销话术。
- wasm、worker 脚本全部同源静态资源，可长期强缓存。

---

## 3. 依赖清单

```jsonc
{
  "dependencies": {
    "astro": "^5",
    "tailwindcss": "^4",

    "@jsquash/jpeg": "mozjpeg 编解码（JPEG 压缩/解码）",
    "@jsquash/png": "libpng + oxipng（PNG 编解码/优化）",
    "@jsquash/webp": "libwebp（WebP 编解码）",
    "@jsquash/oxipng": "PNG 无损优化",
    "@jsquash/resize": "wasm 缩放（尺寸滑块）",

    "exifr": "读 EXIF/XMP/IPTC/GPS，支持 File/ArrayBuffer",
    "piexifjs": "JPEG 的 EXIF 写入与整体移除",
    "@contentauth/c2pa-web": "读取 C2PA 内容凭证（AI 生成标识）"
  }
}
```

> 说明：`@jsquash/*` 每个包都自带 `*.wasm` 与 worker 封装，构建时按路由 code-split，只有进到对应工具页才下载对应 wasm。

---

## 4. 目录结构

```
photoutil/
├─ astro.config.mjs          # output: 'static'，站点 URL、sitemap 集成
├─ public/
│  ├─ robots.txt
│  └─ og/                    # 各页 Open Graph 图（静态生成）
├─ src/
│  ├─ layouts/BaseLayout.astro      # <head>、canonical、结构化数据、顶部承诺条
│  ├─ components/
│  │  ├─ PrivacyBanner.astro        # 全站顶部：Files are processed in your browser...
│  │  ├─ Footer.astro               # 内链区（工具名实链接）
│  │  ├─ Faq.astro                  # FAQ 区块，自动输出 FAQPage 结构化数据
│  │  └─ tools/
│  │     ├─ Compressor.tsx          # 首页压缩工具（Island, client:load）
│  │     ├─ MetadataViewer.tsx      # 元数据查看/抹除（client:visible）
│  │     └─ Converter.tsx           # 格式转换通用组件（client:visible）
│  ├─ lib/
│  │  ├─ worker/
│  │  │  ├─ codec.worker.ts         # 编解码 worker 入口
│  │  │  └─ pool.ts                 # Worker 池调度
│  │  ├─ compress.ts                # 压缩 pipeline（decode→resize→encode）
│  │  ├─ convert.ts                 # 格式转换矩阵
│  │  ├─ metadata.ts                # 读取 + 抹除元数据
│  │  └─ format.ts                  # 体积/尺寸格式化等工具函数
│  ├─ pages/
│  │  ├─ index.astro                          # /  photo compressor
│  │  ├─ image-metadata-viewer.astro          # 隐私视角
│  │  ├─ photo-metadata-viewer.astro
│  │  ├─ exif-viewer.astro                    # 摄影师视角
│  │  ├─ webp-to-jpg.astro                    # 转换 6 页（统一模板）
│  │  ├─ jpg-to-png.astro
│  │  ├─ png-to-jpg.astro
│  │  ├─ webp-to-png.astro
│  │  ├─ png-to-webp.astro
│  │  ├─ jpg-to-webp.astro
│  │  ├─ privacy.astro                        # 隐私政策（呼应承诺）
│  │  └─ 404.astro
│  └─ content/                       # 正文与 FAQ 文案（Markdown/MDX），与工具组件解耦
└─ vercel.json                       # 响应头（wasm MIME、缓存、安全头）
```

---

## 5. 页面与路由映射

| 路由 | 目标词 | 挂载工具 | 抓取优先级 |
|---|---|---|---|
| `/` | photo compressor | `Compressor` | 最高（首屏即可用） |
| `/image-metadata-viewer` | image metadata viewer | `MetadataViewer`（隐私视角文案） | 高 |
| `/photo-metadata-viewer` | photo metadata viewer | `MetadataViewer` | 高 |
| `/exif-viewer` | exif viewer | `MetadataViewer`（摄影师视角文案） | 高 |
| `/webp-to-jpg` | webp to jpg | `Converter(from=webp,to=jpg)` | 中 |
| `/jpg-to-png` | jpg to png | `Converter(jpg→png)` | 中 |
| `/png-to-jpg` | png to jpg | `Converter(png→jpg)` | 中 |
| `/webp-to-png` | webp to png | `Converter(webp→png)` | 中 |
| `/png-to-webp` | png to webp | `Converter(png→webp)` | 中 |
| `/jpg-to-webp` | jpg to webp | `Converter(jpg→webp)` | 中 |
| `/image-resizer`（第 8~12 周） | image resizer | `Compressor`（仅尺寸） | 上线后再开 |

转换页全部由 `Converter` 组件 + 一份「格式说明 + 3 个 H2 + 5 条 FAQ」文案数据驱动，**一个模板批量产出**，正文各自不同，避免互相抄袭（与产品文档要求一致）。

---

## 6. 核心功能实现

### 6.1 压缩引擎（首页）

处理 pipeline：

```
File
 → (主线程) 读为 ArrayBuffer，交给 Worker
 → (Worker) 解码：@jsquash/{jpeg|png|webp}.decode  → ImageData
 → (Worker) 可选缩放：@jsquash/resize（尺寸滑块 / 最大边长限制）
 → (Worker) 编码：mozjpeg / oxipng / libwebp，传入 quality
 → 返回压缩后 ArrayBuffer + 元信息（原尺寸/新尺寸/原体积/新体积）
 → (主线程) 生成 Blob URL，展示体积对比，一键下载
```

要点：

- **质量滑块**：默认 `quality = 75`（JPEG/WebP），PNG 走 oxipng 无损优化。
- **体积对比**：处理后用 Blob 的 `size` 与原始 `file.size` 计算压缩率，直接展示「X MB → Y KB (-Z%)」，这是转化点。
- **批量**：多文件进 Worker 池，逐张回报进度。
- **一键下载**：单张直接 `<a download>`；多张用 `fflate` 打包 zip（纯前端压缩，体积很小，按需动态 import）。

```ts
// src/lib/compress.ts（示意）
export async function compressImage(
  buf: ArrayBuffer,
  opts: { quality: number; maxEdge?: number; mime: string }
): Promise<{ data: ArrayBuffer; width: number; height: number }> {
  const { decode, encode } = await pickCodec(opts.mime); // 按 mime 动态 import
  let img = await decode(buf);
  if (opts.maxEdge) img = await resize(img, fitEdge(img, opts.maxEdge));
  const data = await encode(img, { quality: opts.quality });
  return { data, width: img.width, height: img.height };
}
```

### 6.2 元数据查看与抹除（第二战场）

**读取**（`exifr`）：相机型号、镜头、拍摄时间、GPS、色彩空间、文件大小；`@contentauth/c2pa-web` 读 C2PA 清单判断是否 AI 生成。

**抹除**（真正的转化动作）——分格式精确剥离，而不是整张重编码（重编码会掉画质）：

| 格式 | 做法 |
|---|---|
| JPEG | `piexif.remove(dataURL)` 移除整段 EXIF/APP 段，同时剥离 APP11 里的 C2PA（JUMBF） |
| PNG | 遍历 chunk，丢弃 `tEXt / zTXt / iTXt / eXIf` 等辅助块，保留 IHDR/IDAT/IEND |
| WebP | 按 RIFF chunk 遍历，丢弃 `EXIF / XMP `，修正 RIFF 长度 |

```ts
// src/lib/metadata.ts（示意）
export async function readMetadata(buf: ArrayBuffer) {
  const exif = await exifr.parse(buf, { gps: true, xmp: true, iptc: true });
  const c2pa = await tryReadC2pa(buf); // 可能不存在
  return { exif, c2pa, size: buf.byteLength };
}
export function stripMetadata(buf: ArrayBuffer, mime: string): ArrayBuffer { /* 见上表分格式实现 */ }
```

交互：拖图 → 立刻展示可读字段 → 醒目按钮「Remove ALL metadata & download」。隐私页面文案强调 GPS 泄露，`exif-viewer` 页面强调参数分析。

### 6.3 格式转换矩阵（内页）

`Converter` 组件支持 3×3 的从/到组合，实际只开放产品文档里列出的 6 条：

```
from ∈ {jpeg, png, webp}   to ∈ {jpeg, png, webp}   且 from ≠ to
```

实现即「用 A 的 wasm 解码 → 用 B 的 wasm 编码」，与压缩共用 `codec.worker`。转换默认无损/高质量，可选质量参数。每页正文由 `src/content/` 提供，模板自动带上 FAQ 结构化数据。

### 6.4 Worker 池与内存管理（最容易翻车的部分）

- **Worker 池**：`navigator.hardwareConcurrency` 取 min(4) 个 worker，轮询派发；用 `Transferable ArrayBuffer` 零拷贝传数据。
- **Worker 内用 OffscreenCanvas**（`@jsquash` 原生支持），避免主线程 ImageData 占用。
- **iOS Safari 内存红线**（产品文档第 4 周必测项）：单张图解码后的 `width*height*4` 字节能轻松吃掉几百 MB，批量 30 张必崩。对策：
  - 池并发**串行化**（iOS 上并发降到 1~2）；
  - 处理完立即 `URL.revokeObjectURL` 并释放 ImageData；
  - 大图先按 `maxEdge` 缩放再编码；
  - 监听 `worker.onerror`，单张失败不影响整批，回报给用户。
- **降级**：若环境不支持 OffscreenCanvas/wasm，回退到主线程 `canvas` + `canvas.convertToBlob`，功能可用但慢（仅在检测到能力缺失时触发）。

---

## 7. 性能与 Core Web Vitals

- **LCP**：首页首屏就是上传框，纯 HTML/CSS，无阻塞 JS；工具 Island 用 `client:load`，wasm **不预加载**，点「开始压缩」时才 `import()`，保证首屏轻。
- **CLS**：为工具区预留固定高度占位，进度/结果不顶动正文。
- **wasm 体积**：mozjpeg/libwebp/oxipng 各约几百 KB，按路由拆分，只有对应页面下载对应 wasm。
- **字体**：系统字体栈优先，避免 Web Font 拖慢首屏；正文用可读性优先的度量。
- **静态产物**：Astro 输出纯静态 HTML，Cloudflare 边缘缓存，TTFB 低。

---

## 8. SEO 技术实现

| 项 | 做法 |
|---|---|
| 渲染方式 | 构建时静态直出，正文与 FAQ 全在 HTML 里（不依赖 JS） |
| Title/H1 | 每页唯一，按产品文档指定（如首页 `Photo Compressor — ...` / H1 `Photo Compressor`） |
| canonical | `BaseLayout` 统一注入，指向规范 URL |
| sitemap | `@astrojs/sitemap` 自动生成，第 3 周全量提交 Search Console |
| robots.txt | 放行全站，指向 sitemap |
| 结构化数据 | 工具页输出 `SoftwareApplication`；`exif-viewer` 页输出 `HowTo`；FAQ 区块输出 `FAQPage`；全站输出 `BreadcrumbList` |
| 内链 | 页脚放**工具名实链接**（非「相关文章」弱链接）；首页给每个内页放链接、每页回链首页一次 |
| Open Graph | 每页独立 OG 图与描述，利于社交分享 |
| 404 | 自定义 404 页，回链首页与主要工具页 |

> 结构化数据全部构建时生成，不依赖客户端 JS，避免「JS 渲染内容不被优先抓取」的问题。

---

## 9. 部署与 CI/CD

**部署形态**：Vercel 托管 `dist/` 静态产物；DNS 走 Cloudflare，开启代理（橙云），统一缓存与安全头。

`vercel.json` 关键响应头：

```jsonc
{
  "headers": [
    {
      "source": "/_astro/(.*)\\.wasm",
      "headers": [
        { "key": "Content-Type", "value": "application/wasm" },
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    },
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "geolocation=(), camera=(), microphone=()" }
      ]
    }
  ]
}
```

**CI/CD**：GitHub 主分支 push → Vercel 自动构建部署；如需定时重建（例如后续做内容日更），用 GitHub Actions 触发 Vercel Deploy Hook（与既有工作流习惯一致）。

**COOP/COEP 取舍（重要）**：
- 若启用 wasm 多线程（SharedArrayBuffer）需加 `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp`，但会**阻断第三方脚本**（含 AdSense）。
- 结论：**默认不开多线程**，压缩用单线程 wasm（对图片工具足够）；把广告与工具页隔离开，避免互相拖累。这是有意识的取舍，写进决策记录。

---

## 10. 隐私与安全

- **承诺可验证**：站点无任何上传接口，文件只在内存流转。`privacy.astro` 明确写清「不收集、不上传、不留存」。
- **CSP**：限制 `script-src` 为自身域名 + 广告域，`connect-src` 仅分析与广告端点，`object-src 'none'`。
- **零第三方负担**：分析用无 cookie 方案；除广告外不引入多余 SDK。
- **不落盘**：不使用持久化存储存用户图片（如需记住偏好，仅存轻量设置）。

---

## 11. 浏览器兼容与降级

| 能力 | 检测 | 降级 |
|---|---|---|
| WebAssembly | `typeof WebAssembly` | 回退 canvas 编解码（慢，功能可用） |
| OffscreenCanvas | `'OffscreenCanvas' in window` | Worker 内退回 ImageData → 主线程 |
| WebP/AVIF 编码 | 试编码探测 | 隐藏不支持的转换目标 |
| 多文件 zip 下载 | 动态 import `fflate` | 退化为逐张下载 |
| 移动端 | 触摸拖拽 | 文件选择按钮为主入口 |

---

## 12. 埋点与分析

- **Cloudflare Web Analytics**：页面访问、来源、Web Vitals（不采集用户身份）。
- **业务事件**（仅本地/聚合、不含文件内容）：进入工具页、开始处理、处理成功、下载点击、抹除元数据点击。用于判断「上传框→下载」转化率，指导首页文案。
- 不记录文件名、不上报任何图片数据。

---

## 13. 关键决策记录（ADR 摘要）

| 决策 | 结论 | 原因 |
|---|---|---|
| 框架 | Astro 静态导出 | 零 JS 默认 + HTML 正文直出，最契合 SEO 与低 JS 目标 |
| 编解码 | 浏览器内 wasm（@jsquash） | 满足「零后端、零 API、文件不上传」 |
| 抹除元数据方式 | 分格式精确剥离 chunk | 保画质，避免整张重编码 |
| 多线程 wasm | 默认不开 | COOP/COEP 与广告冲突，收益不值 |
| 付费墙 | 前期不做 | 与产品文档一致，先要自然流量 |

---

## 14. 里程碑（对齐产品文档 4 周）

| 周 | 技术任务 | 验收 |
|---|---|---|
| 第 1 周 | 搭 Astro + Tailwind 脚手架；实现 `Compressor` + `codec.worker`；首页上线；提交 Search Console | 首页可用、可下载、Lighthouse 性能达标 |
| 第 2 周 | 实现 `MetadataViewer`（读 + 抹除）；三页上线；首页加内链 | GPS 可视化、抹除后二次读取为空 |
| 第 3 周 | 实现 `Converter`；6 个转换页批量上线；sitemap 全量提交 | 每个转换对独立可用、正文不重复 |
| 第 4 周 | 补正文与 FAQ、结构化数据；手机端实测 | iPhone Safari 批量 30 张不崩 |
| 第 5 周起 | 外链与内容迭代；按数据决定是否上 `/image-resizer` | 首页 6 周内进前十；元数据页 3 个月内进前 30 |

---

## 15. 测试清单

- **功能**：各格式压缩/转换/抹除结果可下载且能正常打开；多文件批量；体积对比数值正确。
- **兼容**：Chrome/Safari/Firefox/Edge 桌面 + iOS Safari + Android Chrome。
- **极限**：40MP 大图、PNG 长图、30 张批量、超大 GIF（明确不支持则提示）。
- **性能**：Lighthouse（Performance/SEO/Best Practices 均 > 90）。
- **SEO**：view-source 能看到正文与 FAQ；结构化数据通过 Google 富媒体测试。
- **隐私**：DevTools Network 全程无任何文件字节上行。
