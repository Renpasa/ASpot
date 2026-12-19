import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes';
import spotRoutes from './routes/spot.routes';
import socialRoutes from './routes/social.routes';
import uploadRoutes from './routes/upload.routes';
import { uploadsDir } from './controllers/upload.controller';
import { metricsHandler, metricsMiddleware } from './metrics';

const app = express();

app.use(cors());
// Uploads carry a downscaled image as a JSON data URL, so this route gets a
// larger body limit than the global parser below (all other routes stay at
// the Express default). Mounted first so its parser runs for this path.
app.use('/api/uploads', express.json({ limit: '6mb' }), uploadRoutes);
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/metrics', metricsHandler);

app.use('/api/auth', authRoutes);
app.use('/api/spots', spotRoutes);
app.use('/api/spots', socialRoutes);

app.use('/uploads', express.static(uploadsDir));

export default app;
