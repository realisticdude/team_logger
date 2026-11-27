import dotenv from 'dotenv';
dotenv.config();   // MUST be first

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import screenshotRoutes from './routes/screenshots.js';
import activityRoutes from './routes/activity.js';
import { errorHandler } from './middleware/errorHandler.js';
import { startSchedulers } from './tasks/scheduler.js';

console.log("URL:", process.env.SUPABASE_URL);
console.log("KEY:", process.env.SUPABASE_SERVICE_ROLE_KEY ? "Loaded" : "Missing");

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('combined'));

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/screenshots', screenshotRoutes);
app.use('/api/activity', activityRoutes);

// Start scheduled tasks
startSchedulers();

app.get('/', (req, res) => {
  res.send('Team Logger Backend Running');
});

// Error handler must be registered after all routes.
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

