import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.js';
import {
  cancelServiceRequestHandler,
  createServiceRequestHandler,
  getServiceRequestDetailHandler,
  getServiceRequestsHandler,
  getTechnicalAppraisalsHandler,
  reviewTechnicalAppraisalHandler,
  submitForTechnicalAppraisalHandler,
  updateServiceRequestHandler,
} from './service-requests.controller.js';

const serviceRequestsRoutes = Router();

// Xác thực token đăng nhập
serviceRequestsRoutes.use(authenticate);

serviceRequestsRoutes.get('/technical-appraisals', getTechnicalAppraisalsHandler);
serviceRequestsRoutes.get('/', getServiceRequestsHandler);
serviceRequestsRoutes.post('/', createServiceRequestHandler);
serviceRequestsRoutes.get('/:id', getServiceRequestDetailHandler);
serviceRequestsRoutes.put('/:id', updateServiceRequestHandler);
serviceRequestsRoutes.patch('/:id/cancel', cancelServiceRequestHandler);
serviceRequestsRoutes.post('/:id/submit-technical-review', submitForTechnicalAppraisalHandler);
serviceRequestsRoutes.post('/:id/technical-appraisal', reviewTechnicalAppraisalHandler);

export default serviceRequestsRoutes;

