import dotenv from 'dotenv';
dotenv.config();   // MUST be first

// Day boundaries ("today") and HH:mm labels follow this timezone, not the host's UTC clock.
// Override with APP_TIMEZONE in the environment if the team is elsewhere. (The host's own TZ,
// often UTC, is deliberately ignored.) Node applies a runtime TZ change to all later Date calls.
process.env.TZ = process.env.APP_TIMEZONE || 'Asia/Kolkata';

import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import screenshotRoutes from './routes/screenshots.js';
import activityRoutes from './routes/activity.js';
import { errorHandler } from './middleware/errorHandler.js';
import { startSchedulers } from './tasks/scheduler.js';
import { runCleanupIfDue } from './services/cleanupService.js';

console.log("URL:", process.env.SUPABASE_URL);
console.log("KEY:", process.env.SUPABASE_SERVICE_ROLE_KEY ? "Loaded" : "Missing");
console.log("Timezone:", process.env.TZ, "| local time now:", new Date().toString());

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('combined'));

// Any request also checks whether the 24-hour screenshot cleanup is due (no-op otherwise).
app.use((req, res, next) => {
  runCleanupIfDue();
  next();
});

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

