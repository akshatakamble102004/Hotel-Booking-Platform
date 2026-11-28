const axios = require('axios');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { ModelPrediction } = require('../models');

const http = axios.create({ baseURL: env.mlServiceUrl, timeout: env.mlTimeoutMs });

/**
 * Calls the Python ML service. When it is down we fail loudly with 503 rather than
 * inventing a prediction: the UI shows "ML service unavailable" instead of fake numbers.
 */
async function call(method, path, data) {
  try {
    const res = await http.request({ method, url: path, data });
    return res.data;
  } catch (err) {
    if (err.response && err.response.status < 500) {
      const detail = err.response.data && (err.response.data.detail || err.response.data.message);
      throw AppError.badRequest(typeof detail === 'string' ? detail : 'Invalid input for prediction');
    }
    if (!env.isTest) console.warn(`[ml] ${method} ${path} failed: ${err.message}`);
    throw AppError.unavailable('The ML service is currently unavailable. Please try again shortly.');
  }
}

const post = (path, data) => call('post', path, data);
const get = (path) => call('get', path);

/** Stores an audit row of a prediction shown to a user (best effort, never blocks the response). */
function logPrediction(modelName, modelVersion, userId, input, output) {
  ModelPrediction.create({ modelName, modelVersion, userId, input, output }).catch(() => {});
}

async function isAvailable() {
  try {
    await http.get('/health', { timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

module.exports = { post, get, logPrediction, isAvailable };
