import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  handleSearch,
  handleScrapeUrl,
  handleProxyPdf,
  handleAiEnhance,
} from './server/handlers.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// API: Search ALL sites on the web with pagination (30 results per page)
app.get('/api/search', (req: Request, res: Response) => handleSearch(req as any, res as any));

// API: Direct Web Page URL Scraper
app.post('/api/scrape-url', (req: Request, res: Response) => handleScrapeUrl(req as any, res as any));

// API: Proxy PDF streaming with automatic filename resolution & COOKIE-CHECK BLOCKER
app.get('/api/proxy-pdf', (req: Request, res: Response) => handleProxyPdf(req as any, res as any));

// API: Suggestions for popular search queries
app.post('/api/ai-enhance', (req: Request, res: Response) => handleAiEnhance(req as any, res as any));

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
  });
}

startServer();
