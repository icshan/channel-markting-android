// 覆盖父目录(`~/postcss.config.js`)中的全局 PostCSS 配置，
// admin-web 不依赖 tailwind/postcss 插件，使用空 plugins 防止 Vite 误加载。
module.exports = { plugins: [] };
