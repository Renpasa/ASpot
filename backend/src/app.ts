import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes';
import spotRoutes from './routes/spot.routes';
import socialRoutes from './routes/social.routes';
import { metricsHandler, metricsMiddleware } from './metrics';

const app = express();

app.use(cors());
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/metrics', metricsHandler);

app.use('/api/auth', authRoutes);
app.use('/api/spots', spotRoutes);
app.use('/api/spots', socialRoutes);

export default app;
