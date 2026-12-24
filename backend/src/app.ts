import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes';
import spotRoutes from './routes/spot.routes';
import mediaRoutes from './routes/media.routes';

const app = express();

app.use(cors());
// Uploads are bounded base64 JSON (10 MiB image + JSON/base64 overhead).
app.use(express.json({ limit: '15mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/spots', spotRoutes);
app.use('/api/media', mediaRoutes);

export default app;
