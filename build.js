import { copyFile, mkdir } from 'node:fs/promises';

const files = [
  'index.html',
  'src/app/index.js',
  'src/app/state.js',
  'src/app/provider.js',
  'src/ui/index.js',
  'src/ui/debug.js',
  'src/ui/gallery.js',
  'src/ui/preview.js',
  'src/ui/widgets.js',
  'src/ui/ui.css'
];

await Promise.all(['dist/src/app', 'dist/src/ui'].map(path => mkdir(path, { recursive: true })));
await Promise.all(files.map(path => copyFile(path, `dist/${path}`)));
