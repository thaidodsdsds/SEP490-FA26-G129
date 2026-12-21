import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import env from './config/env.js';
import { API_PREFIX } from './common/constants.js';
import { getLanIpInfo } from './utils/network.js';
import { buildSuccessResponse } from './common/response.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { authenticate } from './middlewares/auth.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { notFoundHandler } from './middlewares/notFoundHandler.js';
import { AppError } from './common/errors.js';
import authRouter from './routes/authRouter.js';
import profileRouter from './routes/profileRouter.js';
import adminRouter from './routes/adminRouter.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import customerRoutes from './modules/customers/customers.routes.js';
import serviceTypesRoutes from './modules/service-types/service-types.routes.js';
import proceduresRoutes from './modules/procedures/procedures.routes.js';
import masterStandardsRoutes from './modules/master-standards/master-standards.routes.js';
import serviceRequestsRoutes from './modules/service-requests/service-requests.routes.js';
import quotationsRoutes from './modules/quotations/quotations.routes.js';
import contractsRoutes from './modules/contracts/contracts.routes.js';
import devicesRoutes from './modules/devices/devices.routes.js';
import workOrdersRoutes from './modules/work-orders/work-orders.routes.js';
import uploadsRoutes from './modules/uploads/uploads.routes.js';
import calibrationRecordsRoutes from './modules/calibration-records/calibration-records.routes.js';
import certificatesRoutes from './modules/certificates/certificates.routes.js';
import sealsRoutes from './modules/seals/seals.routes.js';
import verificationRoutes from './modules/verification/verification.routes.js';
import warehouseRoutes from './modules/warehouse/warehouse.routes.js';
import publicRoutes from './modules/public/public.routes.js';
import crmRoutes from './modules/crm/crm.routes.js';

const app = express();

// Lấy đúng IP client khi chạy sau reverse proxy cho SealVerificationLog.source_ip.
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        origin === env.frontendUrl ||
        env.nodeEnv !== 'production' ||
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/.test(
          origin,
        )
      ) {
        callback(null, true);
      } else {
        callback(null, env.frontendUrl);
      }
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(requestLogger);

const uploadsStaticHandlers = [
  (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Content-Disposition', 'inline');
    next();
  },
  express.static(path.resolve(process.cwd(), 'uploads')),
];

app.use('/uploads', ...uploadsStaticHandlers);
app.use(`${API_PREFIX}/uploads/static`, ...uploadsStaticHandlers);

app.use(`${API_PREFIX}/auth`, authRouter);
app.use(`${API_PREFIX}/profile`, profileRouter);
app.use(`${API_PREFIX}/admin`, adminRouter);
app.use(`${API_PREFIX}/dashboard`, dashboardRoutes);
app.use(`${API_PREFIX}/customers`, customerRoutes);
app.use(`${API_PREFIX}/service-types`, serviceTypesRoutes);
app.use(`${API_PREFIX}/calibration-procedures`, proceduresRoutes);
app.use(`${API_PREFIX}/master-standards`, masterStandardsRoutes);
app.use(`${API_PREFIX}/service-requests`, serviceRequestsRoutes);
app.use(`${API_PREFIX}/quotations`, quotationsRoutes);
app.use(`${API_PREFIX}/contracts`, contractsRoutes);
app.use(`${API_PREFIX}/devices`, devicesRoutes);
app.use(`${API_PREFIX}/work-orders`, workOrdersRoutes);
app.use(`${API_PREFIX}/uploads`, uploadsRoutes);
app.use(`${API_PREFIX}/calibration-records`, calibrationRecordsRoutes);
app.use(`${API_PREFIX}/certificates`, certificatesRoutes);
app.use(`${API_PREFIX}/seals`, sealsRoutes);
app.use(`${API_PREFIX}/verify`, verificationRoutes);
app.use(`${API_PREFIX}/warehouse`, warehouseRoutes);
app.use(`${API_PREFIX}/public`, publicRoutes);
app.use(`${API_PREFIX}/crm`, crmRoutes);

app.get(`${API_PREFIX}/health`, async (req, res, next) => {
  try {
    res.status(200).json(
      buildSuccessResponse({
        status: 'ok',
        environment: env.nodeEnv,
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (error) {
    next(error);
  }
});

app.get(`${API_PREFIX}/system/lan-ip`, (req, res) => {
  res.status(200).json(
    buildSuccessResponse(getLanIpInfo()),
  );
});

app.get(`${API_PREFIX}/secure-check`, authenticate, (req, res) => {
  res.status(200).json(
    buildSuccessResponse({
      status: 'authorized',
      user: req.user,
    }),
  );
});


app.use((req, res, next) => {
  next(new AppError(`Unhandled route: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND', { path: req.originalUrl }));
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;