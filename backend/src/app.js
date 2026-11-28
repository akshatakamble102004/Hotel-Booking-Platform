const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');
const env = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: env.frontendUrl.split(',').map((s) => s.trim()),
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
}));
app.use(express.json({ limit: '1mb' }));
if (!env.isTest) app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// Only panorama images and profile photos (random, unguessable file names; images only) are public.
// KYC documents live in storage/kyc and are served exclusively through the authorised
// /api/kyc/:id/documents endpoint.
app.use('/uploads/avatars', express.static(path.join(env.publicUploadDir, 'avatars'), { fallthrough: false, index: false, setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff') }));
app.use('/uploads/panoramas', express.static(path.join(env.publicUploadDir, 'panoramas'), { fallthrough: false, index: false }));

const openApiPath = path.resolve(__dirname, '../../docs/openapi.yaml');
if (fs.existsSync(openApiPath)) {
  const spec = YAML.parse(fs.readFileSync(openApiPath, 'utf8'));
  app.get('/api/openapi.json', (req, res) => res.json(spec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(spec));
}

app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
