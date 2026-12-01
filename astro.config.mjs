// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// 纯前端静态站点：所有图片处理都在浏览器内完成，无后端、无 API。
// https://astro.build/config
export default defineConfig({
  site: 'https://www.photoutil.com',
  output: 'static',
  integrations: [
    react(),
    sitemap({
      // 内部页面（设计稿/结构图）不进 sitemap
      filter: (page) => !page.includes('/ui-structure'),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    worker: {
      format: 'es',
    },
    // @jsquash 编解码器通过 new URL('*.wasm', import.meta.url) 定位 wasm，
    // dev 下必须跳过依赖预打包，否则该 URL 会被改写错。
    optimizeDeps: {
      exclude: [
        '@jsquash/jpeg',
        '@jsquash/png',
        '@jsquash/webp',
        '@jsquash/oxipng',
        '@jsquash/resize',
      ],
    },
  },
});
