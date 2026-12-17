import { handleAiEnhance, type ApiRequest, type ApiResponse } from '../server/handlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return handleAiEnhance(req, res);
}
