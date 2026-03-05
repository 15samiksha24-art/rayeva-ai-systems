// src/index.js
require('dotenv').config();

const express = require('express');
const path = require('path');
const morgan = require('morgan');
const logger = require('./utils/logger');
const routes = require('./routes');

// Validate required env vars early
if (!process.env.GROQ_API_KEY) {
  logger.error('GROQ_API_KEY is not set. Please copy .env.example to .env and add your free Groq key from console.groq.com');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Allow browser requests from same server
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(express.static(path.join(__dirname, '../public')));

// HTTP request logging
app.use(morgan('combined', {
  stream: { write: msg => logger.http(msg.trim()) },
}));

// Mount all routes under /api/v1
app.use('/api/v1', routes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found', path: req.path });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', { error: err.message });
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`🚀 Rayeva AI Systems running on http://localhost:${PORT}`);
  logger.info('Available modules:');
  logger.info('  Module 1 - Category Tagger:    POST /api/v1/products/tag');
  logger.info('  Module 2 - Proposal Generator: POST /api/v1/proposals');
  logger.info('  Module 3 - Impact Reporter:    POST /api/v1/orders/:id/impact');
  logger.info('  Module 4 - WhatsApp Bot:       POST /api/v1/whatsapp/message');
});

module.exports = app;