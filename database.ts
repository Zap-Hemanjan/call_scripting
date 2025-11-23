import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Types
export type CallSession = {
    callId: string;
    customerPhone: string;
    startTime: Date;
    endTime: Date;
    duration: number;
    transcript: Array<{ role: string; content: string; timestamp: string; sentiment?: 'positive' | 'neutral' | 'negative'; sentimentScore?: number }>;
    nudgesShown: Array<any>;
    leadScoreHistory: Array<{ score: number; timestamp: string; reason?: string }>;
    finalLeadScore: number;
    initialLeadScore: number;
    customerData: { firstName: string; lastName: string; zipcode: string; phone: string };
    overallSentiment: { positive: number; neutral: number; negative: number; averageScore: number };
    conversationSummary?: string;  // AI-generated call summary
    completedSuccessfully?: boolean;  // User clicked Complete button
};

// Initialize database
const dbPath = path.join(__dirname, 'call_sessions.db');
const db = new Database(dbPath);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');

// Create table
db.exec(`
  CREATE TABLE IF NOT EXISTS call_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id TEXT UNIQUE NOT NULL,
    customer_first_name TEXT,
    customer_last_name TEXT,
    customer_phone TEXT,
    customer_zipcode TEXT,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    duration INTEGER NOT NULL,
    initial_lead_score REAL,
    final_lead_score REAL,
    transcript_json TEXT,
    nudges_json TEXT,
    lead_score_history_json TEXT,
    overall_sentiment_json TEXT,
    conversation_summary TEXT,
    completed_successfully INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

console.log('[Database] Initialized SQLite database at:', dbPath);

// Migrations: Add new columns if they don't exist
try {
    db.exec('ALTER TABLE call_sessions ADD COLUMN conversation_summary TEXT');
    console.log('[Database] Added conversation_summary column');
} catch (error: any) {
    // Ignore error if column already exists
    if (!error.message.includes('duplicate column name')) {
        console.error('[Database] Migration error (conversation_summary):', error.message);
    }
}

try {
    db.exec('ALTER TABLE call_sessions ADD COLUMN completed_successfully INTEGER DEFAULT 0');
    console.log('[Database] Added completed_successfully column');
} catch (error: any) {
    // Ignore error if column already exists
    if (!error.message.includes('duplicate column name')) {
        console.error('[Database] Migration error (completed_successfully):', error.message);
    }
}

// Prepared statements
const insertStmt = db.prepare(`
  INSERT INTO call_sessions (
    call_id,
    customer_first_name,
    customer_last_name,
    customer_phone,
    customer_zipcode,
    start_time,
    end_time,
    duration,
    initial_lead_score,
    final_lead_score,
    transcript_json,
    nudges_json,
    lead_score_history_json,
    overall_sentiment_json,
    conversation_summary,
    completed_successfully
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const getByIdStmt = db.prepare('SELECT * FROM call_sessions WHERE call_id = ?');
const getAllStmt = db.prepare('SELECT * FROM call_sessions ORDER BY end_time DESC');

// Helper to serialize dates
function serializeDate(date: Date | string): string {
    return date instanceof Date ? date.toISOString() : date;
}

// Helper to deserialize a row back to CallSession
function deserializeRow(row: any): CallSession {
    return {
        callId: row.call_id,
        customerPhone: row.customer_phone,
        startTime: new Date(row.start_time),
        endTime: new Date(row.end_time),
        duration: row.duration,
        transcript: JSON.parse(row.transcript_json || '[]'),
        nudgesShown: JSON.parse(row.nudges_json || '[]'),
        leadScoreHistory: JSON.parse(row.lead_score_history_json || '[]'),
        finalLeadScore: row.final_lead_score,
        initialLeadScore: row.initial_lead_score,
        customerData: {
            firstName: row.customer_first_name || '',
            lastName: row.customer_last_name || '',
            zipcode: row.customer_zipcode || '',
            phone: row.customer_phone || '',
        },
        overallSentiment: JSON.parse(row.overall_sentiment_json || '{"positive":0,"neutral":0,"negative":0,"averageScore":0}'),
        conversationSummary: row.conversation_summary || undefined,
        completedSuccessfully: row.completed_successfully === 1 ? true : row.completed_successfully === 0 ? false : undefined,
    };
}

// Save a call session
export function saveCallSession(session: CallSession): void {
    try {
        insertStmt.run(
            session.callId,
            session.customerData.firstName,
            session.customerData.lastName,
            session.customerData.phone,
            session.customerData.zipcode,
            serializeDate(session.startTime),
            serializeDate(session.endTime),
            session.duration,
            session.initialLeadScore,
            session.finalLeadScore,
            JSON.stringify(session.transcript),
            JSON.stringify(session.nudgesShown),
            JSON.stringify(session.leadScoreHistory),
            JSON.stringify(session.overallSentiment),
            session.conversationSummary || null,
            session.completedSuccessfully === true ? 1 : session.completedSuccessfully === false ? 0 : null
        );
        console.log(`[Database] Saved call session: ${session.callId}`);
    } catch (error) {
        console.error('[Database] Error saving call session:', error);
    }
}

// Get all call sessions
export function getAllCallSessions(): CallSession[] {
    try {
        const rows = getAllStmt.all();
        return rows.map(deserializeRow);
    } catch (error) {
        console.error('[Database] Error getting all call sessions:', error);
        return [];
    }
}

// Get single call session by ID
export function getCallSessionById(callId: string): CallSession | null {
    try {
        const row = getByIdStmt.get(callId);
        return row ? deserializeRow(row) : null;
    } catch (error) {
        console.error('[Database] Error getting call session:', error);
        return null;
    }
}

// Export db for cleanup if needed
export { db };
