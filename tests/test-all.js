// tests/test-all.js
/**
 * Integration tests for all 4 Rayeva AI modules.
 * Run: node tests/test-all.js
 * 
 * Requires: ANTHROPIC_API_KEY in .env, and `npm run seed` first.
 */
require('dotenv').config();

const BASE_URL = `http://localhost:${process.env.PORT || 3000}/api/v1`;

async function request(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${JSON.stringify(json)}`);
  return json;
}

function log(label, data) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`✅ ${label}`);
  console.log(JSON.stringify(data, null, 2));
}

function error(label, err) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`❌ ${label}: ${err.message}`);
}

async function runTests() {
  console.log('🧪 Running Rayeva AI Systems Tests\n');

  // Health check
  try {
    const health = await request('GET', '/health');
    log('Health Check', health);
  } catch (e) { error('Health Check', e); }

  // Module 1: Category Tagger
  try {
    const result = await request('POST', '/products/tag', {
      name: 'Bamboo Fiber Kitchen Towels (Pack of 5)',
      description: 'Ultra-absorbent kitchen towels made from 100% organic bamboo fiber. Compostable, reusable up to 100 times, replacing 3000 paper towels. No bleach, no plastic packaging.',
      price: 18.99,
    });
    log('Module 1 - Category Tagger', result.data);
  } catch (e) { error('Module 1 - Category Tagger', e); }

  // Module 2: B2B Proposal Generator
  try {
    const proposal = await request('POST', '/proposals', {
      clientName: 'GreenTech Solutions Pvt Ltd',
      industry: 'Technology',
      teamSize: 120,
      budget: 5000,
      requirements: ['office supplies', 'kitchen essentials', 'personal care for employees'],
      additionalNotes: 'We want to achieve zero-plastic in our office by Q3.',
    });
    log('Module 2 - B2B Proposal Generator', proposal.data);
  } catch (e) { error('Module 2 - B2B Proposal Generator', e); }

  // Module 3: Impact Reporter
  try {
    const impact = await request('POST', '/orders/ORD-2024-001/impact');
    log('Module 3 - Impact Reporter', impact.data);
  } catch (e) { error('Module 3 - Impact Reporter', e); }

  // Module 4: WhatsApp Bot - Order Status
  try {
    const orderQuery = await request('POST', '/whatsapp/message', {
      message: 'Hi, can you tell me the status of my order ORD-2024-001?',
      phoneNumber: '+919876543210',
      sessionId: 'test-session-001',
    });
    log('Module 4 - WhatsApp Bot (Order Status)', orderQuery.data);
  } catch (e) { error('Module 4 - WhatsApp Bot (Order Status)', e); }

  // Module 4: WhatsApp Bot - Return Policy
  try {
    const returnQuery = await request('POST', '/whatsapp/message', {
      message: 'The shampoo bar I received is broken. Can I return it?',
      phoneNumber: '+919876543210',
      sessionId: 'test-session-002',
    });
    log('Module 4 - WhatsApp Bot (Return Policy)', returnQuery.data);
  } catch (e) { error('Module 4 - WhatsApp Bot (Return Policy)', e); }

  // Module 4: WhatsApp Bot - Escalation
  try {
    const refundQuery = await request('POST', '/whatsapp/message', {
      message: "I want a full refund immediately! This is terrible service and I'm very angry!",
      phoneNumber: '+919123456789',
      sessionId: 'test-session-003',
    });
    log('Module 4 - WhatsApp Bot (Escalation)', refundQuery.data);
  } catch (e) { error('Module 4 - WhatsApp Bot (Escalation)', e); }

  // Impact Summary
  try {
    const summary = await request('GET', '/impact/summary');
    log('Impact Summary Dashboard', summary.data);
  } catch (e) { error('Impact Summary', e); }

  console.log('\n' + '='.repeat(60));
  console.log('🏁 Tests complete!');
}

runTests().catch(console.error);
