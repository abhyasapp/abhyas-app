const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const distDir = path.join(__dirname, 'dist');
const useDist =
  process.env.NODE_ENV === 'production' &&
  fs.existsSync(path.join(distDir, 'index.html'));
const staticDir = useDist ? distDir : __dirname;

app.use(
  express.static(staticDir, {
    extensions: ['html'],
  })
);

app.listen(PORT, HOST, () => {
  console.log(`Abhyas server listening on http://${HOST}:${PORT}`);
});
