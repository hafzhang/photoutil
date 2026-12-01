import { useState } from 'react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge, type BadgeProps } from '../ui/badge';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { Separator } from '../ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../ui/accordion';

type Tone = NonNullable<BadgeProps['variant']>;

interface Block {
  name: string;
  comp: string;
  tone: Tone;
  note: string;
  width?: 'full' | 'wide' | 'half';
}

interface PageSpec {
  id: string;
  label: string;
  route: string;
  summary: string;
  blocks: Block[];
}

const PAGES: PageSpec[] = [
  {
    id: 'home',
    label: '首页',
    route: '/',
    summary: '单一入口：压缩工具 + 内容板块，承担主关键词与转化。',
    blocks: [
      { name: '隐私条 Privacy bar', comp: 'Alert · accent', tone: 'accent', note: '全站顶部一句话信任背书：文件不上传。' },
      { name: '顶栏 Header', comp: 'Nav + Button(ghost)', tone: 'outline', note: 'sticky 玻璃态顶栏，品牌 logo + 3 个导航项（含 active 高亮）。' },
      { name: 'Hero', comp: 'Badge(eyebrow) + h1 + Button + Badge', tone: 'accent', note: '居中大标题 + 品牌词强调 + 信任徽章行（4 个 Badge）。' },
      { name: '工具卡片 Tool card', comp: 'Card + Button + Slider + Select + Badge', tone: 'default', note: '页面核心。拖拽区 + 质量滑块 + 尺寸下拉 + 结果列表（每项带 -N% Badge）。', width: 'full' },
      { name: '特性卡片 ×3 Features', comp: 'Card + Badge', tone: 'info', note: '三栏卖点：隐私 / 批量 / 质量可控。' },
      { name: 'How-to 步骤', comp: 'Card(有序列表) + Badge(编号)', tone: 'outline', note: '三步操作说明，利于 HowTo 结构化数据。' },
      { name: '正文段落 ×3', comp: 'H2 + p + Link', tone: 'outline', note: '安全吗 / 压到多大 / 格式对比，原创长文案承载长尾词。' },
      { name: 'FAQ', comp: 'Accordion', tone: 'success', note: '5 条问答，独立 FAQPage 结构化数据。' },
      { name: 'More tools 内链', comp: 'Link', tone: 'outline', note: '指向其余 9 个工具页，做站内权重流转。' },
      { name: 'Footer', comp: '4 列链接 + Separator', tone: 'outline', note: '品牌 + Image tools + Convert + About。' },
    ],
  },
  {
    id: 'convert',
    label: '转换页 ×6',
    route: '/webp-to-jpg · /jpg-to-png · …',
    summary: '每个“A→B”组合独立成页，吃长尾词，正文 HTML 直出。',
    blocks: [
      { name: '顶栏 Header', comp: 'Nav + Button(ghost)', tone: 'outline', note: '同首页，共享布局。' },
      { name: '面包屑 Breadcrumb', comp: 'Badge(outline) / nav', tone: 'outline', note: 'Home / WebP to JPG，配合 BreadcrumbList 结构化数据。' },
      { name: 'H1 + 导语', comp: 'h1 + p', tone: 'accent', note: '标题即目标词，导语简述场景。' },
      { name: '工具卡片 Converter', comp: 'Card + Button + Badge', tone: 'default', note: '与首页共用 ImageTool，仅改 accept / targetMime。', width: 'full' },
      { name: 'How-to 步骤', comp: 'Card(有序列表)', tone: 'outline', note: '上传 → 转换 → 下载。' },
      { name: '正文段落 ×N', comp: 'H2 + p + Link', tone: 'outline', note: '格式差异、画质、兼容性等原创内容。' },
      { name: 'FAQ', comp: 'Accordion', tone: 'success', note: '该转换组合的问答。' },
      { name: 'Footer', comp: '4 列链接', tone: 'outline', note: '全站共享。' },
    ],
  },
  {
    id: 'meta',
    label: '元数据页 ×3',
    route: '/image-metadata-viewer · /exif-viewer · …',
    summary: '查看 + 一键剥离 EXIF/GPS/XMP/C2PA，三个页面不同切入角度。',
    blocks: [
      { name: '顶栏 Header', comp: 'Nav + Button(ghost)', tone: 'outline', note: '共享布局。' },
      { name: '面包屑 Breadcrumb', comp: 'Badge(outline) / nav', tone: 'outline', note: 'Home / EXIF Viewer。' },
      { name: 'H1 + 导语 + 角度句', comp: 'h1 + p', tone: 'accent', note: '三个页面用不同 angle 做差异化，避免重复内容。' },
      { name: '工具卡片 Viewer', comp: 'Card + Alert + Badge + Button + 表格', tone: 'default', note: '缩略图预览 + 风险提示 Alert（GPS 红 / XMP 黄 / C2PA 紫）+ 字段表 + “剥离并下载”。', width: 'full' },
      { name: 'How-to 步骤', comp: 'Card(有序列表)', tone: 'outline', note: '上传 → 读取 → 剥离。' },
      { name: '正文段落 ×N', comp: 'H2 + p + Link', tone: 'outline', note: '隐私风险、如何检查、平台会保留什么。' },
      { name: 'FAQ', comp: 'Accordion', tone: 'success', note: '元数据相关问答。' },
      { name: 'Footer', comp: '4 列链接', tone: 'outline', note: '全站共享。' },
    ],
  },
  {
    id: 'privacy',
    label: '隐私页',
    route: '/privacy',
    summary: '合规与信任页，说明“零上传”的实现方式。',
    blocks: [
      { name: '顶栏 Header', comp: 'Nav + Button(ghost)', tone: 'outline', note: '共享布局。' },
      { name: 'H1 + 正文', comp: 'h1 + h2 + p', tone: 'accent', note: '纯文本长内容页。' },
      { name: 'Footer', comp: '4 列链接', tone: 'outline', note: '全站共享。' },
    ],
  },
];

const WIDTH_CLASS: Record<NonNullable<Block['width']>, string> = {
  full: 'w-full',
  wide: 'w-5/6',
  half: 'w-2/3',
};

export default function UiStructure() {
  const [showLabels, setShowLabels] = useState(true);

  return (
    <div className="space-y-8">
      {/* 控件库图例 */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>控件库（shadcn/ui 风格）</CardTitle>
              <CardDescription>Tailwind + Radix 无头组件，零运行时样式，可静态直出。</CardDescription>
            </div>
            <Badge variant="accent">6 个基础控件</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Button</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button>Default</Button>
              <Button variant="accent">Accent</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="success">Success</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="link">Link</Button>
            </div>
          </div>
          <Separator />
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Badge</p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="accent">Accent</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="success">Success</Badge>
              <Badge variant="warning">Warning</Badge>
              <Badge variant="danger">Danger</Badge>
              <Badge variant="info">Info</Badge>
            </div>
          </div>
          <Separator />
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Alert</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Alert variant="accent">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 3l7 3v5.5c0 4.3-2.9 7.7-7 9-4.1-1.3-7-4.7-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
                <AlertTitle>隐私提示</AlertTitle>
                <AlertDescription>文件全程在浏览器内处理，绝不上传。</AlertDescription>
              </Alert>
              <Alert variant="danger">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 8v5m0 3h.01M10.3 3.9L2.5 17.4A1.5 1.5 0 003.8 20h16.4a1.5 1.5 0 001.3-2.6L13.7 3.9a1.5 1.5 0 00-2.6 0z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                </svg>
                <AlertTitle>GPS 定位已找到</AlertTitle>
                <AlertDescription>这张照片带有位置信息，分享前建议剥离。</AlertDescription>
              </Alert>
            </div>
          </div>
          <Separator />
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Card</p>
              <Card>
                <CardContent className="p-4">
                  <p className="text-sm font-semibold">卡片容器</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">圆角 16px · 暖边 · 柔和阴影</p>
                </CardContent>
              </Card>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Tabs</p>
              <Tabs defaultValue="a">
                <TabsList>
                  <TabsTrigger value="a">JPG</TabsTrigger>
                  <TabsTrigger value="b">PNG</TabsTrigger>
                </TabsList>
                <TabsContent value="a" className="text-xs text-[var(--muted)]">JPG 面板内容</TabsContent>
                <TabsContent value="b" className="text-xs text-[var(--muted)]">PNG 面板内容</TabsContent>
              </Tabs>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Accordion</p>
              <Accordion type="single" collapsible defaultValue="x">
                <AccordionItem value="x">
                  <AccordionTrigger>可展开问答</AccordionTrigger>
                  <AccordionContent>折叠内容，用于 FAQ。</AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 按页面类型的结构图 */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>页面结构图</CardTitle>
              <CardDescription>切换页面类型，查看从上到下的区块层级与所用控件。</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowLabels((v) => !v)}>
              {showLabels ? '隐藏控件标注' : '显示控件标注'}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue={PAGES[0].id}>
            <TabsList>
              {PAGES.map((p) => (
                <TabsTrigger key={p.id} value={p.id}>
                  {p.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {PAGES.map((p) => (
              <TabsContent key={p.id} value={p.id}>
                <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-[var(--muted)]">{p.route}</span>
                  <span className="text-[var(--muted)]">— {p.summary}</span>
                </div>

                {/* 设备线框 */}
                <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] p-3 sm:p-4">
                  <div className="space-y-2">
                    {p.blocks.map((b) => (
                      <div
                        key={b.name}
                        className={`group mx-auto flex items-center gap-3 rounded-[10px] border border-dashed border-[#dcd2c1] bg-[var(--surface)] px-3 py-2.5 transition-all hover:-translate-y-px hover:border-[var(--brand)] hover:shadow-[var(--shadow-sm)] ${WIDTH_CLASS[b.width ?? 'full']}`}
                      >
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[var(--brand-soft)] text-[11px] font-bold text-[var(--brand-dark)]">
                          {b.name.slice(0, 1)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--fg)]">
                          {b.name}
                        </span>
                        {showLabels && (
                          <Badge variant={b.tone} className="shrink-0 font-mono text-[11px]">
                            {b.comp}
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 区块说明 */}
                <Accordion type="multiple" className="mt-4 space-y-2">
                  {p.blocks.map((b, i) => (
                    <AccordionItem key={b.name} value={`${p.id}-${i}`}>
                      <AccordionTrigger>
                        <span className="flex items-center gap-2">
                          {b.name}
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {b.comp}
                          </Badge>
                        </span>
                      </AccordionTrigger>
                      <AccordionContent>{b.note}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
