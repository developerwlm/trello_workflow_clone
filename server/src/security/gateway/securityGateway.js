import attachSecurityContext from './securityContext.js';
import { buildSecurityHeadersMiddleware, extraSecurityHeaders } from './securityHeaders.js';
import { requestValidationPipeline, trackApiRequestMetric } from './requestValidation.js';

export function applySecurityGateway(app) {
  app.disable('x-powered-by');
  app.use(attachSecurityContext);
  app.use(buildSecurityHeadersMiddleware());
  app.use(extraSecurityHeaders);
  app.use('/api', trackApiRequestMetric);
  app.use('/api', requestValidationPipeline);
}

export default applySecurityGateway;
