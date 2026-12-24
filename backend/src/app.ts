import express from 'express';
import cors from 'cors';
import authRoutes from './modules/auth';
import spotRoutes from './modules/spots';

const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/spots', spotRoutes);

export default app;
