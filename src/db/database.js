// src/db/database.js
// Uses a plain JSON file - pure JavaScript, NO compilation needed, works on Windows/Mac/Linux
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');

const DB_FILE = path.resolve(process.env.DB_PATH || './rayeva_data.json');

let _db = null;

function loadDB() {
  if (fs.existsSync(DB_FILE)) {
    try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch(e) {}
  }
  return { products:[], orders:[], b2b_proposals:[], impact_reports:[], ai_conversation_logs:[], return_policy:[] };
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function getDB() {
  if (!_db) {
    _db = { prepare: createPrepare };
    logger.info('JSON database ready: ' + DB_FILE);
  }
  return _db;
}

function createPrepare(query) {
  return {
    run:  (...args) => { const db = loadDB(); runQuery(db, query, args.flat()); saveDB(db); },
    get:  (...args) => { const db = loadDB(); return allQuery(db, query, args.flat())[0] || null; },
    all:  (...args) => { const db = loadDB(); return allQuery(db, query, args.flat()); },
  };
}

function tableName(query) {
  const tables = ['ai_conversation_logs','b2b_proposals','impact_reports','return_policy','products','orders'];
  const low = query.toLowerCase();
  return tables.find(t => low.includes(t)) || null;
}

function runQuery(db, query, params) {
  const q = query.trim();
  const table = tableName(query);
  if (!table) return;

  if (/^\s*INSERT/i.test(q)) {
    const colMatch = q.match(/\(([^)]+)\)\s+VALUES/i);
    if (!colMatch) return;
    const cols = colMatch[1].split(',').map(c => c.trim().replace(/[`"]/g,'').toLowerCase());
    const obj = {};
    cols.forEach((col,i) => { obj[col] = params[i] !== undefined ? params[i] : null; });
    if (!obj.created_at) obj.created_at = new Date().toISOString();

    // Auto-increment for return_policy
    if (table === 'return_policy') {
      obj.id = (db[table].reduce((m,r)=>Math.max(m,r.id||0),0)) + 1;
    }

    // INSERT OR IGNORE - skip if pk exists
    if (/OR IGNORE/i.test(q) && obj.id) {
      if (db[table].find(r => r.id === obj.id)) return;
    }

    db[table].push(obj);
    return;
  }

  if (/^\s*UPDATE/i.test(q)) {
    const setMatch = q.match(/SET\s+(.+?)\s+WHERE/is);
    const whereMatch = q.match(/WHERE\s+(\w+)\s*=\s*\?/i);
    if (!setMatch || !whereMatch) return;

    const setParts = setMatch[1].split(',');
    const sets = {};
    let pi = 0;
    setParts.forEach(part => {
      const col = part.split('=')[0].trim().replace(/[`"]/g,'').toLowerCase();
      sets[col] = params[pi++];
    });
    const whereField = whereMatch[1].toLowerCase();
    const whereVal = params[params.length - 1];

    const rec = db[table].find(r => String(r[whereField]) === String(whereVal));
    if (rec) { Object.assign(rec, sets); rec.updated_at = new Date().toISOString(); }
    return;
  }

  if (/^\s*DELETE/i.test(q)) {
    db[table] = [];
    return;
  }
}

function allQuery(db, query, params) {
  const q = query.trim();
  const table = tableName(query);
  if (!table || !db[table]) return [];

  // Aggregation (SUM/COUNT for impact summary)
  if (/SUM\(/i.test(q)) {
    const sumMatches = [...q.matchAll(/SUM\((\w+)\)\s+as\s+(\w+)/gi)];
    const countMatch = q.match(/COUNT\(\*\)\s+as\s+(\w+)/i);
    const result = {};
    sumMatches.forEach(m => { result[m[2]] = db[table].reduce((s,r)=>s+(parseFloat(r[m[1]])||0),0); });
    if (countMatch) result[countMatch[1]] = db[table].length;
    return [result];
  }

  let rows = [...db[table]];

  // WHERE
  const whereMatch = q.match(/WHERE\s+(\w+)\s*=\s*\?/i);
  if (whereMatch && params.length > 0) {
    const field = whereMatch[1].toLowerCase();
    rows = rows.filter(r => String(r[field]) === String(params[0]));
  }

  // ORDER BY ... DESC
  if (/ORDER BY/i.test(q) && /DESC/i.test(q)) {
    rows = rows.sort((a,b) => new Date(b.created_at||0) - new Date(a.created_at||0));
  }

  // LIMIT
  const limitMatch = q.match(/LIMIT\s+(\?|\d+)/i);
  if (limitMatch) {
    const lv = limitMatch[1]==='?' ? params[params.length-1] : parseInt(limitMatch[1]);
    rows = rows.slice(0, lv);
  }

  // SELECT specific columns
  const selMatch = q.match(/SELECT\s+(.+?)\s+FROM/i);
  if (selMatch && selMatch[1].trim() !== '*') {
    const fields = selMatch[1].split(',').map(f => f.trim().toLowerCase().replace(/[`"]/g,''));
    if (!fields.includes('*')) {
      rows = rows.map(row => {
        const o = {};
        fields.forEach(f => { if (row[f] !== undefined) o[f] = row[f]; });
        return o;
      });
    }
  }

  return rows;
}

module.exports = { getDB };
